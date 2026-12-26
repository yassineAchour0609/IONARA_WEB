const { proveEmail } = require('./setup');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
process.env.JWT_SECRET = 'test-only-secret-with-more-than-32-characters';
process.env.CLIENT_URL = 'http://localhost:3000';
process.env.ADMIN_EMAILS = 'boss@example.com';
const db = require('../config/db');
const request = require('supertest');
const app = require('../app');
const catalog = require('../lib/catalog');
const { applySale, salePrice } = require('../lib/sale');
let admin, customer;
const SLUG = 'pack-1000-games', CARD = 'steam-gift-card';
const inOneHour = () => new Date(Date.now() + 3600e3).toISOString();
const anHourAgo = () => new Date(Date.now() - 3600e3).toISOString();
const order = extra => ({ requestId: randomUUID(), customer: { name: 'Client', phone: '+21622123456' }, currency: 'TND', items: [{ slug: SLUG, quantity: 1 }], ...extra });
const code = expected => r => assert.equal(r.body.code, expected);

before(async () => {
  await db.connectDB('pglite://memory');
  admin = request.agent(app); customer = request.agent(app);
  await admin.post('/api/auth/register').send({ username: 'Boss', email: 'boss@example.com', password: 'password123' }).expect(201);
  await proveEmail('boss@example.com');
  await admin.post('/api/auth/login').send({ email: 'boss@example.com', password: 'password123' }).expect(200);
  await customer.post('/api/auth/register').send({ username: 'Client', email: 'client@example.com', password: 'password123' }).expect(201);
});
after(async () => { await db.closeDB(); });

async function setSale(slug, sale) {
  const { body } = await admin.get('/api/admin/products').expect(200);
  return admin.put('/api/admin/products/' + slug).send({ ...body.products.find(p => p.slug === slug), sale });
}
const publicProduct = async slug => (await request(app).get('/api/products/' + slug).expect(200)).body.data;

test('sale prices are rounded and a paid product never becomes free', () => {
  assert.equal(salePrice(45, 33, 'TND'), 30.2);
  assert.equal(salePrice(9.99, 20, 'EUR'), 7.99);
  assert.equal(salePrice(null, 20, 'TND'), null);
  assert.equal(salePrice(0, 20, 'TND'), 0);
  for (const price of [0.001, 0.01, 0.05, 0.1]) assert.ok(salePrice(price, 90, 'TND') > 0);
});

test('a flash sale changes the shop price, the search price and the order, and shows the normal price crossed out', async () => {
  const endsAt = inOneHour();
  await setSale(SLUG, { percent: 20, endsAt }).then(r => assert.equal(r.status, 200));
  const product = await publicProduct(SLUG);
  assert.equal(product.prices.TND, 24);
  assert.equal(product.compareAtPrices.TND, 30);
  assert.deepEqual(product.sale, { percent: 20, endsAt });
  const search = await request(app).get('/api/products/search').query({ q: product.title }).expect(200);
  assert.equal(search.body.data.find(p => p.slug === SLUG).prices.TND, 24);
  const res = await customer.post('/api/orders').send(order({ expectedTotal: 24 })).expect(201);
  assert.equal(res.body.order.total, 24);
  // The admin panel keeps working on the normal price.
  const raw = (await admin.get('/api/admin/products')).body.products.find(p => p.slug === SLUG);
  assert.equal(raw.prices.TND, 30);
  assert.equal(raw.compareAtPrices, undefined);
});

test('an ended sale stops by itself, and a customer who saw the old total is asked again', async () => {
  const ended = { ...(await catalog.getProduct(SLUG)), sale: { percent: 20, endsAt: anHourAgo() } };
  assert.equal(applySale(ended).prices.TND, 30);
  await setSale(SLUG, { percent: 20, endsAt: anHourAgo() }).then(r => assert.equal(r.status, 200));
  const product = await publicProduct(SLUG);
  assert.equal(product.prices.TND, 30);
  assert.equal(product.sale, undefined);
  assert.equal(product.compareAtPrices, undefined);
  await customer.post('/api/orders').send(order({ expectedTotal: 24 })).expect(409).expect(code('PRICE_CHANGED'));
  assert.equal((await customer.post('/api/orders').send(order()).expect(201)).body.order.total, 30);
});

test('a sale without an end date applies to every amount of a gift card', async () => {
  await setSale(CARD, { percent: 10 }).then(r => assert.equal(r.status, 200));
  const card = await publicProduct(CARD);
  const plan = card.plans.find(p => p.id === 'steam-50');
  assert.equal(plan.compareAtPrices.TND, 170);
  assert.equal(plan.prices.TND, 153);
  const res = await customer.post('/api/orders').send(order({ items: [{ slug: CARD, planId: 'steam-50', region: 'us', quantity: 2 }] })).expect(201);
  assert.equal(res.body.order.total, 306);
  await setSale(CARD, null).then(r => assert.equal(r.status, 200));
  assert.equal((await publicProduct(CARD)).sale, undefined);
});

test('wrong sale values are refused', async () => {
  for (const sale of [{ percent: 0 }, { percent: 91 }, { percent: 12.5 }, { percent: 10, endsAt: 'demain' }]) {
    const res = await setSale(SLUG, sale);
    assert.equal(res.status, 400);
    assert.equal(res.body.field, 'sale');
  }
});

test('the codes formerly written in the source are in the admin panel, once', async () => {
  const { body } = await admin.get('/api/admin/promo-codes').expect(200);
  assert.deepEqual(body.promoCodes.map(p => [p.code, p.percent]).sort(), [['COINS10', 10], ['GAMER10', 10], ['IONARA10', 10], ['PARRAIN5', 5], ['VIP20', 20]]);
  await admin.delete('/api/admin/promo-codes/COINS10').expect(200);
  // The schema runs again at each start.
  const sql = require('node:fs').readFileSync(require('node:path').join(__dirname, '../db/schema.sql'), 'utf8');
  await db.withTransaction(tx => tx.exec(sql));
  assert.equal((await admin.get('/api/admin/promo-codes')).body.promoCodes.some(p => p.code === 'COINS10'), false);
  await customer.post('/api/orders').send(order({ promoCode: 'COINS10' })).expect(400).expect(code('INVALID_PROMO'));
});

test('only admins manage promo codes, and bad values are refused', async () => {
  await customer.get('/api/admin/promo-codes').expect(403);
  await customer.post('/api/admin/promo-codes').send({ code: 'HACK', percent: 90 }).expect(403);
  const ok = { code: 'NOEL', percent: 10 };
  for (const bad of [{ code: 'A' }, { code: 'AVEC ESPACE' }, { code: 'BUNDLE3' }, { code: 'ION-ALICE-1A2B' }, { percent: 0 }, { percent: 100 }, { maxUses: 0 }, { maxUses: 1.5 }, { endsAt: 'x' }]) {
    await admin.post('/api/admin/promo-codes').send({ ...ok, ...bad }).expect(400).expect(code('INVALID_PROMO_FIELDS'));
  }
  await admin.post('/api/admin/promo-codes').send({ code: 'vip20', percent: 10 }).expect(409).expect(code('PROMO_EXISTS'));
});

test('a promo code gives its percentage until it ends, is paused or is deleted', async () => {
  await admin.post('/api/admin/promo-codes').send({ code: 'noel15', percent: 15, endsAt: inOneHour() }).expect(201);
  const check = c => request(app).post('/api/promo-codes/check').send({ code: c });
  await check(' noel15 ').expect(200).expect(r => assert.deepEqual(r.body, { promo: { code: 'NOEL15', percent: 15 } }));
  const res = await customer.post('/api/orders').send(order({ promoCode: 'NOEL15' })).expect(201);
  assert.equal(res.body.order.discount, 4.5);
  assert.equal(res.body.order.total, 25.5);
  const update = body => admin.put('/api/admin/promo-codes/NOEL15').send({ percent: 15, ...body }).expect(200);
  await update({ endsAt: anHourAgo() });
  await check('NOEL15').expect(400).expect(code('PROMO_EXPIRED'));
  await customer.post('/api/orders').send(order({ promoCode: 'NOEL15' })).expect(400).expect(code('PROMO_EXPIRED'));
  await update({ active: false });
  await check('NOEL15').expect(400).expect(code('INVALID_PROMO'));
  await admin.delete('/api/admin/promo-codes/NOEL15').expect(200);
  await check('NOEL15').expect(400).expect(code('INVALID_PROMO'));
  await check('').expect(400);
  await check('BUNDLE3').expect(200).expect(r => assert.deepEqual(r.body.promo, { code: 'BUNDLE3', percent: 15, minQuantity: 3 }));
});

test('a limited code stops at its number of uses, even with orders at the same moment, and a cancelled order gives its use back', async () => {
  await admin.post('/api/admin/promo-codes').send({ code: 'DEUX', percent: 50, maxUses: 2 }).expect(201);
  const results = await Promise.all([1, 2, 3, 4].map(() => customer.post('/api/orders').send(order({ promoCode: 'DEUX' }))));
  assert.deepEqual(results.map(r => r.status).sort(), [201, 201, 400, 400]);
  assert.ok(results.filter(r => r.status === 400).every(r => r.body.code === 'PROMO_USED_UP'));
  const uses = async () => (await admin.get('/api/admin/promo-codes')).body.promoCodes.find(p => p.code === 'DEUX').uses;
  assert.equal(await uses(), 2);
  await admin.patch('/api/orders/' + results.find(r => r.status === 201).body.order.orderNumber).send({ status: 'cancelled' }).expect(200);
  assert.equal(await uses(), 1);
  // The same request sent twice takes one use and both answers carry the same order.
  const same = order({ promoCode: 'DEUX' });
  const twice = await Promise.all([customer.post('/api/orders').send(same), customer.post('/api/orders').send(same)]);
  assert.equal(twice[0].body.order.orderNumber, twice[1].body.order.orderNumber);
  assert.equal(await uses(), 2);
});
