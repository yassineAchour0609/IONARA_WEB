require('./setup');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const request = require('supertest');
process.env.JWT_SECRET ||= 'test-secret-that-is-long-enough-1234567890';
const db = require('../config/db');
const app = require('../app');
const User = require('../models/User');

const prices = TND => ({ TND, EUR: null, USD: null });
const freeFire = {
  slug: 'free-fire-diamants', title: 'Free Fire', image: '/assets/covers/carte-roblox.webp', platform: 'Garena', category: 'currencies',
  prices: prices(null), codeDelivery: true,
  plans: [{ id: '100', label: '100 diamants', prices: prices(5) }, { id: '520', label: '520 diamants', prices: prices(20) }],
};
let admin, customer;

before(async () => {
  await db.connectDB('pglite://memory');
  admin = request.agent(app); customer = request.agent(app);
  for (const [agent, email] of [[admin, 'boss@example.com'], [customer, 'client@example.com']]) {
    await agent.post('/api/auth/register').send({ username: 'Test user', email, password: 'password123' }).expect(201);
  }
  const { rows } = await db.query("SELECT id FROM users WHERE email = 'boss@example.com'");
  await User.setRoleById(rows[0].id, 'admin');
  await admin.post('/api/auth/login').send({ email: 'boss@example.com', password: 'password123' }).expect(200);
  await admin.post('/api/admin/products').send(freeFire).expect(201);
});
after(async () => { await db.closeDB(); });

const place = async items => (await customer.post('/api/orders').send({
  customer: { name: 'Client', phone: '+21622123456' }, currency: 'TND', requestId: randomUUID(), items: items.map(i => ({ slug: freeFire.slug, quantity: 1, ...i })),
}).expect(201)).body.order;
const patch = (order, body) => admin.patch('/api/orders/' + order.orderNumber).send(body);
const pay = order => patch(order, { paymentStatus: 'paid', status: 'processing' }).expect(200);
const addCodes = (codes, variant, slug = freeFire.slug) => admin.post('/api/admin/accounts').send({ productSlug: slug, ...variant, accounts: codes.map(login => ({ login })) });
const pendingOf = async order => (await admin.get('/api/orders?scope=all').expect(200)).body.orders.find(o => o.orderNumber === order.orderNumber).pendingDelivery;

test('codes of a product sold in several amounts must say their amount', async () => {
  assert.equal((await addCodes(['X']).expect(400)).body.code, 'ACCOUNT_VARIANT_REQUIRED');
  await addCodes(['X'], { planId: 'unknown' }).expect(400);
});

test('an order stays locked until a code of its own amount is in stock, then the customer receives that code', async () => {
  const order = await place([{ planId: '520' }]);
  await pay(order);
  // Nothing stocked yet: a product delivered with codes is not served by hand, even in the top-up category.
  assert.equal((await patch(order, { status: 'delivered' }).expect(409)).body.code, 'NO_ACCOUNT_IN_STOCK');
  await addCodes(['FF-100-A'], { planId: '100' }).expect(201);
  await patch(order, { status: 'delivered' }).expect(409);
  assert.deepEqual(await pendingOf(order), [{ slug: freeFire.slug, planId: '520', title: 'Free Fire (520 diamants)', needed: 1, available: 0, manual: false }]);
  const { stock } = (await addCodes(['FF-520-A'], { planId: '520' }).expect(201)).body;
  assert.deepEqual(stock[freeFire.slug].variants, { '100:': 1, '520:': 1 });
  await patch(order, { status: 'delivered' }).expect(200);
  const mine = (await customer.get('/api/orders/' + order.orderNumber).expect(200)).body.order;
  assert.equal(mine.status, 'delivered');
  assert.deepEqual(mine.deliveredAccounts.map(a => [a.login, a.planId]), [['FF-520-A', '520']]);
});

test('an order with two amounts receives one code of each, all or nothing', async () => {
  const order = await place([{ planId: '100' }, { planId: '520', quantity: 2 }]);
  await pay(order);
  await addCodes(['FF-520-B'], { planId: '520' }).expect(201);
  await patch(order, { status: 'delivered' }).expect(409);
  assert.equal((await admin.get('/api/admin/accounts').expect(200)).body.stock[freeFire.slug].available, 2);
  await addCodes(['FF-520-C'], { planId: '520' }).expect(201);
  const done = (await patch(order, { status: 'delivered' }).expect(200)).body.order;
  assert.deepEqual(done.deliveredAccounts.map(a => a.login).sort(), ['FF-100-A', 'FF-520-B', 'FF-520-C']);
  assert.deepEqual(await pendingOf(order), []);
});

test('a code added before amounts were recorded waits until the admin says its amount', async () => {
  const id = randomUUID();
  await db.query("INSERT INTO product_accounts (id, product_slug, login) VALUES ($1, $2, 'FF-OLD')", [id, freeFire.slug]);
  const order = await place([{ planId: '100' }]);
  await pay(order);
  await patch(order, { status: 'delivered' }).expect(409);
  await customer.patch('/api/admin/accounts/' + id).send({ planId: '100' }).expect(403);
  await admin.patch('/api/admin/accounts/' + id).send({ planId: 'nope' }).expect(400);
  await admin.patch('/api/admin/accounts/' + id).send({ planId: '100' }).expect(200);
  const done = (await patch(order, { status: 'delivered' }).expect(200)).body.order;
  assert.equal(done.deliveredAccounts[0].login, 'FF-OLD');
  // A delivered code cannot be moved to another amount.
  await admin.patch('/api/admin/accounts/' + id).send({ planId: '520' }).expect(404);
});

test('a card sold in several regions delivers a code of the region bought; a region never stocked stays by hand', async () => {
  const slug = 'carte-regions';
  await admin.post('/api/admin/products').send({
    ...freeFire, slug, title: 'Carte', category: 'giftcards', codeDelivery: false, regions: [{ id: 'fr', label: 'France' }, { id: 'us', label: 'États-Unis' }],
    plans: [{ id: '10', label: '10', prices: prices(40) }, { id: 'us-10', label: '10 $', prices: prices(40), region: 'us' }],
  }).expect(201);
  await addCodes(['NOPE'], { planId: '10' }, slug).expect(400);
  await addCodes(['CODE-FR'], { planId: '10', region: 'fr' }, slug).expect(201);
  const fr = await place([{ slug, planId: '10', region: 'fr' }]);
  const us = await place([{ slug, planId: 'us-10', region: 'us' }]);
  assert.equal((await pendingOf(us))[0].manual, true);
  await pay(us);
  assert.deepEqual((await patch(us, { status: 'delivered' }).expect(200)).body.order.deliveredAccounts, []);
  await pay(fr);
  assert.equal((await patch(fr, { status: 'delivered' }).expect(200)).body.order.deliveredAccounts[0].login, 'CODE-FR');
});
