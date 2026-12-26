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

test('each delivered account shows its own warranty, fixed at delivery', async () => {
  const sell = async (slug, product = {}) => {
    await admin.post('/api/admin/products').send({ ...newProduct, slug, ...product }).expect(201);
    await admin.post('/api/admin/accounts').send({ productSlug: slug, accounts: [{ login: slug }] }).expect(201);
    const body = { requestId: randomUUID(), customer: { name: 'Client', phone: '+216 20 123 456' }, items: [{ slug, quantity: 1 }], currency: 'TND', paymentMethod: 'd17' };
    const { orderNumber } = (await customer.post('/api/orders').send(body).expect(201)).body.order;
    await admin.patch('/api/orders/' + orderNumber).send({ paymentStatus: 'paid', status: 'delivered' }).expect(200);
    return orderNumber;
  };
  const accountOf = async orderNumber => (await customer.get('/api/orders/' + orderNumber).expect(200)).body.order.deliveredAccounts[0];
  const daysUntil = date => Math.round((new Date(date) - Date.now()) / 864e5);

  const standard = await sell('warranty-default');
  const own = await sell('warranty-own', { warrantyDays: 7 });
  const none = await sell('warranty-none', { warrantyDays: 0 });
  const card = await sell('warranty-card', { category: 'giftcards' });
  assert.equal((await accountOf(standard)).warranty.days, 30);
  assert.equal(daysUntil((await accountOf(standard)).warranty.endsAt), 30);
  assert.equal(daysUntil((await accountOf(own)).warranty.endsAt), 7);
  assert.equal((await accountOf(none)).warranty, null);
  assert.equal((await accountOf(card)).warranty, null);
  await admin.post('/api/admin/products').send({ ...newProduct, slug: 'warranty-bad', warrantyDays: 1.5 }).expect(400);

  // A new length is for the next deliveries only.
  await admin.put('/api/admin/settings').send({ warrantyDays: '-3' }).expect(400);
  const saved = await admin.put('/api/admin/settings').send({ warrantyDays: '90' }).expect(200);
  assert.equal(saved.body.settings.effectiveWarrantyDays, 90);
  assert.equal((await accountOf(standard)).warranty.days, 30);
  assert.equal((await accountOf(await sell('warranty-later'))).warranty.days, 90);

  // Accounts delivered before warranties existed follow the current length, counted from their delivery.
  await db.query("UPDATE product_accounts SET warranty_days = NULL, delivered_at = NOW() - INTERVAL '100 days' WHERE product_slug = 'warranty-default'");
  assert.equal(daysUntil((await accountOf(standard)).warranty.endsAt), -10);
  const listed = (await admin.get('/api/admin/accounts?product=warranty-default').expect(200)).body.accounts;
  assert.equal(listed[0].warranty.days, 90);
});
