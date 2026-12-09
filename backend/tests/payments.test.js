const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const request = require('supertest');
process.env.JWT_SECRET = 'test-only-secret-with-more-than-32-characters';
process.env.CLIENT_URL = 'http://localhost:3000';
const app = require('../app');
const User = require('../models/User');
const Order = require('../models/Order');
const { setHttpClient } = require('../lib/payments');

// Fake gateway: records calls and answers like Konnect / Flouci would. No real network calls are made.
const gateway = { calls: [], statuses: {}, amounts: {} };
setHttpClient(async (url, options = {}) => {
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
  throw new Error('unexpected gateway call ' + url);
});

function useProvider(name) {
  for (const key of ['PAYMENT_PROVIDER', 'KONNECT_API_KEY', 'KONNECT_WALLET_ID', 'FLOUCI_PUBLIC_KEY', 'FLOUCI_PRIVATE_KEY']) delete process.env[key];
  if (name === 'konnect') Object.assign(process.env, { PAYMENT_PROVIDER: 'konnect', KONNECT_API_KEY: 'test-key', KONNECT_WALLET_ID: 'wallet-1' });
  if (name === 'flouci') Object.assign(process.env, { PAYMENT_PROVIDER: 'flouci', FLOUCI_PUBLIC_KEY: 'pub', FLOUCI_PRIVATE_KEY: 'priv' });
}

const orderBody = (extra = {}) => ({
  requestId: randomUUID(), customer: { name: 'Sami Ben Ali', phone: '20 123 456' },
  items: [{ slug: 'valorant-points', planId: 'vp-1000', quantity: 1 }], currency: 'TND', paymentMethod: 'online', ...extra,
});

let mongo, sami, other;
before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([User.init(), Order.init()]);
  sami = request.agent(app); other = request.agent(app);
  await sami.post('/api/auth/register').send({ username: 'Sami', email: 'sami@example.com', password: 'password123' }).expect(201);
  await other.post('/api/auth/register').send({ username: 'Other', email: 'other@example.com', password: 'password123' }).expect(201);
});
after(async () => { await mongoose.disconnect(); await mongo?.stop(); });
beforeEach(() => { gateway.calls = []; });

test('online payment is off and refused until a provider is configured', async () => {
  useProvider(null);
  const config = await request(app).get('/api/payments/config').expect(200);
  assert.deepEqual(config.body, { enabled: false, provider: null, currency: 'TND' });
  await sami.post('/api/orders').send(orderBody()).expect(400);
  Object.assign(process.env, { PAYMENT_PROVIDER: 'konnect' }); // provider named but no credentials
  assert.equal((await request(app).get('/api/payments/config')).body.enabled, false);
  const manual = await sami.post('/api/orders').send(orderBody({ paymentMethod: 'd17' })).expect(201);
  await sami.post(`/api/orders/${manual.body.order.orderNumber}/pay`).send({}).expect(503);
  assert.equal(gateway.calls.length, 0);
});

test('Konnect: pay link, owner-only, webhook re-verifies with the gateway before marking paid', async () => {
  useProvider('konnect');
  assert.deepEqual((await request(app).get('/api/payments/config')).body, { enabled: true, provider: 'konnect', currency: 'TND' });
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
  const ref = (await Order.findOne({ orderNumber: order.orderNumber })).onlinePayment.reference;
  // A webhook for a payment that is still pending changes nothing.
  await request(app).get('/api/payments/webhook/konnect').query({ payment_ref: ref }).expect(200);
  assert.equal((await Order.findOne({ orderNumber: order.orderNumber })).paymentStatus, 'unpaid');
  await request(app).get('/api/payments/webhook/konnect').query({ payment_ref: 'forged' }).expect(404);
  await request(app).get('/api/payments/webhook/flouci').query({ payment_id: ref }).expect(404);
  gateway.statuses[ref] = 'completed';
  await request(app).get('/api/payments/webhook/konnect').query({ payment_ref: ref }).expect(200);
  const paid = await Order.findOne({ orderNumber: order.orderNumber });
  assert.equal(paid.paymentStatus, 'paid');
  assert.equal(paid.status, 'processing');
  assert.equal(paid.onlinePayment.status, 'paid');
  assert.ok(paid.pointsAwarded > 0);
  const points = (await User.findOne({ email: 'sami@example.com' })).loyaltyPoints;
  // Duplicate webhook and the paid order cannot be charged again or rewarded twice.
  await request(app).get('/api/payments/webhook/konnect').query({ payment_ref: ref }).expect(200);
  assert.equal((await User.findOne({ email: 'sami@example.com' })).loyaltyPoints, points);
  await sami.post(`/api/orders/${order.orderNumber}/pay`).send({}).expect(409);
});

test('Flouci: verify after redirect marks paid; amount mismatch and failure do not', async () => {
  useProvider('flouci');
  const { order } = (await sami.post('/api/orders').send(orderBody()).expect(201)).body;
  const pay = await sami.post(`/api/orders/${order.orderNumber}/pay`).send({}).expect(200);
  assert.match(pay.body.payUrl, /^https:\/\/flouci\.com\/pay\//);
  assert.equal(gateway.calls[0].headers.Authorization, 'Bearer pub:priv');
  assert.equal(gateway.calls[0].body.amount, String(Math.round(order.total * 1000)));
  const id = (await Order.findOne({ orderNumber: order.orderNumber })).onlinePayment.reference;
  gateway.statuses[id] = 'FAILURE';
  let res = await sami.post(`/api/orders/${order.orderNumber}/pay/verify`).send({}).expect(200);
  assert.equal(res.body.order.paymentStatus, 'unpaid');
  assert.equal(res.body.order.onlinePayment.status, 'failed');
  // A failed session is replaced by a new one on retry.
  const retry = await sami.post(`/api/orders/${order.orderNumber}/pay`).send({}).expect(200);
  assert.notEqual(retry.body.payUrl, pay.body.payUrl);
  const newId = (await Order.findOne({ orderNumber: order.orderNumber })).onlinePayment.reference;
  gateway.statuses[newId] = 'SUCCESS';
  gateway.amounts[newId] = 1000; // gateway reports less than the order total
  res = await sami.post(`/api/orders/${order.orderNumber}/pay/verify`).send({}).expect(200);
  assert.equal(res.body.order.paymentStatus, 'unpaid');
  assert.equal(res.body.order.onlinePayment.status, 'amount_mismatch');
  const second = (await sami.post('/api/orders').send(orderBody()).expect(201)).body.order;
  await sami.post(`/api/orders/${second.orderNumber}/pay`).send({}).expect(200);
  const secondId = (await Order.findOne({ orderNumber: second.orderNumber })).onlinePayment.reference;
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
    assert.equal((await Order.findOne({ orderNumber: order.orderNumber })).onlinePayment?.reference, undefined);
  } finally { setHttpClient(null); }
});
