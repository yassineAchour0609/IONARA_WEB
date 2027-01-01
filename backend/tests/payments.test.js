require('./setup');
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const db = require('../config/db');
const request = require('supertest');
process.env.JWT_SECRET = 'test-only-secret-with-more-than-32-characters';
process.env.CLIENT_URL = 'http://localhost:3000';
process.env.CARD_PAYMENTS_ENABLED = 'true';
const app = require('../app');
const User = require('../models/User');
const Order = require('../models/Order');
const { setHttpClient } = require('../lib/payments');

// Fake gateway: records calls and answers like Konnect / Flouci would. No real network calls are made.
const gateway = { calls: [], statuses: {}, amounts: {} };
const fakeGateway = async (url, options = {}) => {
  gateway.calls.push({ url, method: options.method || 'GET', headers: options.headers, body: options.body ? JSON.parse(options.body) : null });
  if (url.endsWith('/payments/init-payment')) {
    const ref = 'kref-' + gateway.calls.length;
    gateway.amounts[ref] = JSON.parse(options.body).amount;
    return { payUrl: 'https://gateway.sandbox.konnect.network/pay?payment_ref=' + ref, paymentRef: ref };
  }
  if (url.endsWith('/generate_payment')) {
    const id = 'fid-' + gateway.calls.length;
    gateway.amounts[id] = Number(JSON.parse(options.body).amount);
    return { result: { success: true, payment_id: id, link: 'https://flouci.com/pay/' + id, developer_tracking_id: JSON.parse(options.body).developer_tracking_id } };
  }
  const konnect = url.match(/\/payments\/([^/]+)$/);
  if (konnect) return { payment: { status: gateway.statuses[konnect[1]] || 'pending', amount: gateway.amounts[konnect[1]] } };
  const flouci = url.match(/\/verify_payment\/([^/]+)$/);
  if (flouci) return { success: true, result: { status: gateway.statuses[flouci[1]] || 'PENDING', amount: gateway.amounts[flouci[1]] } };
  if (url.includes('api.trongrid.io/v1/accounts/')) { gateway.tron = url; return { success: true, data: gateway.transfers || [], meta: {} }; }
  throw new Error('unexpected gateway call ' + url);
};
setHttpClient(fakeGateway);

function useProvider(name) {
  for (const key of ['PAYMENT_PROVIDER', 'KONNECT_API_KEY', 'KONNECT_WALLET_ID', 'FLOUCI_PUBLIC_KEY', 'FLOUCI_PRIVATE_KEY']) delete process.env[key];
  if (name === 'konnect') Object.assign(process.env, { PAYMENT_PROVIDER: 'konnect', KONNECT_API_KEY: 'test-key', KONNECT_WALLET_ID: 'wallet-1' });
  if (name === 'flouci') Object.assign(process.env, { PAYMENT_PROVIDER: 'flouci', FLOUCI_PUBLIC_KEY: 'pub', FLOUCI_PRIVATE_KEY: 'priv' });
}

const orderBody = (extra = {}) => ({
  requestId: randomUUID(), customer: { name: 'Sami Ben Ali', phone: '20 123 456' },
  items: [{ slug: 'valorant-points', planId: 'vp-1000', quantity: 1 }], currency: 'TND', paymentMethod: 'online', ...extra,
});

let sami, other;
before(async () => {
  await db.connectDB('pglite://memory');
  sami = request.agent(app); other = request.agent(app);
  await sami.post('/api/auth/register').send({ username: 'Sami', email: 'sami@example.com', password: 'password123' }).expect(201);
  await other.post('/api/auth/register').send({ username: 'Other', email: 'other@example.com', password: 'password123' }).expect(201);
});
after(async () => { await db.closeDB(); });
beforeEach(() => { gateway.calls = []; });

test('online payment is off and refused until a provider is configured', async () => {
  useProvider(null);
  const config = await request(app).get('/api/payments/config').expect(200);
  assert.deepEqual(config.body, { enabled: false, provider: null, currency: 'TND', currencies: ['TND', 'EUR', 'USD'], crypto: true, trc20: { enabled: false, address: null, currency: 'USD' } });
  await sami.post('/api/orders').send(orderBody()).expect(400);
  Object.assign(process.env, { PAYMENT_PROVIDER: 'konnect' }); // provider named but no credentials
  assert.equal((await request(app).get('/api/payments/config')).body.enabled, false);
  const manual = await sami.post('/api/orders').send(orderBody({ paymentMethod: 'd17' })).expect(201);
  await sami.post(`/api/orders/${manual.body.order.orderNumber}/pay`).send({}).expect(503);
  assert.equal(gateway.calls.length, 0);
});

test('card payments stay hidden and refused while CARD_PAYMENTS_ENABLED is off, even with a provider configured', async () => {
  useProvider('konnect');
  process.env.CARD_PAYMENTS_ENABLED = 'false';
  try {
    const config = (await request(app).get('/api/payments/config').expect(200)).body;
    assert.equal(config.enabled, false);
    assert.equal(config.provider, null);
    await sami.post('/api/orders').send(orderBody()).expect(400);
    const manual = await sami.post('/api/orders').send(orderBody({ paymentMethod: 'd17' })).expect(201);
    await sami.post(`/api/orders/${manual.body.order.orderNumber}/pay`).send({}).expect(503);
    assert.equal(gateway.calls.length, 0);
  } finally {
    process.env.CARD_PAYMENTS_ENABLED = 'true';
  }
});

test('Konnect: pay link, owner-only, webhook re-verifies with the gateway before marking paid', async () => {
  useProvider('konnect');
  assert.deepEqual((await request(app).get('/api/payments/config')).body, { enabled: true, provider: 'konnect', currency: 'TND', currencies: ['TND', 'EUR', 'USD'], crypto: true, trc20: { enabled: false, address: null, currency: 'USD' } });
  await sami.post('/api/orders').send(orderBody({ currency: 'EUR' })).expect(400);
  const { order } = (await sami.post('/api/orders').send(orderBody()).expect(201)).body;
  assert.equal(order.paymentMethod, 'online');
  await other.post(`/api/orders/${order.orderNumber}/pay`).send({}).expect(404);
  const pay = await sami.post(`/api/orders/${order.orderNumber}/pay`).send({}).expect(200);
  assert.match(pay.body.payUrl, /^https:\/\/gateway\.sandbox\.konnect\.network\/pay/);
  const init = gateway.calls[0];
  assert.equal(init.headers['x-api-key'], 'test-key');
  assert.equal(init.body.receiverWalletId, 'wallet-1');
  assert.equal(init.body.amount, Math.round(order.total * 1000));
  assert.equal(init.body.token, 'TND');
  assert.equal(init.body.orderId, order.orderNumber);
  assert.equal(init.body.webhook, 'http://localhost:3000/api/payments/webhook/konnect');
  assert.equal(init.body.successUrl, `http://localhost:3000/?payment=success&order=${order.orderNumber}`);
  // Asking again while the session is valid reuses it instead of creating a second gateway payment.
  const again = await sami.post(`/api/orders/${order.orderNumber}/pay`).send({}).expect(200);
  assert.equal(again.body.payUrl, pay.body.payUrl);
  assert.equal(gateway.calls.length, 1);
  const ref = (await Order.findByNumber(order.orderNumber)).onlinePayment.reference;
  // A webhook for a payment that is still pending changes nothing.
  await request(app).get('/api/payments/webhook/konnect').query({ payment_ref: ref }).expect(200);
  assert.equal((await Order.findByNumber(order.orderNumber)).paymentStatus, 'unpaid');
  await request(app).get('/api/payments/webhook/konnect').query({ payment_ref: 'forged' }).expect(404);
  await request(app).get('/api/payments/webhook/flouci').query({ payment_id: ref }).expect(404);
  gateway.statuses[ref] = 'completed';
  await request(app).get('/api/payments/webhook/konnect').query({ payment_ref: ref }).expect(200);
  const paid = await Order.findByNumber(order.orderNumber);
  assert.equal(paid.paymentStatus, 'paid');
  assert.equal(paid.status, 'processing');
  assert.equal(paid.onlinePayment.status, 'paid');
  assert.ok(paid.pointsAwarded > 0);
  const points = (await User.findByEmail('sami@example.com')).loyaltyPoints;
  // Duplicate webhook and the paid order cannot be charged again or rewarded twice.
  await request(app).get('/api/payments/webhook/konnect').query({ payment_ref: ref }).expect(200);
  assert.equal((await User.findByEmail('sami@example.com')).loyaltyPoints, points);
  await sami.post(`/api/orders/${order.orderNumber}/pay`).send({}).expect(409);
});

test('an Ooredoo order paid by card in the end is charged without the Ooredoo extra', async () => {
  useProvider('konnect');
  const plain = (await sami.post('/api/orders').send(orderBody()).expect(201)).body.order;
  const { order } = (await sami.post('/api/orders').send(orderBody({ paymentMethod: 'solde ooredoo' })).expect(201)).body;
  assert.ok(Number.isInteger(order.total) && order.total > plain.total);
  assert.equal(Math.round((order.total - order.paymentFee) * 1000), Math.round(plain.total * 1000));
  await sami.post('/api/orders').send(orderBody({ paymentMethod: 'solde ooredoo', expectedTotal: plain.total })).expect(409);
  await sami.post('/api/orders').send(orderBody({ paymentMethod: 'solde ooredoo', currency: 'EUR' })).expect(400);
  await sami.post(`/api/orders/${order.orderNumber}/pay`).send({}).expect(200);
  assert.equal(gateway.calls[0].body.amount, Math.round(plain.total * 1000));
  const switched = await Order.findByNumber(order.orderNumber);
  assert.deepEqual([switched.paymentMethod, switched.paymentFee, switched.total], ['online', 0, plain.total]);
});

test('Flouci: verify after redirect marks paid; amount mismatch and failure do not', async () => {
  useProvider('flouci');
  const { order } = (await sami.post('/api/orders').send(orderBody()).expect(201)).body;
  const pay = await sami.post(`/api/orders/${order.orderNumber}/pay`).send({}).expect(200);
  assert.match(pay.body.payUrl, /^https:\/\/flouci\.com\/pay\//);
  assert.equal(gateway.calls[0].headers.Authorization, 'Bearer pub:priv');
  assert.equal(gateway.calls[0].body.amount, String(Math.round(order.total * 1000)));
  const id = (await Order.findByNumber(order.orderNumber)).onlinePayment.reference;
  gateway.statuses[id] = 'FAILURE';
  let res = await sami.post(`/api/orders/${order.orderNumber}/pay/verify`).send({}).expect(200);
  assert.equal(res.body.order.paymentStatus, 'unpaid');
  assert.equal(res.body.order.onlinePayment.status, 'failed');
  // A failed session is replaced by a new one on retry.
  const retry = await sami.post(`/api/orders/${order.orderNumber}/pay`).send({}).expect(200);
  assert.notEqual(retry.body.payUrl, pay.body.payUrl);
  const newId = (await Order.findByNumber(order.orderNumber)).onlinePayment.reference;
  gateway.statuses[newId] = 'SUCCESS';
  gateway.amounts[newId] = 1000; // gateway reports less than the order total
  res = await sami.post(`/api/orders/${order.orderNumber}/pay/verify`).send({}).expect(200);
  assert.equal(res.body.order.paymentStatus, 'unpaid');
  assert.equal(res.body.order.onlinePayment.status, 'amount_mismatch');
  const second = (await sami.post('/api/orders').send(orderBody()).expect(201)).body.order;
  await sami.post(`/api/orders/${second.orderNumber}/pay`).send({}).expect(200);
  const secondId = (await Order.findByNumber(second.orderNumber)).onlinePayment.reference;
  gateway.statuses[secondId] = 'SUCCESS';
  await other.post(`/api/orders/${second.orderNumber}/pay/verify`).send({}).expect(404);
  res = await sami.post(`/api/orders/${second.orderNumber}/pay/verify`).send({}).expect(200);
  assert.equal(res.body.order.paymentStatus, 'paid');
});

test('gateway errors return 502 without changing the order', async () => {
  useProvider('konnect');
  setHttpClient(async () => { throw new Error('down'); });
  try {
    const { order } = (await sami.post('/api/orders').send(orderBody()).expect(201)).body;
    const res = await sami.post(`/api/orders/${order.orderNumber}/pay`).send({}).expect(502);
    assert.equal(res.body.code, 'PAYMENT_GATEWAY_ERROR');
    assert.equal((await Order.findByNumber(order.orderNumber)).onlinePayment?.reference, undefined);
  } finally { setHttpClient(null); }
});

const WALLET = 'TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf';
const USDT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const hash = n => String(n).repeat(64).slice(0, 64);

test('USDT TRC20: priced in USD, verified on-chain, one transaction pays one order', async () => {
  useProvider(null);
  setHttpClient(fakeGateway);
  // Off until a wallet is configured.
  await sami.post('/api/orders').send(orderBody({ paymentMethod: 'usdt_trc20', currency: 'USD' })).expect(400);
  process.env.TRC20_ADDRESS = WALLET;
  try {
    const config = (await request(app).get('/api/payments/config').expect(200)).body;
    assert.deepEqual(config.trc20, { enabled: true, address: WALLET, currency: 'USD' });
    await sami.post('/api/orders').send(orderBody({ paymentMethod: 'usdt_trc20', currency: 'TND' })).expect(400);
    const order = (await sami.post('/api/orders').send(orderBody({ paymentMethod: 'usdt_trc20', currency: 'USD' })).expect(201)).body.order;
    assert.equal(order.cryptoPayment.address, WALLET);
    assert.equal(order.cryptoPayment.status, 'awaiting');
    // The order must be paid with its own unique amount (total + a few thousandths), to the micro-USDT.
    const micro = String(Math.round(order.cryptoPayment.amount * 1000) * 1000);
    assert.ok(order.cryptoPayment.amount > order.total);
    const since = new Date(order.createdAt).getTime();
    await sami.post(`/api/orders/${order.orderNumber}/crypto`).send({ txHash: 'nope' }).expect(400);
    await other.post(`/api/orders/${order.orderNumber}/crypto`).send({ txHash: hash('a') }).expect(404);
    // Not on-chain yet: saved as submitted, still unpaid.
    gateway.transfers = [];
    let res = await sami.post(`/api/orders/${order.orderNumber}/crypto`).send({ txHash: hash('a') }).expect(200);
    assert.equal(res.body.verified, false);
    assert.equal(res.body.order.cryptoPayment.status, 'submitted');
    assert.match(gateway.tron, new RegExp(`/accounts/${WALLET}/transactions/trc20\\?.*contract_address=${USDT}`));
    // Wrong token, wrong recipient and too-small amounts never count.
    gateway.transfers = [
      { transaction_id: hash('b'), to: WALLET, value: micro, block_timestamp: since + 1000, token_info: { address: 'TFakeToken111111111111111111111111' } },
      { transaction_id: hash('c'), to: 'TOtherWallet11111111111111111111111', value: micro, block_timestamp: since + 1000, token_info: { address: USDT } },
      { transaction_id: hash('d'), to: WALLET, value: '1000', block_timestamp: since + 1000, token_info: { address: USDT } },
    ];
    for (const h of ['b', 'c']) {
      res = await sami.post(`/api/orders/${order.orderNumber}/crypto`).send({ txHash: hash(h) }).expect(200);
      assert.equal(res.body.order.paymentStatus, 'unpaid');
    }
    res = await sami.post(`/api/orders/${order.orderNumber}/crypto`).send({ txHash: hash('d') }).expect(200);
    assert.equal(res.body.order.cryptoPayment.status, 'amount_mismatch');
    // The order total without the unique part is not this order's payment (it may be another customer's).
    gateway.transfers = [{ transaction_id: hash('f'), to: WALLET, value: String(Math.round(order.total * 100) * 10000), block_timestamp: since + 1000, token_info: { address: USDT } }];
    res = await sami.post(`/api/orders/${order.orderNumber}/crypto`).send({ txHash: hash('f') }).expect(200);
    assert.equal(res.body.order.cryptoPayment.status, 'amount_mismatch');
    assert.equal(res.body.order.cryptoPayment.txHash, undefined, 'a rejected hash is not kept on the order');
    // A real transfer of the exact amount marks the order paid.
    gateway.transfers = [{ transaction_id: hash('e'), to: WALLET, value: micro, block_timestamp: since + 5000, token_info: { address: USDT } }];
    res = await sami.post(`/api/orders/${order.orderNumber}/crypto`).send({ txHash: '0x' + hash('e').toUpperCase() }).expect(200);
    assert.equal(res.body.verified, true);
    assert.equal(res.body.order.paymentStatus, 'paid');
    assert.equal(res.body.order.status, 'processing');
    assert.equal(res.body.order.cryptoPayment.txHash, hash('e'));
    // The same transaction cannot pay a second order.
    const second = (await sami.post('/api/orders').send(orderBody({ paymentMethod: 'usdt_trc20', currency: 'USD' })).expect(201)).body.order;
    res = await sami.post(`/api/orders/${second.orderNumber}/crypto`).send({ txHash: hash('e') }).expect(409);
    assert.equal(res.body.code, 'TX_ALREADY_USED');
  } finally { delete process.env.TRC20_ADDRESS; gateway.transfers = []; }
});

test('USDT TRC20: a customer cannot claim or block another customer\'s payment with its public transaction ID', async () => {
  useProvider(null);
  setHttpClient(fakeGateway);
  process.env.TRC20_ADDRESS = WALLET;
  try {
    const victimOrder = (await sami.post('/api/orders').send(orderBody({ paymentMethod: 'usdt_trc20', currency: 'USD' })).expect(201)).body.order;
    const attackerOrder = (await other.post('/api/orders').send(orderBody({ paymentMethod: 'usdt_trc20', currency: 'USD' })).expect(201)).body.order;
    assert.notEqual(victimOrder.cryptoPayment.amount, attackerOrder.cryptoPayment.amount);
    // The victim pays their exact amount; the attacker sees the transfer on-chain and pastes its hash first.
    const since = new Date(victimOrder.createdAt).getTime();
    gateway.transfers = [{ transaction_id: hash('9'), to: WALLET, value: String(Math.round(victimOrder.cryptoPayment.amount * 1000) * 1000), block_timestamp: since + 1000, token_info: { address: USDT } }];
    let res = await other.post(`/api/orders/${attackerOrder.orderNumber}/crypto`).send({ txHash: hash('9') }).expect(200);
    assert.equal(res.body.verified, false);
    assert.equal(res.body.order.paymentStatus, 'unpaid');
    assert.equal(res.body.order.cryptoPayment.txHash, undefined);
    // The victim's order is still paid by that transaction.
    res = await sami.post(`/api/orders/${victimOrder.orderNumber}/crypto`).send({ txHash: hash('9') }).expect(200);
    assert.equal(res.body.verified, true);
    assert.equal(res.body.order.paymentStatus, 'paid');
    // A transfer sent well before the order existed is not accepted either.
    const late = (await other.post('/api/orders').send(orderBody({ paymentMethod: 'usdt_trc20', currency: 'USD' })).expect(201)).body.order;
    gateway.transfers = [{ transaction_id: hash('8'), to: WALLET, value: String(Math.round(late.cryptoPayment.amount * 1000) * 1000), block_timestamp: new Date(late.createdAt).getTime() - 5 * 60 * 1000, token_info: { address: USDT } }];
    res = await other.post(`/api/orders/${late.orderNumber}/crypto`).send({ txHash: hash('8') }).expect(200);
    assert.equal(res.body.order.paymentStatus, 'unpaid');
  } finally { delete process.env.TRC20_ADDRESS; gateway.transfers = []; }
});

test('USDT TRC20 auto-detection: unique amount per order, paid as soon as that exact amount arrives', async () => {
  const watcher = require('../lib/payments/trc20Watcher');
  useProvider(null);
  setHttpClient(fakeGateway);
  process.env.TRC20_ADDRESS = WALLET;
  try {
    const a = (await sami.post('/api/orders').send(orderBody({ paymentMethod: 'usdt_trc20', currency: 'USD' })).expect(201)).body.order;
    const b = (await sami.post('/api/orders').send(orderBody({ paymentMethod: 'usdt_trc20', currency: 'USD' })).expect(201)).body.order;
    for (const o of [a, b]) {
      assert.ok(o.cryptoPayment.amount > o.total && o.cryptoPayment.amount <= o.total + 0.3, 'amount is total + a few thousandths');
      assert.ok(new Date(o.cryptoPayment.expiresAt) > new Date());
    }
    assert.notEqual(a.cryptoPayment.amount, b.cryptoPayment.amount);
    await other.get(`/api/orders/${a.orderNumber}/crypto`).expect(404);
    const micro = amount => String(Math.round(amount * 1000) * 1000);
    const since = new Date(a.createdAt).getTime();
    // Nothing yet, then a transfer of the plain total (ambiguous) and one to another wallet: still unpaid.
    gateway.transfers = [
      { transaction_id: hash('1'), to: WALLET, value: micro(a.total), block_timestamp: since + 1000, token_info: { address: USDT } },
      { transaction_id: hash('2'), to: 'TOtherWallet11111111111111111111111', value: micro(a.cryptoPayment.amount), block_timestamp: since + 1000, token_info: { address: USDT } },
    ];
    watcher._reset();
    let res = await sami.get(`/api/orders/${a.orderNumber}/crypto`).expect(200);
    assert.equal(res.body.order.paymentStatus, 'unpaid');
    // The exact unique amount arrives: order A is paid automatically, B is untouched.
    gateway.transfers.push({ transaction_id: hash('3'), to: WALLET, value: micro(a.cryptoPayment.amount), block_timestamp: since + 2000, token_info: { address: USDT } });
    watcher._reset();
    res = await sami.get(`/api/orders/${a.orderNumber}/crypto`).expect(200);
    assert.equal(res.body.order.paymentStatus, 'paid');
    assert.equal(res.body.order.cryptoPayment.txHash, hash('3'));
    assert.equal((await Order.findByNumber(b.orderNumber)).paymentStatus, 'unpaid');
    // The countdown can be restarted while unpaid.
    const renewed = (await sami.post(`/api/orders/${b.orderNumber}/crypto/renew`).send({}).expect(200)).body.order;
    assert.equal(renewed.cryptoPayment.amount, b.cryptoPayment.amount);
    await sami.post(`/api/orders/${a.orderNumber}/crypto/renew`).send({}).expect(400);
  } finally { delete process.env.TRC20_ADDRESS; gateway.transfers = []; }
});

test('USDT TRC20: an order is refused when no unique amount is left for its price', async () => {
  const watcher = require('../lib/payments/trc20Watcher');
  const original = watcher.uniqueAmount;
  process.env.TRC20_ADDRESS = WALLET;
  watcher.uniqueAmount = async () => null;
  try {
    const before = (await sami.get('/api/orders').expect(200)).body.orders.length;
    const res = await sami.post('/api/orders').send(orderBody({ paymentMethod: 'usdt_trc20', currency: 'USD' })).expect(400);
    assert.equal(res.body.code, 'PAYMENT_UNAVAILABLE');
    assert.equal((await sami.get('/api/orders').expect(200)).body.orders.length, before, 'no order created');
  } finally { watcher.uniqueAmount = original; delete process.env.TRC20_ADDRESS; }
});

test('USDT TRC20: orders placed at the same moment never share a unique amount', async () => {
  process.env.TRC20_ADDRESS = WALLET;
  const random = Math.random;
  Math.random = () => 0; // every order would pick the same "first free" amount without the lock
  // Slows down the amount lookups made outside a transaction, so that concurrent orders really interleave.
  const query = db.query;
  db.query = async (sql, params) => {
    const result = await query(sql, params);
    if (/SELECT crypto_amount FROM orders/.test(sql)) await new Promise(r => setTimeout(r, 30));
    return result;
  };
  try {
    const orders = (await Promise.all(Array.from({ length: 8 }, (_, i) => (i % 2 ? sami : other).post('/api/orders').send(orderBody({ paymentMethod: 'usdt_trc20', currency: 'USD' })))))
      .map(res => { assert.equal(res.status, 201); return res.body.order; });
    const amounts = orders.map(o => o.cryptoPayment.amount);
    assert.equal(new Set(amounts).size, amounts.length, 'all amounts are different: ' + amounts.join(', '));
  } finally { Math.random = random; db.query = query; delete process.env.TRC20_ADDRESS; }
});

test('USDT TRC20: a pasted transaction ID never pays an order whose amount another unpaid order also expects', async () => {
  useProvider(null);
  setHttpClient(fakeGateway);
  process.env.TRC20_ADDRESS = WALLET;
  try {
    const a = (await sami.post('/api/orders').send(orderBody({ paymentMethod: 'usdt_trc20', currency: 'USD' })).expect(201)).body.order;
    const b = (await other.post('/api/orders').send(orderBody({ paymentMethod: 'usdt_trc20', currency: 'USD' })).expect(201)).body.order;
    // Forced collision (as could exist in data saved by an older version).
    await db.query('UPDATE orders SET crypto_amount = $1 WHERE order_number = $2', [a.cryptoPayment.amount, b.orderNumber]);
    gateway.transfers = [{ transaction_id: hash('7'), to: WALLET, value: String(Math.round(a.cryptoPayment.amount * 1000) * 1000), block_timestamp: new Date(a.createdAt).getTime() + 1000, token_info: { address: USDT } }];
    const res = await other.post(`/api/orders/${b.orderNumber}/crypto`).send({ txHash: hash('7') }).expect(200);
    assert.equal(res.body.verified, false);
    assert.equal(res.body.order.paymentStatus, 'unpaid');
  } finally { delete process.env.TRC20_ADDRESS; gateway.transfers = []; }
});

test('USDT TRC20: the same order sent twice at once keeps the amount reserved first', async () => {
  process.env.TRC20_ADDRESS = WALLET;
  try {
    const body = orderBody({ paymentMethod: 'usdt_trc20', currency: 'USD' });
    const [first, second] = await Promise.all([sami.post('/api/orders').send(body), sami.post('/api/orders').send(body)]);
    const orders = [first, second].map(r => { assert.ok([200, 201].includes(r.status)); return r.body.order; });
    assert.equal(orders[0].orderNumber, orders[1].orderNumber);
    const stored = (await db.query('SELECT crypto_amount FROM orders WHERE order_number = $1', [orders[0].orderNumber])).rows[0].crypto_amount;
    for (const o of orders) if (o.cryptoPayment) assert.equal(o.cryptoPayment.amount, Number(stored));
    const watcher = require('../lib/payments/trc20Watcher');
    const order = (await db.query('SELECT id, total FROM orders WHERE order_number = $1', [orders[0].orderNumber])).rows[0];
    assert.equal(await watcher.reserveAmount(order.id, Number(order.total), WALLET), Number(stored), 'a second reservation returns the first amount');
    assert.equal((await db.query('SELECT crypto_amount FROM orders WHERE id = $1', [order.id])).rows[0].crypto_amount, stored);
  } finally { delete process.env.TRC20_ADDRESS; }
});
