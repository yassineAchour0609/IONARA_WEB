// Automatic USDT (TRC20) confirmation, like big marketplaces: every TRC20 order gets a unique amount
// (the total plus 0.001 to 0.299 USDT), and incoming USDT transfers to the shop wallet are matched on
// that exact amount. Customers just send; no transaction ID to paste. Pasting a TxID stays as a fallback.
const db = require('../../config/db');
const Order = require('../../models/Order');
const { awardOrderPoints } = require('../loyalty');
const settings = require('../settings');
const trc20 = require('./trc20');
const { fulfillOrder } = require('../fulfillment');

const MATCH_WINDOW_MS = 48 * 60 * 60 * 1000; // unpaid orders are watched (and their amount reserved) for 48 hours
const PAYMENT_WINDOW_MS = 30 * 60 * 1000; // countdown shown to the customer
const MIN_SCAN_GAP_MS = 8 * 1000; // at most one TronGrid scan every 8 seconds, whatever triggers it
const MAX_EXTRA_THOUSANDTHS = 299;

const toThousandths = amount => Math.round(Number(amount) * 1000);

// Picks total + n/1000 USDT (n in 1..299) that no other unpaid TRC20 order of the last 48 hours uses.
async function uniqueAmount(total, q = db) {
  const { rows } = await q.query(
    `SELECT crypto_amount FROM orders WHERE online_provider = 'usdt_trc20' AND payment_status = 'unpaid'
       AND status <> 'cancelled' AND crypto_amount IS NOT NULL AND created_at > $1`,
    [new Date(Date.now() - MATCH_WINDOW_MS)],
  );
  const used = new Set(rows.map(r => toThousandths(r.crypto_amount)));
  const base = toThousandths(total);
  const free = [];
  for (let n = 1; n <= MAX_EXTRA_THOUSANDTHS; n++) if (!used.has(base + n)) free.push(base + n);
  if (!free.length) return null;
  return free[Math.floor(Math.random() * free.length)] / 1000;
}

// Picks the order's unique amount and saves it in one transaction, under a lock shared by every USDT order:
// two orders placed at the same moment can never get the same amount. Returns null when none is left.
const AMOUNT_LOCK = 4253001;
async function reserveAmount(orderId, total, address) {
  return db.withTransaction(async tx => {
    await tx.query('SELECT pg_advisory_xact_lock($1)', [AMOUNT_LOCK]);
    // The same order sent twice at once (double click): the amount reserved first is kept, never replaced.
    const { rows: current } = await tx.query('SELECT crypto_amount FROM orders WHERE id = $1', [orderId]);
    if (current[0]?.crypto_amount != null) return Number(current[0].crypto_amount);
    const amount = await uniqueAmount(total, tx);
    if (amount === null) return null;
    await tx.query(
      `UPDATE orders SET online_provider = 'usdt_trc20', online_status = 'awaiting', crypto_address = $2, crypto_amount = $3,
         online_started_at = NOW(), updated_at = NOW() WHERE id = $1 AND crypto_amount IS NULL`,
      [orderId, address, amount],
    );
    return amount;
  });
}

// Other unpaid USDT orders of the watch window that expect this exact amount (should never happen).
async function amountTakenByOther(orderId, amount) {
  const { rows } = await db.query(
    `SELECT 1 FROM orders WHERE online_provider = 'usdt_trc20' AND payment_status = 'unpaid' AND status <> 'cancelled'
       AND crypto_amount = $2 AND id <> $1 AND created_at > $3 LIMIT 1`,
    [orderId, amount, new Date(Date.now() - MATCH_WINDOW_MS)],
  );
  return rows.length > 0;
}

async function pendingOrders() {
  const { rows } = await db.query(
    `SELECT order_number FROM orders WHERE online_provider = 'usdt_trc20' AND payment_status = 'unpaid'
       AND status <> 'cancelled' AND crypto_amount IS NOT NULL AND crypto_address IS NOT NULL AND created_at > $1
     ORDER BY created_at`,
    [new Date(Date.now() - MATCH_WINDOW_MS)],
  );
  return (await Promise.all(rows.map(r => Order.findByNumber(r.order_number)))).filter(Boolean);
}

async function markPaid(order, txHash) {
  let paid;
  try {
    paid = await Order.updateWhere(
      'id = $1 AND payment_status = \'unpaid\'',
      [order._id],
      { onlineReference: txHash, paymentProof: txHash, paymentStatus: 'paid', status: order.status === 'pending_confirmation' ? 'processing' : order.status, onlineStatus: 'paid', onlinePaidAt: new Date() },
    );
  } catch (error) {
    if (Order.isUniqueViolation(error)) return false; // this transaction already paid another order
    throw error;
  }
  if (!paid) return false;
  const points = await awardOrderPoints(paid);
  if (points) await Order.updateById(paid._id, { pointsAwarded: points });
  console.log(`[payments] USDT received for ${order.orderNumber} (tx ${txHash})`);
  await fulfillOrder(await Order.findById(paid._id));
  return true;
}

let lastScan = 0;
let running = null;

// Looks for new USDT transfers to the shop wallet(s) and marks the matching orders paid.
// Throttled and single-flight, so the payment page can call it on every poll.
function scan({ force = false } = {}) {
  if (running) return running;
  if (!force && Date.now() - lastScan < MIN_SCAN_GAP_MS) return Promise.resolve(0);
  lastScan = Date.now();
  running = (async () => {
    if (!db.isConnected()) return 0;
    const orders = await pendingOrders();
    if (!orders.length) return 0;
    const apiKey = await settings.get('trongridApiKey');
    let confirmed = 0;
    const byAddress = new Map();
    for (const order of orders) {
      const list = byAddress.get(order.cryptoPayment.address) || [];
      list.push(order);
      byAddress.set(order.cryptoPayment.address, list);
    }
    for (const [address, list] of byAddress) {
      if (!trc20.isTronAddress(address)) continue;
      const sinceMs = Math.min(...list.map(o => new Date(o.createdAt).getTime())) - 2 * 60 * 1000;
      const transfers = await trc20.listUsdtTransfers({ address, sinceMs, apiKey });
      for (const transfer of transfers) {
        const matches = list.filter(o => o.paymentStatus === 'unpaid'
          && BigInt(Math.round(o.cryptoPayment.amount * 1000)) * 1000n === transfer.value
          && transfer.timestamp >= new Date(o.createdAt).getTime() - 2 * 60 * 1000);
        // Two unpaid orders with the same amount should never happen; if it does, leave it to the TxID fallback.
        if (matches.length !== 1) continue;
        if (await markPaid(matches[0], transfer.txHash)) { matches[0].paymentStatus = 'paid'; confirmed++; }
      }
    }
    return confirmed;
  })().catch(error => {
    console.error(`[payments] TRC20 scan failed: ${error.message}`);
    return 0;
  }).finally(() => { running = null; });
  return running;
}

// Background check every 30 seconds while the API runs (cheap when no USDT order is waiting).
function startWatcher(intervalMs = 30 * 1000) {
  const timer = setInterval(() => { scan(); }, intervalMs);
  if (timer.unref) timer.unref();
  return timer;
}

module.exports = { uniqueAmount, reserveAmount, amountTakenByOther, scan, startWatcher, PAYMENT_WINDOW_MS, _reset: () => { lastScan = 0; } };
