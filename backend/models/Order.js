const { randomUUID } = require('crypto');
const db = require('../config/db');
const Account = require('./Account');
const Receipt = require('./Receipt');
const PromoCode = require('./PromoCode');

function fromRow(row, items = [], accounts = [], receipt = null) {
  if (!row) return null;
  const order = {
    _id: row.id,
    orderNumber: row.order_number,
    user: row.user_id,
    requestId: row.request_id,
    customer: { name: row.customer_name, email: row.customer_email, phone: row.customer_phone },
    items: items.map(item => ({
      productId: item.product_id,
      title: item.title,
      platform: item.platform,
      price: Number(item.unit_price),
      quantity: Number(item.quantity),
    })),
    currency: row.currency,
    subtotal: Number(row.subtotal),
    discount: Number(row.discount),
    paymentFee: Number(row.payment_fee),
    total: Number(row.total),
    promoCode: row.promo_code,
    paymentMethod: row.payment_method,
    confirmationChannel: row.confirmation_channel,
    notes: row.notes,
    playerAccount: row.player_account,
    paymentProof: row.payment_proof,
    receipt,
    requestSent: Boolean(row.request_sent),
    isGift: Boolean(row.is_gift),
    giftRecipientName: row.gift_recipient_name,
    giftMessage: row.gift_message,
    pointsAwarded: Number(row.points_awarded),
    status: row.status,
    paymentStatus: row.payment_status,
    locale: row.locale,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deliveredAt: row.delivered_at,
    deliveredAccounts: accounts,
  };
  if (row.online_provider === 'usdt_trc20') {
    order.cryptoPayment = {
      network: 'TRC20',
      token: 'USDT',
      address: row.crypto_address || '',
      amount: row.crypto_amount == null ? Number(row.total) : Number(row.crypto_amount),
      status: row.online_status || 'awaiting',
      startedAt: row.online_started_at || row.created_at,
      expiresAt: new Date(new Date(row.online_started_at || row.created_at).getTime() + 30 * 60 * 1000).toISOString(),
      txHash: row.online_reference || undefined,
      paidAt: row.online_paid_at || undefined,
    };
  } else if (row.online_provider) {
    order.onlinePayment = {
      provider: row.online_provider,
      reference: row.online_reference || undefined,
      payUrl: row.online_pay_url || undefined,
      status: row.online_status || undefined,
      amountMillimes: row.online_amount_millimes == null ? undefined : Number(row.online_amount_millimes),
      startedAt: row.online_started_at || undefined,
      paidAt: row.online_paid_at || undefined,
    };
  }
  return order;
}

// Loads the items of the given order rows and returns API-shaped orders.
async function hydrate(rows) {
  if (!rows.length) return [];
  const ids = rows.map(r => r.id);
  const [{ rows: items }, accounts, receipts] = await Promise.all([
    db.query('SELECT * FROM order_items WHERE order_id = ANY($1::uuid[]) ORDER BY id', [ids]),
    Account.forOrders(ids),
    Receipt.forOrders(ids),
  ]);
  return rows.map(row => fromRow(row, items.filter(item => item.order_id === row.id), accounts[row.id] || [], receipts[row.id] || null));
}

async function findWhere(where, params) {
  const { rows } = await db.query(`SELECT * FROM orders WHERE ${where} LIMIT 1`, params);
  return (await hydrate(rows))[0] || null;
}

const findById = id => findWhere('id = $1', [id]);
const findByNumber = (orderNumber, userId = null) => userId
  ? findWhere('order_number = $1 AND user_id = $2', [orderNumber, userId])
  : findWhere('order_number = $1', [orderNumber]);
const findByUserRequest = (userId, requestId) => findWhere('user_id = $1 AND request_id = $2', [userId, requestId]);
const findByNumberAndPhone = (orderNumber, phone) => findWhere('order_number = $1 AND customer_phone = $2', [orderNumber, phone]);
const findByOnlineReference = (provider, reference) => findWhere('online_provider = $1 AND online_reference = $2', [provider, reference]);

async function list(userId = null, limit = 100) {
  const { rows } = userId
    ? await db.query('SELECT * FROM orders WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2', [userId, limit])
    : await db.query('SELECT * FROM orders ORDER BY created_at DESC LIMIT $1', [limit]);
  return hydrate(rows);
}

async function create(v) {
  const id = randomUUID();
  await db.withTransaction(async tx => {
    await PromoCode.reserve(tx, v.promoCode);
    await tx.query(
      `INSERT INTO orders (id, order_number, user_id, request_id, customer_name, customer_email, customer_phone, currency,
        subtotal, discount, total, promo_code, payment_method, confirmation_channel, notes, player_account, payment_proof,
        is_gift, gift_recipient_name, gift_message, locale, payment_fee)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)`,
      [id, v.orderNumber, v.user, v.requestId, v.customer.name, v.customer.email, v.customer.phone, v.currency,
        v.subtotal, v.discount, v.total, v.promoCode || '', v.paymentMethod, v.confirmationChannel, v.notes, v.playerAccount, v.paymentProof,
        v.isGift, v.giftRecipientName, v.giftMessage, v.locale, v.paymentFee || 0],
    );
    for (const item of v.items) {
      await tx.query(
        'INSERT INTO order_items (order_id, product_id, title, platform, unit_price, quantity) VALUES ($1, $2, $3, $4, $5, $6)',
        [id, item.productId, item.title.slice(0, 200), String(item.platform || '').slice(0, 80), item.price, item.quantity],
      );
    }
  });
  return findById(id);
}

// Applies a whitelisted set of field updates to the orders matching `where` and returns the first updated order.
const FIELDS = {
  status: 'status',
  paymentStatus: 'payment_status',
  paymentProof: 'payment_proof',
  requestSent: 'request_sent',
  paymentMethod: 'payment_method',
  paymentFee: 'payment_fee',
  total: 'total',
  pointsAwarded: 'points_awarded',
  onlineProvider: 'online_provider',
  onlineReference: 'online_reference',
  onlinePayUrl: 'online_pay_url',
  onlineStatus: 'online_status',
  onlineAmountMillimes: 'online_amount_millimes',
  onlineStartedAt: 'online_started_at',
  onlinePaidAt: 'online_paid_at',
  cryptoAddress: 'crypto_address',
  cryptoAmount: 'crypto_amount',
};
async function updateWhere(where, whereParams, updates) {
  const keys = Object.keys(updates).filter(k => FIELDS[k]);
  if (!keys.length) {
    const { rows } = await db.query(`SELECT * FROM orders WHERE ${where} LIMIT 1`, whereParams);
    return (await hydrate(rows))[0] || null;
  }
  const offset = whereParams.length;
  const sets = keys.map((k, i) => `${FIELDS[k]} = $${offset + i + 1}`).join(', ')
    // The first delivery starts the clock of the review request (lib/reviewRequests.js).
    + (updates.status === 'delivered' ? ", review_request = CASE WHEN delivered_at IS NULL AND status <> 'delivered' THEN 'pending' ELSE review_request END, delivered_at = COALESCE(delivered_at, NOW())" : '');
  const { rows } = await db.query(
    `UPDATE orders SET ${sets}, updated_at = NOW() WHERE ${where} RETURNING *`,
    [...whereParams, ...keys.map(k => updates[k])],
  );
  return (await hydrate(rows.slice(0, 1)))[0] || null;
}

const updateById = (id, updates) => updateWhere('id = $1', [id], updates);
const updateByNumber = (orderNumber, updates, userId = null) => userId
  ? updateWhere('order_number = $1 AND user_id = $2', [orderNumber, userId], updates)
  : updateWhere('order_number = $1', [orderNumber], updates);
const updateByNumberAndPhone = (orderNumber, phone, updates) => updateWhere('order_number = $1 AND customer_phone = $2', [orderNumber, phone], updates);

async function count() {
  const { rows } = await db.query('SELECT COUNT(*)::int AS n FROM orders');
  return Number(rows[0].n);
}

// Quantities sold per product line on paid or delivered orders.
async function confirmedItems() {
  const { rows } = await db.query(
    `SELECT oi.product_id, oi.quantity FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE o.payment_status = 'paid' OR o.status = 'delivered'`,
  );
  return rows.map(r => ({ productId: r.product_id, quantity: Number(r.quantity) }));
}

async function userBoughtProduct(userId, slug) {
  const { rows } = await db.query(
    `SELECT 1 FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE o.user_id = $1 AND (o.payment_status = 'paid' OR o.status = 'delivered') AND (oi.product_id = $2 OR oi.product_id LIKE $3) LIMIT 1`,
    [userId, slug, slug.replace(/[\\%_]/g, '\\$&') + ':%'],
  );
  return rows.length > 0;
}

// Deletes an order (its lines go with it; delivered stock accounts stay delivered but lose the link).
async function removeByNumber(orderNumber) {
  const { rowCount } = await db.query('DELETE FROM orders WHERE order_number = $1', [orderNumber]);
  return rowCount > 0;
}

const isUniqueViolation = error => error?.code === '23505';

module.exports = {
  findById, findByNumber, findByUserRequest, findByNumberAndPhone, findByOnlineReference, list, create,
  updateById, updateByNumber, updateByNumberAndPhone, updateWhere, count, confirmedItems, removeByNumber, userBoughtProduct, isUniqueViolation,
};
