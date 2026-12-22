require('./setup');
const { test, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const request = require('supertest');
process.env.JWT_SECRET = 'test-only-secret-with-more-than-32-characters';
process.env.CLIENT_URL = 'http://localhost:3000';
const db = require('../config/db');
const app = require('../app');
const User = require('../models/User');
const Order = require('../models/Order');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const PDF = Buffer.from('%PDF-1.4\n%%EOF\n');
const dataUrl = (data, mime = 'image/png') => `data:${mime};base64,${data.toString('base64')}`;
const body = (extra = {}) => ({
  requestId: randomUUID(), customer: { name: 'Sami Ben Ali', phone: '20 123 456' },
  items: [{ slug: 'valorant-points', planId: 'vp-1000', quantity: 1 }], currency: 'TND', paymentMethod: 'd17', ...extra,
});
let sami, other, admin;
before(async () => {
  await db.connectDB('pglite://memory');
  [sami, other, admin] = [request.agent(app), request.agent(app), request.agent(app)];
  for (const [agent, name] of [[sami, 'sami'], [other, 'other'], [admin, 'boss']]) {
    await agent.post('/api/auth/register').send({ username: name, email: name + '@example.com', password: 'password123' }).expect(201);
  }
  await User.setRole('boss@example.com', 'admin');
  // An admin role change ends open sessions.
  await admin.post('/api/auth/login').send({ email: 'boss@example.com', password: 'password123' }).expect(200);
});
after(() => db.closeDB());
const saved = { currencies: process.env.SHOP_CURRENCIES, crypto: process.env.CRYPTO_PAYMENTS_ENABLED };
afterEach(() => { process.env.SHOP_CURRENCIES = saved.currencies; process.env.CRYPTO_PAYMENTS_ENABLED = saved.crypto; });
const newOrder = async () => (await sami.post('/api/orders').send(body()).expect(201)).body.order;

test('by default only dinars are offered and crypto is hidden and refused, even with a wallet set', async () => {
  delete process.env.SHOP_CURRENCIES; delete process.env.CRYPTO_PAYMENTS_ENABLED;
  process.env.TRC20_ADDRESS = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
  try {
    const config = (await request(app).get('/api/payments/config').expect(200)).body;
    assert.deepEqual(config.currencies, ['TND']);
    assert.equal(config.crypto, false);
    assert.deepEqual([config.trc20.enabled, config.trc20.address], [false, null]);
    for (const refused of [{ currency: 'EUR' }, { currency: 'USD' }, { paymentMethod: 'crypto' }, { paymentMethod: 'usdt_trc20', currency: 'USD' }]) {
      await sami.post('/api/orders').send(body(refused)).expect(400);
    }
    await sami.post('/api/orders').send(body()).expect(201);
    // Both come back from backend/.env alone.
    process.env.SHOP_CURRENCIES = 'TND, eur,USD'; process.env.CRYPTO_PAYMENTS_ENABLED = 'true';
    const back = (await request(app).get('/api/payments/config').expect(200)).body;
    assert.deepEqual(back.currencies, ['TND', 'EUR', 'USD']);
    assert.equal(back.trc20.enabled, true);
    await sami.post('/api/orders').send(body({ paymentMethod: 'crypto' })).expect(201);
  } finally { delete process.env.TRC20_ADDRESS; }
});

test('a receipt is attached, replaced and only readable by its owner and the admin', async () => {
  const order = await newOrder();
  const url = '/api/orders/' + order.orderNumber + '/receipt';
  assert.equal(order.receipt, null);
  await sami.get(url).expect(404);
  const attached = (await sami.put(url).send({ dataUrl: dataUrl(PNG), name: 'recu d17.png' }).expect(200)).body.order;
  assert.deepEqual([attached.receipt.mime, attached.receipt.name], ['image/png', 'recu d17.png']);
  await other.put(url).send({ dataUrl: dataUrl(PNG) }).expect(404);
  await other.get(url).expect(404);
  await request(app).get(url).expect(401);
  const seen = await admin.get(url).expect(200).expect('Content-Type', /image\/png/);
  assert.ok(seen.body.equals(PNG));
  const listed = (await admin.get('/api/orders?scope=all').expect(200)).body.orders.find(o => o.orderNumber === order.orderNumber);
  assert.equal(listed.receipt.name, 'recu d17.png');
  await sami.put(url).send({ dataUrl: dataUrl(PDF, 'application/pdf'), name: 'recu.pdf' }).expect(200);
  await admin.get(url).expect(200).expect('Content-Type', /application\/pdf/);
});

test('a receipt can be added from the phone-based tracking with the right phone only', async () => {
  const { orderNumber } = await newOrder();
  const send = phone => request(app).post('/api/orders/track/receipt').send({ orderNumber, phone, dataUrl: dataUrl(PNG), name: 'x.png' });
  await send('+21699999999').expect(404);
  assert.equal((await send('+21620123456').expect(200)).body.order.receipt.mime, 'image/png');
});

test('other file types, oversized files and closed orders are refused', async () => {
  const { orderNumber, _id } = await newOrder();
  const put = value => sami.put('/api/orders/' + orderNumber + '/receipt').send({ dataUrl: value });
  // The content decides, not the announced type.
  await put(dataUrl(Buffer.from('<script>alert(1)</script>'), 'image/png')).expect(400);
  await put('not a file').expect(400);
  await put(dataUrl(Buffer.concat([PNG, Buffer.alloc(4 * 1024 * 1024)]))).expect(413);
  await Order.updateById(_id, { paymentStatus: 'paid' });
  assert.equal((await put(dataUrl(PNG)).expect(409)).body.code, 'RECEIPT_CLOSED');
});

test('a request counts as sent once its customer clicked, not anyone else', async () => {
  const { orderNumber, requestSent } = await newOrder();
  assert.equal(requestSent, false);
  await other.post('/api/orders/' + orderNumber + '/sent').send({}).expect(404);
  await admin.post('/api/orders/' + orderNumber + '/sent').send({}).expect(404);
  assert.equal((await Order.findByNumber(orderNumber)).requestSent, false);
  assert.equal((await sami.post('/api/orders/' + orderNumber + '/sent').send({}).expect(200)).body.order.requestSent, true);
  const tracked = await newOrder();
  const send = phone => request(app).post('/api/orders/track/sent').send({ orderNumber: tracked.orderNumber, phone });
  await send('+21699999999').expect(404);
  assert.equal((await send('+21620123456').expect(200)).body.order.requestSent, true);
});
