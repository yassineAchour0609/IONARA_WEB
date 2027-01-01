const router = require('express').Router();
const { randomUUID } = require('crypto');
const Order = require('../models/Order');
const Receipt = require('../models/Receipt');
const Account = require('../models/Account');
const { protect } = require('../middleware/auth');
const { quoteOrder } = require('../lib/catalog');
const { isOoredoo, withPaymentFee } = require('../lib/paymentFee');
const { ApiError, asyncRoute } = require('../lib/errors');
const { awardOrderPoints } = require('../lib/loyalty');
const { getCardProvider } = require('../lib/payments');
const { startPayment, syncPayment, requireProvider } = require('../lib/payments/service');
const trc20 = require('../lib/payments/trc20');
const trc20Watcher = require('../lib/payments/trc20Watcher');
const settings = require('../lib/settings');
const { cryptoEnabled, CRYPTO_METHODS } = require('../lib/shopOptions');
const { fulfillOrder, deliverOrder } = require('../lib/fulfillment');
const audit = require('../lib/audit');

// Credentials are only shown to the signed-in owner: the phone-based tracking gets how many are ready, not what they are.
const withoutCredentials = order => order && ({ ...order, deliveredAccounts: [], hiddenAccounts: order.deliveredAccounts.length });

function normalizeTunisiaPhone(raw) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.replace(/[\s()-]/g, '').replace(/^00216/, '+216');
  if (!/^(?:\+216)?[2459]\d{7}$/.test(cleaned)) return '';
  return cleaned.startsWith('+216') ? cleaned : '+216' + cleaned;
}

router.get('/track', asyncRoute(async (req, res) => {
  const orderNumber = typeof req.query.orderNumber === 'string' ? req.query.orderNumber.trim() : '';
  const phone = normalizeTunisiaPhone(req.query.phone);
  if (!orderNumber || !phone) throw new ApiError(400, 'INVALID_PHONE');
  const order = await Order.findByNumberAndPhone(orderNumber, phone);
  if (!order) throw new ApiError(404, 'NOT_FOUND');
  res.json({ order: withoutCredentials(order) });
}));

router.post('/track/proof', asyncRoute(async (req, res) => {
  const orderNumber = typeof req.body.orderNumber === 'string' ? req.body.orderNumber.trim() : '';
  const phone = normalizeTunisiaPhone(req.body.phone);
  const paymentProof = typeof req.body.paymentProof === 'string' ? req.body.paymentProof.trim().slice(0, 200) : '';
  if (!orderNumber || !phone) throw new ApiError(400, 'INVALID_PHONE');
  if (!paymentProof) throw new ApiError(400, 'INVALID_ORDER');
  const order = await Order.updateByNumberAndPhone(orderNumber, phone, { paymentProof });
  if (!order) throw new ApiError(404, 'NOT_FOUND');
  res.json({ order: withoutCredentials(order) });
}));

async function attachReceipt(order, body) {
  if (!order) throw new ApiError(404, 'NOT_FOUND');
  if (!await Receipt.save(order._id, Receipt.parse(body))) throw new ApiError(409, 'RECEIPT_CLOSED');
  return Order.findById(order._id);
}

// Receipt sent from the phone-based tracking: it can be added there, but only opened by the signed-in owner.
router.post('/track/receipt', asyncRoute(async (req, res) => {
  const orderNumber = typeof req.body.orderNumber === 'string' ? req.body.orderNumber.trim() : '';
  const phone = normalizeTunisiaPhone(req.body.phone);
  if (!orderNumber || !phone) throw new ApiError(400, 'INVALID_PHONE');
  res.json({ order: withoutCredentials(await attachReceipt(await Order.findByNumberAndPhone(orderNumber, phone), req.body)) });
}));

// The customer clicked to send the request on WhatsApp or Instagram.
router.post('/track/sent', asyncRoute(async (req, res) => {
  const orderNumber = typeof req.body.orderNumber === 'string' ? req.body.orderNumber.trim() : '';
  const phone = normalizeTunisiaPhone(req.body.phone);
  if (!orderNumber || !phone) throw new ApiError(400, 'INVALID_PHONE');
  const order = await Order.updateByNumberAndPhone(orderNumber, phone, { requestSent: true });
  if (!order) throw new ApiError(404, 'NOT_FOUND');
  res.json({ order: withoutCredentials(order) });
}));

router.use(protect);

router.post('/', asyncRoute(async (req, res) => {
  const { customer, items, currency, promoCode, requestId, locale } = req.body;
  if (typeof requestId !== 'string' || !/^[0-9a-f-]{36}$/i.test(requestId)) throw new ApiError(400, 'INVALID_ORDER');
  const existing = await Order.findByUserRequest(req.user._id, requestId);
  if (existing) return res.json({ order: existing });
  if (!customer || typeof customer.name !== 'string' || customer.name.trim().length < 2 || customer.name.length > 100 || typeof customer.phone !== 'string') throw new ApiError(400, 'INVALID_CUSTOMER');
  const phone = normalizeTunisiaPhone(customer.phone);
  if (!phone) throw new ApiError(400, 'INVALID_PHONE');
  // RedotPay is set aside for now: add 'redotpay' back to this list (and to the checkout) to accept it again.
  const paymentMethod = typeof req.body.paymentMethod === 'string' ? req.body.paymentMethod.trim().toLowerCase() : 'd17';
  if (!['manual', 'd17', 'flouci', 'wafacash', 'isizitounapayment', 'izi', 'virmentbancaire', 'virement', 'solde_ooredoo', 'solde ooredoo', 'ooredoo', 'edinar', 'sobflous', 'crypto', 'online', 'usdt_trc20'].includes(paymentMethod)) throw new ApiError(400, 'PAYMENT_UNAVAILABLE');
  if (CRYPTO_METHODS.includes(paymentMethod) && !cryptoEnabled()) throw new ApiError(400, 'PAYMENT_UNAVAILABLE');
  if (paymentMethod === 'online' && (currency !== 'TND' || !await getCardProvider())) throw new ApiError(400, 'PAYMENT_UNAVAILABLE');
  // Ooredoo credit is in dinars, and so is the rule of its extra charge.
  if (isOoredoo(paymentMethod) && currency !== 'TND') throw new ApiError(400, 'PAYMENT_UNAVAILABLE');
  // USDT is pegged to the dollar, so TRC20 orders are priced in USD and paid 1 USD = 1 USDT.
  const trc20Address = paymentMethod === 'usdt_trc20' ? await settings.get('trc20Address') : '';
  if (paymentMethod === 'usdt_trc20' && (currency !== 'USD' || !trc20.isTronAddress(trc20Address))) throw new ApiError(400, 'PAYMENT_UNAVAILABLE');
  const confirmationChannel = ['whatsapp', 'instagram'].includes(req.body.confirmationChannel) ? req.body.confirmationChannel : 'whatsapp';
  const notes = typeof req.body.notes === 'string' ? req.body.notes.trim().slice(0, 300) : '';
  const playerAccount = typeof req.body.playerAccount === 'string' ? req.body.playerAccount.trim().slice(0, 160) : '';
  const paymentProof = typeof req.body.paymentProof === 'string' ? req.body.paymentProof.trim().slice(0, 200) : '';
  const isGift = Boolean(req.body.isGift);
  const giftRecipientName = isGift && typeof req.body.giftRecipientName === 'string' ? req.body.giftRecipientName.trim().slice(0, 100) : '';
  const giftMessage = isGift && typeof req.body.giftMessage === 'string' ? req.body.giftMessage.trim().slice(0, 240) : '';
  const pricing = withPaymentFee(await quoteOrder(items, currency, promoCode, req.user._id), paymentMethod);
  // The customer agreed to a total: when a sale ended or a price changed meanwhile, they see the new one first.
  if (req.body.expectedTotal !== undefined && req.body.expectedTotal !== pricing.total) throw new ApiError(409, 'PRICE_CHANGED');
  // A USDT order needs its own unique amount (total + a few thousandths) so its payment can be told apart.
  // When all of them are taken for this price, the order is refused rather than created without one.
  if (paymentMethod === 'usdt_trc20' && pricing.total > 0 && await trc20Watcher.uniqueAmount(pricing.total) === null) {
    throw new ApiError(400, 'PAYMENT_UNAVAILABLE');
  }
  const values = {
    ...pricing,
    orderNumber: 'ION-' + randomUUID(),
    user: req.user._id,
    requestId,
    customer: { name: customer.name.trim(), email: req.user.email, phone },
    paymentMethod,
    confirmationChannel,
    notes,
    playerAccount,
    paymentProof,
    isGift,
    giftRecipientName,
    giftMessage,
    locale: ['fr', 'en', 'ar'].includes(locale) ? locale : 'fr',
  };
  let order;
  try { order = await Order.create(values); }
  catch (error) {
    // The same request sent twice at once: the second one gets the order saved by the first, including when that
    // order took the last use of the promo code.
    if (!Order.isUniqueViolation(error) && !error.status) throw error;
    order = await Order.findByUserRequest(req.user._id, requestId);
    if (!order) throw error;
  }
  // Nothing to pay: a free order is confirmed at once and gets its accounts like any paid order.
  if (order.total === 0 && order.paymentStatus !== 'paid') {
    const paid = await Order.updateWhere('id = $1 AND payment_status = \'unpaid\'', [order._id], { paymentStatus: 'paid', paymentMethod: 'manual', status: 'processing' });
    if (paid) order = (await fulfillOrder(paid)).order;
    return res.status(201).json({ order });
  }
  if (paymentMethod === 'usdt_trc20' && !order.cryptoPayment) {
    // The amount checked above is only a quick refusal; the one kept is reserved under a lock (see reserveAmount).
    if (await trc20Watcher.reserveAmount(order._id, order.total, trc20Address) === null) {
      await Order.removeByNumber(order.orderNumber);
      throw new ApiError(400, 'PAYMENT_UNAVAILABLE');
    }
    order = await Order.findById(order._id);
  }
  res.status(201).json({ order });
}));

router.get('/', asyncRoute(async (req, res) => {
  const all = req.user.role === 'admin' && req.query.scope === 'all';
  const orders = await Order.list(all ? null : req.user._id, 100);
  if (!all) return res.json({ orders });
  // The admin sees what each order still needs from the stock before it can be delivered.
  const pending = await Account.pendingFor(orders);
  res.json({ orders: orders.map((order, i) => ({ ...order, pendingDelivery: pending[i] })) });
}));

router.get('/:orderNumber', asyncRoute(async (req, res) => {
  const order = await Order.findByNumber(...ownerFilter(req));
  if (!order) throw new ApiError(404, 'NOT_FOUND');
  res.json({ order });
}));

// [orderNumber, userId]: admins can reach any order, customers only their own.
function ownerFilter(req) {
  return [req.params.orderNumber, req.user.role === 'admin' ? null : req.user._id];
}

// Starts an online payment (Konnect or Flouci, per PAYMENT_PROVIDER) and returns the hosted payment link.
router.post('/:orderNumber/pay', asyncRoute(async (req, res) => {
  const order = await Order.findByNumber(...ownerFilter(req));
  if (!order) throw new ApiError(404, 'NOT_FOUND');
  res.json(await startPayment(order));
}));

// Called by the storefront after the gateway redirects back; re-checks the status with the gateway.
router.post('/:orderNumber/pay/verify', asyncRoute(async (req, res) => {
  const provider = await requireProvider();
  const order = await Order.findByNumber(...ownerFilter(req));
  if (!order) throw new ApiError(404, 'NOT_FOUND');
  if (!order.onlinePayment?.reference || order.onlinePayment.provider !== provider.name) return res.json({ order });
  let updated;
  try { updated = await syncPayment(provider, order.onlinePayment.reference); }
  catch (error) {
    console.error(`[payments] verify failed for ${order.orderNumber}: ${error.message}`);
    throw new ApiError(502, 'PAYMENT_GATEWAY_ERROR');
  }
  res.json({ order: updated || order });
}));

// USDT payment page polling: checks the blockchain for the order's unique amount (throttled) and returns the order.
router.get('/:orderNumber/crypto', asyncRoute(async (req, res) => {
  let order = await Order.findByNumber(...ownerFilter(req));
  if (!order) throw new ApiError(404, 'NOT_FOUND');
  if (!order.cryptoPayment) throw new ApiError(400, 'PAYMENT_UNAVAILABLE');
  if (order.paymentStatus !== 'paid' && order.status !== 'cancelled') {
    if (await trc20Watcher.scan()) order = await Order.findById(order._id);
  }
  res.json({ order });
}));

// Restarts the 30-minute countdown of an unpaid USDT order (same unique amount, still watched).
router.post('/:orderNumber/crypto/renew', asyncRoute(async (req, res) => {
  const order = await Order.findByNumber(...ownerFilter(req));
  if (!order) throw new ApiError(404, 'NOT_FOUND');
  if (!order.cryptoPayment || order.paymentStatus === 'paid' || order.status === 'cancelled') throw new ApiError(400, 'PAYMENT_UNAVAILABLE');
  res.json({ order: await Order.updateById(order._id, { onlineStartedAt: new Date() }) });
}));

// USDT (TRC20) fallback: the customer submits the transaction hash and the API checks it on the TRON blockchain.
// TRON transfers are public, so a hash alone proves nothing about who paid. The order is paid only when a
// confirmed USDT transfer of exactly its unique amount (total + a few thousandths, reserved for this order)
// reached the shop's wallet at most 2 minutes before the order was created, and the hash has not paid another
// order. Nothing is saved before that check passes, so pasting someone else's hash cannot block their order.
const microUsdt = amount => BigInt(Math.round(Number(amount) * 1000)) * 1000n;
router.post('/:orderNumber/crypto', asyncRoute(async (req, res) => {
  const order = await Order.findByNumber(...ownerFilter(req));
  if (!order) throw new ApiError(404, 'NOT_FOUND');
  if (!order.cryptoPayment) throw new ApiError(400, 'PAYMENT_UNAVAILABLE');
  if (order.paymentStatus === 'paid') return res.json({ order, verified: true });
  if (order.status === 'cancelled') throw new ApiError(400, 'PAYMENT_UNAVAILABLE');
  const txHash = trc20.normalizeTxHash(req.body.txHash);
  if (!trc20.isTxHash(txHash)) throw new ApiError(400, 'INVALID_TX_HASH');
  const { address, amount } = order.cryptoPayment;
  // Without its own unique amount (older orders), a transfer of the plain total could be another order's payment.
  if (!trc20.isTronAddress(address) || !(amount > order.total)) throw new ApiError(400, 'PAYMENT_UNAVAILABLE');
  const usedBy = await Order.findByOnlineReference('usdt_trc20', txHash);
  if (usedBy && String(usedBy._id) !== String(order._id)) throw new ApiError(409, 'TX_ALREADY_USED');
  let transfer;
  try {
    transfer = await trc20.findUsdtTransfer({
      address, txHash, apiKey: await settings.get('trongridApiKey'),
      sinceMs: new Date(order.createdAt).getTime() - 2 * 60 * 1000,
    });
  } catch (error) {
    console.error(`[payments] TronGrid check failed for ${order.orderNumber}: ${error.message}`);
    throw new ApiError(502, 'PAYMENT_GATEWAY_ERROR');
  }
  if (!transfer.found) {
    const updated = await Order.updateWhere('id = $1 AND payment_status = \'unpaid\'', [order._id], { onlineStatus: 'submitted' });
    return res.json({ order: updated || await Order.findById(order._id), verified: false });
  }
  // Same rule as the automatic check: a payment that could belong to two orders pays neither. It stays for the admin.
  if (await trc20Watcher.amountTakenByOther(order._id, amount)) {
    console.error(`[payments] TRC20 amount ${amount} of ${order.orderNumber} is shared with another unpaid order: left for manual check`);
    const updated = await Order.updateWhere('id = $1 AND payment_status = \'unpaid\'', [order._id], { onlineStatus: 'submitted' });
    return res.json({ order: updated || await Order.findById(order._id), verified: false });
  }
  if (transfer.value !== microUsdt(amount)) {
    console.error(`[payments] TRC20 amount mismatch on ${order.orderNumber}: ${transfer.value} micro-USDT, expected ${microUsdt(amount)}`);
    await Order.updateWhere('id = $1 AND payment_status = \'unpaid\'', [order._id], { onlineStatus: 'amount_mismatch' });
    return res.json({ order: await Order.findById(order._id), verified: false });
  }
  let paid;
  try {
    paid = await Order.updateWhere(
      'id = $1 AND payment_status = \'unpaid\'',
      [order._id],
      { onlineReference: txHash, paymentProof: txHash, paymentStatus: 'paid', status: order.status === 'pending_confirmation' ? 'processing' : order.status, onlineStatus: 'paid', onlinePaidAt: new Date() },
    );
  } catch (error) {
    if (Order.isUniqueViolation(error)) throw new ApiError(409, 'TX_ALREADY_USED');
    throw error;
  }
  if (paid) {
    const points = await awardOrderPoints(paid);
    if (points) await Order.updateById(paid._id, { pointsAwarded: points });
    await fulfillOrder(await Order.findById(paid._id));
  }
  res.json({ order: await Order.findById(order._id), verified: true });
}));

router.patch('/:orderNumber/proof', asyncRoute(async (req, res) => {
  const paymentProof = typeof req.body.paymentProof === 'string' ? req.body.paymentProof.trim().slice(0, 200) : '';
  if (!paymentProof) throw new ApiError(400, 'INVALID_ORDER');
  const [orderNumber, userId] = ownerFilter(req);
  const order = await Order.updateByNumber(orderNumber, { paymentProof }, userId);
  if (!order) throw new ApiError(404, 'NOT_FOUND');
  res.json({ order });
}));

// Same from the shop: only the customer's own click counts, so an admin opening the order does not mark it sent.
router.post('/:orderNumber/sent', asyncRoute(async (req, res) => {
  const order = await Order.updateByNumber(req.params.orderNumber, { requestSent: true }, req.user._id);
  if (!order) throw new ApiError(404, 'NOT_FOUND');
  res.json({ order });
}));

// Payment receipt (photo, screenshot or PDF): the order's owner and the admins only.
router.put('/:orderNumber/receipt', asyncRoute(async (req, res) => {
  res.json({ order: await attachReceipt(await Order.findByNumber(...ownerFilter(req)), req.body) });
}));

router.get('/:orderNumber/receipt', asyncRoute(async (req, res) => {
  const order = await Order.findByNumber(...ownerFilter(req));
  const receipt = order && await Receipt.find(order._id);
  if (!receipt) throw new ApiError(404, 'NOT_FOUND');
  const extension = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }[receipt.mime];
  res.setHeader('Content-Disposition', `inline; filename="recu-${order.orderNumber.slice(0, 12)}.${extension}"`);
  res.type(receipt.mime).send(receipt.data);
}));

router.patch('/:orderNumber', asyncRoute(async (req, res) => {
  if (req.user.role !== 'admin') throw new ApiError(403, 'FORBIDDEN');
  const existing = await Order.findByNumber(req.params.orderNumber);
  if (!existing) throw new ApiError(404, 'NOT_FOUND');
  const updates = {};
  if (req.body.status !== undefined) {
    if (!['pending_confirmation', 'processing', 'delivered', 'cancelled'].includes(req.body.status)) throw new ApiError(400, 'INVALID_ORDER');
    updates.status = req.body.status;
  }
  if (req.body.paymentStatus !== undefined) {
    if (!['unpaid', 'paid'].includes(req.body.paymentStatus)) throw new ApiError(400, 'INVALID_ORDER');
    updates.paymentStatus = req.body.paymentStatus;
  }
  if (typeof req.body.paymentProof === 'string') {
    updates.paymentProof = req.body.paymentProof.trim().slice(0, 200);
  }
  // A delivered order stays paid: its accounts are already with the customer.
  if (updates.paymentStatus === 'unpaid' && (updates.status ?? existing.status) === 'delivered') throw new ApiError(409, 'ORDER_NOT_PAID');
  let order, missingAccounts = 0;
  if (updates.status === 'delivered') {
    order = await deliverOrder(existing, updates);
  } else {
    order = await Order.updateByNumber(req.params.orderNumber, updates);
    // Only the payment is confirmed: the order gets what the stock has and is delivered right away when that covers
    // everything. When the admin picks a status, the accounts stay in stock until they mark the order delivered.
    if (updates.status === undefined) ({ order, missingAccounts } = await fulfillOrder(order));
  }
  if (order.paymentStatus === 'paid' || order.status === 'delivered') {
    const earnedPoints = await awardOrderPoints(existing);
    if (earnedPoints) order = await Order.updateById(order._id, { pointsAwarded: earnedPoints });
  }
  await audit.record(req, 'order.update', req.params.orderNumber, JSON.stringify({ status: updates.status, paymentStatus: updates.paymentStatus }));
  res.json({ order, missingAccounts });
}));

router.delete('/:orderNumber', asyncRoute(async (req, res) => {
  if (req.user.role !== 'admin') throw new ApiError(403, 'FORBIDDEN');
  if (!await Order.removeByNumber(req.params.orderNumber)) throw new ApiError(404, 'NOT_FOUND');
  await audit.record(req, 'order.delete', req.params.orderNumber);
  res.json({ deleted: true });
}));

module.exports = router;
