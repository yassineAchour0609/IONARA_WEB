require('./setup');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const request = require('supertest');
process.env.JWT_SECRET = 'test-only-secret-with-more-than-32-characters';
process.env.CLIENT_URL = 'http://localhost:3000';
process.env.ADMIN_EMAILS = 'boss@example.com';
process.env.CARD_PAYMENTS_ENABLED = 'true';
delete process.env.GOOGLE_CLIENT_ID;
const db = require('../config/db');
const app = require('../app');
const { seed } = require('../lib/catalog');

let admin, customer;
const newProduct = {
  slug: 'elden-ring-nightreign',
  title: 'Elden Ring Nightreign',
  image: '/assets/games/elden-ring.png',
  platform: 'Steam',
  category: 'nouveautes',
  featured: true,
  inStock: true,
  prices: { TND: 55, EUR: 18, USD: 20 },
  keyGames: [],
  accountField: 'steamOffline',
  description: 'Compte Steam offline.',
};

before(async () => {
  await db.connectDB('pglite://memory');
  admin = request.agent(app);
  customer = request.agent(app);
  await admin.post('/api/auth/register').send({ username: 'Boss', email: 'boss@example.com', password: 'password123' }).expect(201);
  await require('./setup').proveEmail('boss@example.com');
  await customer.post('/api/auth/register').send({ username: 'Client', email: 'client@example.com', password: 'password123' }).expect(201);
});
after(() => db.closeDB());

test('the catalog is seeded into the database and ADMIN_EMAILS grants the admin role', async () => {
  const res = await request(app).get('/api/products').expect(200);
  assert.equal(res.body.data.length, seed.length);
  assert.equal((await admin.get('/api/auth/me').expect(200)).body.user.role, 'admin');
  assert.equal((await customer.get('/api/auth/me').expect(200)).body.user.role, 'customer');
});

test('customers and visitors cannot use the admin API', async () => {
  await request(app).get('/api/admin/products').expect(401);
  await customer.get('/api/admin/products').expect(403);
  await customer.post('/api/admin/products').send(newProduct).expect(403);
  await customer.get('/api/admin/users').expect(403);
});

test('admins create, edit, hide and delete products and the shop follows immediately', async () => {
  await admin.post('/api/admin/products').send({ ...newProduct, slug: 'Bad Slug!' }).expect(400);
  await admin.post('/api/admin/products').send({ ...newProduct, category: 'unknown' }).expect(400);
  const created = await admin.post('/api/admin/products').send(newProduct).expect(201);
  assert.equal(created.body.product.slug, newProduct.slug);
  await admin.post('/api/admin/products').send(newProduct).expect(409);
  const live = await request(app).get('/api/products/' + newProduct.slug).expect(200);
  assert.equal(live.body.data.prices.TND, 55);
  assert.equal(live.body.data.description, 'Compte Steam offline.');

  await admin.put('/api/admin/products/' + newProduct.slug).send({ ...newProduct, prices: { TND: 49.5, EUR: 16, USD: 18 } }).expect(200);
  assert.equal((await request(app).get('/api/products/' + newProduct.slug).expect(200)).body.data.prices.TND, 49.5);

  await admin.put('/api/admin/products/' + newProduct.slug).send({ ...newProduct, active: false }).expect(200);
  await request(app).get('/api/products/' + newProduct.slug).expect(404);
  const all = await admin.get('/api/admin/products').expect(200);
  assert.ok(all.body.products.some(p => p.slug === newProduct.slug && p.active === false));
  await admin.put('/api/admin/products/' + newProduct.slug).send(newProduct).expect(200);

  await admin.post('/api/admin/products').send({ ...newProduct, slug: 'to-delete' }).expect(201);
  await admin.delete('/api/admin/products/to-delete').expect(200);
  await request(app).get('/api/products/to-delete').expect(404);
});

test('accounts in stock are delivered to the customer when the order is delivered', async () => {
  await admin.post('/api/admin/accounts').send({ productSlug: newProduct.slug, accounts: [{ login: 'user1', secret: 'pass1', email: 'user1@mail.test', emailPassword: 'mailpass1' }, { login: 'user2', secret: 'pass2', notes: 'Steam Guard off' }] }).expect(201);
  await admin.post('/api/admin/accounts').send({ productSlug: 'missing-product', accounts: [{ login: 'x' }] }).expect(404);
  let stock = (await admin.get('/api/admin/accounts?product=' + newProduct.slug).expect(200)).body.stock[newProduct.slug];
  assert.deepEqual(stock, { available: 2, delivered: 0 });

  const order = (await customer.post('/api/orders').send({
    customer: { name: 'Client', phone: '+21622123456' }, currency: 'TND', requestId: randomUUID(),
    items: [{ slug: newProduct.slug, quantity: 1 }],
  }).expect(201)).body.order;
  assert.equal(order.total, 55);
  assert.deepEqual(order.deliveredAccounts, []);

  const delivered = await admin.patch('/api/orders/' + order.orderNumber).send({ status: 'delivered', paymentStatus: 'paid' }).expect(200);
  assert.equal(delivered.body.missingAccounts, 0);
  assert.equal(delivered.body.order.deliveredAccounts.length, 1);
  // Delivering twice does not hand over a second account.
  await admin.patch('/api/orders/' + order.orderNumber).send({ status: 'delivered' }).expect(200);
  stock = (await admin.get('/api/admin/accounts').expect(200)).body.stock[newProduct.slug];
  assert.deepEqual(stock, { available: 1, delivered: 1 });

  const mine = (await customer.get('/api/orders/' + order.orderNumber).expect(200)).body.order;
  assert.equal(mine.deliveredAccounts[0].login, 'user1');
  assert.equal(mine.deliveredAccounts[0].secret, 'pass1');
  assert.equal(mine.deliveredAccounts[0].email, 'user1@mail.test');
  assert.equal(mine.deliveredAccounts[0].emailPassword, 'mailpass1');

  const list = (await admin.get('/api/admin/accounts?status=delivered').expect(200)).body.accounts;
  assert.equal(list[0].orderNumber, order.orderNumber);
  await admin.delete('/api/admin/accounts/' + list[0].id).expect(404);
  const available = (await admin.get('/api/admin/accounts?status=available').expect(200)).body.accounts[0];
  await admin.put('/api/admin/accounts/' + available.id).send({ login: 'user2b', secret: 'pass2b', email: 'b@mail.test', emailPassword: 'mb', notes: '' }).expect(200);
  assert.equal((await admin.get('/api/admin/accounts?status=available').expect(200)).body.accounts[0].email, 'b@mail.test');
  await admin.delete('/api/admin/accounts/' + available.id).expect(200);
});

test('admins list customers and change roles, but cannot demote themselves', async () => {
  const users = (await admin.get('/api/admin/users').expect(200)).body.users;
  const client = users.find(u => u.email === 'client@example.com');
  const me = users.find(u => u.email === 'boss@example.com');
  assert.equal(client.orderCount, 1);
  await admin.patch('/api/admin/users/' + me.id).send({ role: 'customer' }).expect(400);
  await admin.patch('/api/admin/users/' + client.id).send({ role: 'admin' }).expect(200);
  await customer.get('/api/admin/products').expect(200);
  await admin.patch('/api/admin/users/' + client.id).send({ role: 'customer' }).expect(200);
  // A removed admin's sessions are ended at once; signing in again gives a customer session.
  await customer.get('/api/admin/products').expect(401);
  await customer.post('/api/auth/login').send({ email: 'client@example.com', password: 'password123' }).expect(200);
  await customer.get('/api/admin/products').expect(403);
});

test('confirming the payment hands over the accounts at once and delivers the order when the stock covers it', async () => {
  await admin.post('/api/admin/accounts').send({ productSlug: newProduct.slug, accounts: [{ login: 'auto1', secret: 'pw1' }, { login: 'auto2', secret: 'pw2', notes: 'Mode hors ligne' }] }).expect(201);
  const order = (await customer.post('/api/orders').send({
    customer: { name: 'Client', phone: '+21622123456' }, currency: 'TND', requestId: randomUUID(),
    items: [{ slug: newProduct.slug, quantity: 2 }],
  }).expect(201)).body.order;
  const paid = (await admin.patch('/api/orders/' + order.orderNumber).send({ paymentStatus: 'paid' }).expect(200)).body;
  assert.equal(paid.order.status, 'delivered');
  assert.equal(paid.missingAccounts, 0);
  assert.deepEqual(paid.order.deliveredAccounts.map(a => a.login).sort(), ['auto1', 'auto2']);
  const mine = (await customer.get('/api/orders').expect(200)).body.orders.find(o => o.orderNumber === order.orderNumber);
  assert.equal(mine.deliveredAccounts.length, 2);
  // The phone-based tracking says the accounts are ready but never shows them.
  const tracked = (await request(app).get('/api/orders/track?orderNumber=' + order.orderNumber + '&phone=22123456').expect(200)).body.order;
  assert.deepEqual(tracked.deliveredAccounts, []);
  assert.equal(tracked.hiddenAccounts, 2);
});

test('paid orders wait in processing when the stock runs out or the product is delivered by hand', async () => {
  const short = (await customer.post('/api/orders').send({
    customer: { name: 'Client', phone: '+21622123456' }, currency: 'TND', requestId: randomUUID(),
    items: [{ slug: newProduct.slug, quantity: 1 }],
  }).expect(201)).body.order;
  const res = (await admin.patch('/api/orders/' + short.orderNumber).send({ paymentStatus: 'paid' }).expect(200)).body;
  assert.equal(res.order.status, 'pending_confirmation');
  assert.equal(res.missingAccounts, 1);
  // A restock followed by the admin delivering hands over the account.
  await admin.post('/api/admin/accounts').send({ productSlug: newProduct.slug, accounts: [{ login: 'late1', secret: 'pw' }] }).expect(201);
  const done = (await admin.patch('/api/orders/' + short.orderNumber).send({ status: 'delivered' }).expect(200)).body;
  assert.equal(done.order.deliveredAccounts[0].login, 'late1');

  const manual = (await customer.post('/api/orders').send({
    customer: { name: 'Client', phone: '+21622123456' }, currency: 'TND', requestId: randomUUID(),
    items: [{ slug: 'valorant-points', planId: 'vp-1000', quantity: 1 }],
  }).expect(201)).body.order;
  const manualPaid = (await admin.patch('/api/orders/' + manual.orderNumber).send({ paymentStatus: 'paid' }).expect(200)).body.order;
  assert.notEqual(manualPaid.status, 'delivered');
  assert.deepEqual(manualPaid.deliveredAccounts, []);
});

test('an order is delivered only once paid, and only when the stock covers it', async () => {
  const slug = 'workflow-game';
  await admin.post('/api/admin/products').send({ ...newProduct, slug, title: 'Workflow game' }).expect(201);
  const place = async items => (await customer.post('/api/orders').send({
    customer: { name: 'Client', phone: '+21622123456' }, currency: 'TND', requestId: randomUUID(), items,
  }).expect(201)).body.order;
  const patch = (order, body) => admin.patch('/api/orders/' + order.orderNumber).send(body);
  const pending = async order => (await admin.get('/api/orders?scope=all').expect(200)).body.orders.find(o => o.orderNumber === order.orderNumber).pendingDelivery;
  const available = async () => (await admin.get('/api/admin/accounts').expect(200)).body.stock[slug]?.available || 0;

  const order = await place([{ slug, quantity: 2 }]);
  assert.equal((await patch(order, { status: 'delivered' }).expect(409)).body.code, 'ORDER_NOT_PAID');
  // Paid, but no account was ever stocked.
  assert.equal((await patch(order, { paymentStatus: 'paid', status: 'processing' }).expect(200)).body.order.status, 'processing');
  assert.equal((await patch(order, { status: 'delivered' }).expect(409)).body.code, 'NO_ACCOUNT_IN_STOCK');
  // One account for two units: still refused, and the account stays in stock.
  await admin.post('/api/admin/accounts').send({ productSlug: slug, accounts: [{ login: 'w1' }] }).expect(201);
  await patch(order, { status: 'delivered' }).expect(409);
  assert.equal(await available(), 1);
  assert.deepEqual(await pending(order), [{ slug, title: 'Workflow game', needed: 2, available: 1, manual: false }]);
  await admin.post('/api/admin/accounts').send({ productSlug: slug, accounts: [{ login: 'w2' }, { login: 'w3' }] }).expect(201);
  // Two clicks at once hand over the accounts only once.
  await Promise.all([patch(order, { status: 'delivered' }), patch(order, { status: 'delivered' })]);
  const done = (await admin.get('/api/orders?scope=all').expect(200)).body.orders.find(o => o.orderNumber === order.orderNumber);
  assert.equal(done.status, 'delivered');
  assert.equal(done.deliveredAccounts.length, 2);
  assert.deepEqual(done.pendingDelivery, []);
  assert.equal(await available(), 1);
  assert.equal((await patch(order, { paymentStatus: 'unpaid' }).expect(409)).body.code, 'ORDER_NOT_PAID');

  // Marking an order paid leaves its account in stock until the admin delivers it.
  const next = await place([{ slug, quantity: 1 }]);
  assert.deepEqual((await patch(next, { paymentStatus: 'paid', status: 'processing' }).expect(200)).body.order.deliveredAccounts, []);
  assert.equal(await available(), 1);

  // Top-ups are served on the player's account: no stock needed, but the payment still is.
  const topUp = await place([{ slug: 'valorant-points', planId: 'vp-1000', quantity: 1 }]);
  assert.equal((await pending(topUp))[0].manual, true);
  await patch(topUp, { status: 'delivered' }).expect(409);
  await patch(topUp, { paymentStatus: 'paid', status: 'processing' }).expect(200);
  assert.equal((await patch(topUp, { status: 'delivered' }).expect(200)).body.order.status, 'delivered');
});

test('a free product is ordered without payment and its accounts are delivered at once', async () => {
  await admin.post('/api/admin/products').send({ ...newProduct, slug: 'free-test-game', title: 'Free test game', prices: { TND: 0, EUR: 0, USD: 0 } }).expect(201);
  await admin.post('/api/admin/accounts').send({ productSlug: 'free-test-game', accounts: [{ login: 'free1', secret: 'pw' }] }).expect(201);
  const order = (await customer.post('/api/orders').send({
    customer: { name: 'Client', phone: '+21622123456' }, currency: 'TND', requestId: randomUUID(), paymentMethod: 'd17',
    items: [{ slug: 'free-test-game', quantity: 1 }],
  }).expect(201)).body.order;
  assert.equal(order.total, 0);
  assert.equal(order.paymentStatus, 'paid');
  assert.equal(order.status, 'delivered');
  assert.equal(order.deliveredAccounts[0].login, 'free1');
});

test('the Google client ID can be set from the admin panel', async () => {
  assert.equal((await request(app).get('/api/config').expect(200)).body.googleClientId, '');
  await admin.put('/api/admin/settings').send({ googleClientId: 'not-a-client-id' }).expect(400);
  const id = '1234567890-abcdefghijklmnop.apps.googleusercontent.com';
  await admin.put('/api/admin/settings').send({ googleClientId: id }).expect(200);
  assert.equal((await request(app).get('/api/config').expect(200)).body.googleClientId, id);
  await admin.put('/api/admin/settings').send({ googleClientId: '' }).expect(200);
  assert.equal((await request(app).get('/api/config').expect(200)).body.googleClientId, '');
});

test('TRC20 wallet and Konnect card keys can be set from the admin panel; keys are never sent back', async () => {
  await admin.put('/api/admin/settings').send({ trc20Address: '0x1234' }).expect(400);
  await customer.put('/api/admin/settings').send({ trc20Address: 'TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf' }).expect(403);
  await admin.put('/api/admin/settings').send({ trc20Address: 'TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf' }).expect(200);
  let config = (await request(app).get('/api/payments/config').expect(200)).body;
  assert.equal(config.trc20.address, 'TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf');
  const saved = (await admin.put('/api/admin/settings').send({ konnectApiKey: 'secret-api-key-123', konnectWalletId: '5f7a209aeb3f76490ac4a3d1', konnectEnv: 'sandbox' }).expect(200)).body.settings;
  assert.equal(saved.konnectApiKeySet, true);
  assert.equal(JSON.stringify(saved).includes('secret-api-key-123'), false);
  assert.equal(saved.trc20Address, 'TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf'); // untouched by a partial update
  config = (await request(app).get('/api/payments/config').expect(200)).body;
  assert.equal(config.enabled, true);
  assert.equal(config.provider, 'konnect');
  await admin.put('/api/admin/settings').send({ konnectApiKey: '', konnectWalletId: '', trc20Address: '' }).expect(200);
  config = (await request(app).get('/api/payments/config').expect(200)).body;
  assert.equal(config.enabled, false);
  assert.equal(config.trc20.enabled, false);
});

test('uploaded product images are stored and served', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await admin.post('/api/admin/images').send({ dataUrl: 'data:text/html;base64,PGgxPg==' }).expect(400);
  const { url } = (await admin.post('/api/admin/images').send({ dataUrl: 'data:image/png;base64,' + png.toString('base64') }).expect(201)).body;
  const res = await request(app).get(url).expect(200);
  assert.equal(res.headers['content-type'], 'image/png');
  assert.ok(Buffer.compare(res.body, png) === 0);
});

test('only admins can delete an order, and it disappears from every list', async () => {
  const order = (await customer.post('/api/orders').send({
    customer: { name: 'Client', phone: '+21622123456' }, currency: 'TND', requestId: randomUUID(),
    items: [{ slug: newProduct.slug, quantity: 1 }],
  }).expect(201)).body.order;
  await customer.delete('/api/orders/' + order.orderNumber).expect(403);
  await request(app).delete('/api/orders/' + order.orderNumber).expect(401);
  await admin.delete('/api/orders/' + order.orderNumber).expect(200);
  await admin.delete('/api/orders/' + order.orderNumber).expect(404);
  await admin.get('/api/orders/' + order.orderNumber).expect(404);
  const all = (await admin.get('/api/orders?scope=all').expect(200)).body.orders;
  assert.ok(!all.some(o => o.orderNumber === order.orderNumber));
  const mine = (await customer.get('/api/orders').expect(200)).body.orders;
  assert.ok(!mine.some(o => o.orderNumber === order.orderNumber));
});
