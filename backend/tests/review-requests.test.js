require('./setup');
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const request = require('supertest');
process.env.JWT_SECRET = 'test-only-secret-with-more-than-32-characters';
process.env.CLIENT_URL = 'https://shop.test';
process.env.ADMIN_EMAILS = 'boss@example.com';
for (const key of ['PAYMENT_PUBLIC_URL', 'REVIEW_REQUEST_DAYS', 'SMTP_HOST', 'SMTP_FROM']) delete process.env[key];
const db = require('../config/db');
const app = require('../app');
const mailer = require('../lib/mailer');
const { sendDue } = require('../lib/reviewRequests');
const { seed, ensureLoaded } = require('../lib/catalog');

const DAY = 24 * 60 * 60 * 1000;
const sent = [];
let smtpDown = false;
mailer.setTestTransport({ sendMail: async message => { if (smtpDown) throw new Error('SMTP down'); sent.push(message); } });
const [first, second] = seed.filter(p => p.inStock && !p.plans?.length && !p.regions?.length && p.prices.TND > 0);
let admin, customer;

before(async () => {
  await db.connectDB('pglite://memory');
  await ensureLoaded();
  admin = request.agent(app);
  customer = request.agent(app);
  await admin.post('/api/auth/register').send({ username: 'Boss', email: 'boss@example.com', password: 'password123' }).expect(201);
  await require('./setup').proveEmail('boss@example.com');
  await customer.post('/api/auth/register').send({ username: 'Client', email: 'client@example.com', password: 'password123' }).expect(201);
});
after(() => db.closeDB());
beforeEach(async () => {
  smtpDown = false;
  await db.query('DELETE FROM orders');
  await db.query('DELETE FROM reviews');
  await admin.put('/api/admin/settings').send({ smtpHost: 'smtp.test', smtpFrom: 'IONARA <shop@shop.test>', reviewRequestDays: '1' }).expect(200);
  sent.length = 0;
});

async function deliveredOrder(products = [first], locale = 'fr') {
  for (const p of products) await admin.post('/api/admin/accounts').send({ productSlug: p.slug, accounts: [{ login: 'u' + randomUUID().slice(0, 8), secret: 'pw' }] }).expect(201);
  const { order } = (await customer.post('/api/orders').send({
    requestId: randomUUID(), currency: 'TND', locale, paymentMethod: 'd17',
    customer: { name: 'Client', email: 'client@example.com', phone: '20123456' },
    items: products.map(p => ({ slug: p.slug, quantity: 1 })),
  }).expect(201)).body;
  await admin.patch('/api/orders/' + order.orderNumber).send({ status: 'delivered', paymentStatus: 'paid' }).expect(200);
  // The delivery e-mail leaves in the background.
  for (let i = 0; i < 50 && !sent.length; i++) await new Promise(r => setTimeout(r, 10));
  sent.length = 0;
  return order;
}

test('one review request leaves a day after the delivery, with a link per product', async () => {
  const order = await deliveredOrder([first, second]);
  assert.equal(await sendDue(), 0);
  assert.equal(await sendDue(Date.now() + DAY + 1000), 1);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'client@example.com');
  for (const p of [first, second]) assert.ok(sent[0].html.includes(`https://shop.test/produit/${p.slug}#reviews`));
  assert.ok(sent[0].text.includes(order.orderNumber));
  assert.equal(await sendDue(Date.now() + 2 * DAY), 0);
});

test('simultaneous runs never write twice, and saving the order again does not restart the request', async () => {
  const order = await deliveredOrder();
  await Promise.all([sendDue(Date.now() + 2 * DAY), sendDue(Date.now() + 2 * DAY)]);
  await admin.patch('/api/orders/' + order.orderNumber).send({ status: 'delivered' }).expect(200);
  await sendDue(Date.now() + 2 * DAY);
  assert.equal(sent.length, 1);
});

test('products already reviewed are left out, and nothing is sent when all are', async () => {
  await customer.post(`/api/products/${first.slug}/reviews`).send({ rating: 5, comment: 'Parfait' }).expect(201);
  await deliveredOrder([first]);
  assert.equal(await sendDue(Date.now() + 2 * DAY), 0);
  await deliveredOrder([first, second], 'ar');
  assert.equal(await sendDue(Date.now() + 2 * DAY), 1);
  assert.ok(!sent[0].html.includes(`/produit/${first.slug}#`) && sent[0].html.includes(`/produit/${second.slug}#`));
  assert.ok(sent[0].html.includes('dir="rtl"'));
});

test('the admin chooses the delay or turns the request off', async () => {
  await deliveredOrder();
  await admin.put('/api/admin/settings').send({ reviewRequestDays: '5' }).expect(400);
  await admin.put('/api/admin/settings').send({ reviewRequestDays: '0' }).expect(200);
  assert.equal(await sendDue(Date.now() + 8 * DAY), 0);
  const { settings } = (await admin.put('/api/admin/settings').send({ reviewRequestDays: '7' }).expect(200)).body;
  assert.equal(settings.effectiveReviewRequestDays, '7');
  assert.equal(await sendDue(Date.now() + 6 * DAY), 0);
  assert.equal(await sendDue(Date.now() + 8 * DAY), 1);
});

test('cancelled orders, old deliveries and a shop without e-mail send nothing', async () => {
  const order = await deliveredOrder();
  assert.equal(await sendDue(Date.now() + 40 * DAY), 0);
  await admin.put('/api/admin/settings').send({ smtpHost: '' }).expect(200);
  assert.equal(await sendDue(Date.now() + 2 * DAY), 0);
  await admin.put('/api/admin/settings').send({ smtpHost: 'smtp.test' }).expect(200);
  await db.query("UPDATE orders SET status = 'cancelled' WHERE order_number = $1", [order.orderNumber]);
  assert.equal(await sendDue(Date.now() + 2 * DAY), 0);
  // Delivered before this feature existed: no pending request.
  await db.query("UPDATE orders SET status = 'delivered', review_request = '' WHERE order_number = $1", [order.orderNumber]);
  assert.equal(await sendDue(Date.now() + 2 * DAY), 0);
  assert.equal(sent.length, 0);
});

test('a failed send is retried, three times at most', async () => {
  await deliveredOrder();
  smtpDown = true;
  await sendDue(Date.now() + 2 * DAY);
  smtpDown = false;
  assert.equal(await sendDue(Date.now() + 2 * DAY), 1);
  await deliveredOrder();
  smtpDown = true;
  for (let i = 0; i < 3; i++) await sendDue(Date.now() + 2 * DAY);
  smtpDown = false;
  assert.equal(await sendDue(Date.now() + 2 * DAY), 0);
});
