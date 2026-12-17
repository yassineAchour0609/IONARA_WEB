require('./setup');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const request = require('supertest');
process.env.JWT_SECRET = 'test-only-secret-with-more-than-32-characters';
process.env.CLIENT_URL = 'http://localhost:3000';
process.env.ADMIN_EMAILS = 'boss@example.com,owner@example.com';
const db = require('../config/db');
const app = require('../app');
const vault = require('../lib/vault');
const Account = require('../models/Account');
const settings = require('../lib/settings');
const { proveEmail } = require('./setup');

const product = { slug: 'secure-pack', title: 'Secure Pack', image: '/assets/games/x.png', platform: 'Steam', category: 'nouveautes', inStock: true, prices: { TND: 10, EUR: 3, USD: 4 }, keyGames: [], accountField: 'steamOffline', description: 'Pack.' };
let admin, customer;

before(async () => {
  await db.connectDB('pglite://memory');
  admin = request.agent(app);
  customer = request.agent(app);
  await admin.post('/api/auth/register').send({ username: 'Boss', email: 'boss@example.com', password: 'password123' }).expect(201);
  await proveEmail('boss@example.com');
  await customer.post('/api/auth/register').send({ username: 'Client', email: 'client@example.com', password: 'password123' }).expect(201);
  await admin.post('/api/admin/products').send(product).expect(201);
});
after(() => db.closeDB());

test('vault: AES-256-GCM round trip, random IV, tamper and field-swap detection', () => {
  const a = vault.encrypt('hunter2', 'account.secret');
  const b = vault.encrypt('hunter2', 'account.secret');
  assert.match(a, /^enc:v1:/);
  assert.notEqual(a, b);
  assert.equal(vault.decrypt(a, 'account.secret'), 'hunter2');
  assert.throws(() => vault.decrypt(a, 'account.emailPassword'));
  const raw = Buffer.from(a.slice(7), 'base64');
  raw[raw.length - 1] ^= 1;
  assert.throws(() => vault.decrypt('enc:v1:' + raw.toString('base64'), 'account.secret'));
  assert.equal(vault.decrypt('legacy-plain', 'account.secret'), 'legacy-plain');
  assert.equal(vault.encrypt('', 'account.secret'), '');
});

test('vault: a missing key is created once and saved in the .env file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ionara-env-'));
  const envFile = path.join(dir, '.env');
  fs.writeFileSync(envFile, 'PORT=5000\nDATA_ENCRYPTION_KEY=\n');
  const saved = process.env.DATA_ENCRYPTION_KEY;
  try {
    process.env.DATA_ENCRYPTION_KEY = '';
    assert.equal(vault.ensureKey({ envFile }), true);
    assert.match(fs.readFileSync(envFile, 'utf8'), /^PORT=5000\nDATA_ENCRYPTION_KEY=[0-9a-f]{64}\n$/);
    assert.equal(vault.ensureKey({ envFile }), false);
    process.env.DATA_ENCRYPTION_KEY = 'too-short';
    assert.throws(() => vault.ensureKey({ envFile }));
  } finally { process.env.DATA_ENCRYPTION_KEY = saved; }
});

test('stock credentials are encrypted in the database, masked in the admin list and revealed one at a time with an audit entry', async () => {
  await admin.post('/api/admin/accounts').send({ productSlug: product.slug, accounts: [{ login: 'steam-user', secret: 'S3cret!', email: 'linked@mail.com', emailPassword: 'MailPass!', notes: 'note' }] }).expect(201);
  const { rows } = await db.query('SELECT * FROM product_accounts');
  const stored = JSON.stringify(rows);
  for (const plain of ['steam-user', 'S3cret!', 'linked@mail.com', 'MailPass!']) assert.ok(!stored.includes(plain), plain + ' stored in clear');
  assert.match(rows[0].secret, /^enc:v1:/);

  const listed = (await admin.get('/api/admin/accounts').expect(200)).body.accounts[0];
  assert.equal(listed.login, 'steam-user');
  assert.equal(listed.secret, '');
  assert.equal(listed.emailPassword, '');
  assert.equal(listed.hasSecret, true);
  assert.equal(listed.hasEmailPassword, true);

  await customer.post(`/api/admin/accounts/${listed.id}/reveal`).expect(403);
  const revealed = (await admin.post(`/api/admin/accounts/${listed.id}/reveal`).expect(200)).body;
  assert.deepEqual(revealed, { secret: 'S3cret!', emailPassword: 'MailPass!' });
  const log = (await admin.get('/api/admin/audit').expect(200)).body.entries;
  assert.ok(log.some(e => e.action === 'accounts.reveal' && e.target === listed.id && e.userEmail === 'boss@example.com'));
  assert.ok(log.some(e => e.action === 'accounts.add'));
  assert.ok(!JSON.stringify(log).includes('S3cret!'));
  await customer.get('/api/admin/audit').expect(403);
});

test('the buyer receives the decrypted credentials of a delivered order', async () => {
  const order = (await customer.post('/api/orders').send({ customer: { name: 'Client', phone: '+21622123456' }, currency: 'TND', requestId: randomUUID(), items: [{ slug: product.slug, quantity: 1 }] }).expect(201)).body.order;
  await admin.patch('/api/orders/' + order.orderNumber).send({ paymentStatus: 'paid' }).expect(200);
  const mine = (await customer.get('/api/orders/' + order.orderNumber).expect(200)).body.order;
  assert.deepEqual(mine.deliveredAccounts.map(a => [a.login, a.secret, a.email, a.emailPassword]), [['steam-user', 'S3cret!', 'linked@mail.com', 'MailPass!']]);
});

test('credentials and secret settings saved in clear before this version are encrypted at startup', async () => {
  await db.query("INSERT INTO product_accounts (id, product_slug, login, secret, email, email_password, notes) VALUES ($1, $2, 'old-login', 'old-pass', '', 'old-mail-pass', '')", [randomUUID(), product.slug]);
  await db.query("INSERT INTO settings (key, value) VALUES ('smtp_pass', 'plain-smtp') ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value");
  assert.equal(await Account.encryptLegacy(), 1);
  assert.equal(await settings.encryptLegacy(), 1);
  assert.equal(await Account.encryptLegacy(), 0);
  const { rows } = await db.query("SELECT secret, email_password FROM product_accounts WHERE secret <> '' AND email_password LIKE 'enc:v1:%'");
  assert.equal(rows.length, 2);
  assert.equal(await settings.get('smtpPass'), 'plain-smtp');
  const raw = (await db.query("SELECT value FROM settings WHERE key = 'smtp_pass'")).rows[0].value;
  assert.match(raw, /^enc:v1:/);
});

test('ADMIN_EMAILS does not promote an address nobody has proved, so the admin e-mail cannot be taken by signing up first', async () => {
  const intruder = request.agent(app);
  await intruder.post('/api/auth/register').send({ username: 'Intruder', email: 'owner@example.com', password: 'password123' }).expect(201);
  assert.equal((await intruder.get('/api/auth/me').expect(200)).body.user.role, 'customer');
  await intruder.get('/api/admin/products').expect(403);
});

test('sign out everywhere ends every session of the account', async () => {
  const phone = request.agent(app);
  const laptop = request.agent(app);
  await phone.post('/api/auth/register').send({ username: 'Multi', email: 'multi@example.com', password: 'password123' }).expect(201);
  await laptop.post('/api/auth/login').send({ email: 'multi@example.com', password: 'password123' }).expect(200);
  await phone.post('/api/auth/logout-all').expect(200);
  await laptop.get('/api/auth/me').expect(401);
  await phone.get('/api/auth/me').expect(401);
});

test('a forged session token is refused', async () => {
  const jwt = require('jsonwebtoken');
  const user = (await db.query("SELECT id FROM users WHERE email = 'client@example.com'")).rows[0];
  const forged = jwt.sign({ id: user.id }, 'another-secret-that-is-long-enough-123456', { algorithm: 'HS256' });
  await request(app).get('/api/auth/me').set('Cookie', 'ionara_session=' + forged).expect(401);
  const none = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url') + '.' + Buffer.from(JSON.stringify({ id: user.id })).toString('base64url') + '.';
  await request(app).get('/api/auth/me').set('Cookie', 'ionara_session=' + none).expect(401);
});

test('failed sign-ins are limited per account, even from many addresses', async () => {
  await request(app).post('/api/auth/register').send({ username: 'Target', email: 'target@example.com', password: 'password123' }).expect(201);
  for (let i = 0; i < 10; i++) {
    await request(app).post('/api/auth/login').set('X-Forwarded-For', `198.51.100.${i}`).send({ email: 'target@example.com', password: 'wrong-pass-' + i }).expect(401);
  }
  await request(app).post('/api/auth/login').set('X-Forwarded-For', '198.51.100.99').send({ email: 'target@example.com', password: 'password123' }).expect(429);
});

test('cross-site writes are refused: foreign Origin, Sec-Fetch-Site cross-site, non-JSON body', async () => {
  await request(app).post('/api/auth/login').set('Origin', 'https://evil.example').send({ email: 'a@b.co', password: 'password123' }).expect(403);
  await request(app).post('/api/auth/login').set('Sec-Fetch-Site', 'cross-site').send({ email: 'a@b.co', password: 'password123' }).expect(403);
  await request(app).post('/api/auth/login').type('form').send('email=a@b.co&password=password123').expect(415);
  await request(app).post('/api/auth/logout').expect(200);
});

test('API answers carry strict security headers', async () => {
  const res = await request(app).get('/api/health');
  assert.match(res.headers['content-security-policy'], /default-src 'none'/);
  assert.match(res.headers['content-security-policy'], /frame-ancestors 'none'/);
  assert.equal(res.headers['x-frame-options'], 'DENY');
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
  assert.equal(res.headers['referrer-policy'], 'no-referrer');
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.equal(res.headers['x-powered-by'], undefined);
});

test('referral codes: a made-up code or the buyer\'s own code gives no discount; a real code of another account does', async () => {
  const order = code => ({ customer: { name: 'Client', phone: '+21622123456' }, currency: 'TND', requestId: randomUUID(), items: [{ slug: product.slug, quantity: 1 }], promoCode: code });
  await customer.post('/api/orders').send(order('ION-FAKE-1234')).expect(400).expect(r => assert.equal(r.body.code, 'INVALID_PROMO'));
  const own = (await customer.get('/api/auth/me').expect(200)).body.user.referralCode;
  await customer.post('/api/orders').send(order(own)).expect(400).expect(r => assert.equal(r.body.code, 'INVALID_PROMO'));
  const friend = (await admin.get('/api/auth/me').expect(200)).body.user.referralCode;
  const ok = (await customer.post('/api/orders').send(order(friend)).expect(201)).body.order;
  assert.equal(ok.discount, 0.5);
});

test('reviews: one per account and product, and the "verified purchase" badge needs a paid order', async () => {
  const buyer = request.agent(app);
  await buyer.post('/api/auth/register').send({ username: 'Reviewer', email: 'reviewer@example.com', password: 'password123' }).expect(201);
  // An unpaid order does not earn the badge.
  await buyer.post('/api/orders').send({ customer: { name: 'Rev', phone: '+21622123456' }, currency: 'TND', requestId: randomUUID(), items: [{ slug: product.slug, quantity: 1 }] }).expect(201);
  const first = (await buyer.post(`/api/products/${product.slug}/reviews`).send({ rating: 1, comment: 'First review' }).expect(201)).body;
  assert.equal(first.review.verifiedPurchase, false);
  await buyer.post(`/api/products/${product.slug}/reviews`).send({ rating: 2, comment: 'Second review' }).expect(201);
  const mine = (await request(app).get(`/api/products/${product.slug}/reviews`).expect(200)).body.reviews.filter(r => r.authorName === 'Reviewer');
  assert.equal(mine.length, 1);
  assert.equal(mine[0].comment, 'Second review');
});

test('reviews are rate limited per visitor', async () => {
  const spammer = request.agent(app);
  await spammer.post('/api/auth/register').set('X-Forwarded-For', '203.0.113.7').send({ username: 'Spammer', email: 'spam@example.com', password: 'password123' }).expect(201);
  let last;
  for (let i = 0; i < 11; i++) last = await spammer.post(`/api/products/${product.slug}/reviews`).set('X-Forwarded-For', '203.0.113.7').send({ rating: 5, comment: 'Spam ' + i });
  assert.equal(last.status, 429);
});

test('referral points go to the referrer only when the new customer\'s first order is paid', async () => {
  const points = async agent => (await agent.get('/api/auth/me').expect(200)).body.user.loyaltyPoints;
  const code = (await customer.get('/api/auth/me').expect(200)).body.user.referralCode;
  const before = await points(customer);
  const newcomer = request.agent(app);
  await newcomer.post('/api/auth/register').send({ username: 'Newcomer', email: 'newcomer@example.com', password: 'password123', referredBy: code }).expect(201);
  assert.equal(await points(newcomer), 50);
  assert.equal(await points(customer), before, 'no points for a sign-up alone');
  const order = (await newcomer.post('/api/orders').send({ customer: { name: 'New', phone: '+21622123456' }, currency: 'TND', requestId: randomUUID(), items: [{ slug: product.slug, quantity: 1 }] }).expect(201)).body.order;
  await admin.patch('/api/orders/' + order.orderNumber).send({ paymentStatus: 'paid' }).expect(200);
  assert.equal(await points(customer), before + 30);
  const second = (await newcomer.post('/api/orders').send({ customer: { name: 'New', phone: '+21622123456' }, currency: 'TND', requestId: randomUUID(), items: [{ slug: product.slug, quantity: 1 }] }).expect(201)).body.order;
  await admin.patch('/api/orders/' + second.orderNumber).send({ paymentStatus: 'paid' }).expect(200);
  assert.equal(await points(customer), before + 30, 'rewarded once');
});

test('reviews: two simultaneous posts by one account leave a single review, and old duplicates are cleaned up', async () => {
  const twin = request.agent(app);
  await twin.post('/api/auth/register').set('X-Forwarded-For', '203.0.113.50').send({ username: 'Twin', email: 'twin@example.com', password: 'password123' }).expect(201);
  const post = c => twin.post(`/api/products/${product.slug}/reviews`).set('X-Forwarded-For', '203.0.113.50').send({ rating: 4, comment: c });
  const results = await Promise.all([post('Same time A'), post('Same time B'), post('Same time C')]);
  for (const r of results) assert.equal(r.status, 201);
  const { rows } = await db.query("SELECT r.id FROM reviews r JOIN users u ON u.id = r.user_id WHERE u.email = 'twin@example.com'");
  assert.equal(rows.length, 1);
  await assert.rejects(db.query('INSERT INTO reviews (id, product_slug, user_id, author_name, rating, comment) SELECT $1, product_slug, user_id, author_name, rating, comment FROM reviews WHERE id = $2', [randomUUID(), rows[0].id]));
});
