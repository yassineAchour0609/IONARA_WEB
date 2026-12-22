require('./setup');
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../config/db');
const request = require('supertest');
process.env.JWT_SECRET = 'test-only-secret-with-more-than-32-characters';
process.env.CLIENT_URL = 'http://localhost:3000';
for (const key of ['DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET', 'TURNSTILE_SITE_KEY', 'TURNSTILE_SECRET_KEY', 'SMTP_HOST', 'SMTP_FROM', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS']) delete process.env[key];
const app = require('../app');
const User = require('../models/User');
const mailer = require('../lib/mailer');

// No real network calls: Cloudflare and Discord answers are faked, e-mails are kept in memory.
const sent = [];
mailer.setTestTransport({ sendMail: async message => { sent.push(message); } });
const remote = { calls: [], turnstile: true, discordProfile: null };
const realFetch = global.fetch;
global.fetch = async (url, options = {}) => {
  remote.calls.push({ url: String(url), body: options.body ? String(options.body) : '' });
  const json = (body, ok = true) => ({ ok, json: async () => body });
  if (String(url).includes('turnstile/v0/siteverify')) return json({ success: remote.turnstile });
  if (String(url).endsWith('/oauth2/token')) return json({ access_token: 'discord-token' });
  if (String(url).endsWith('/users/@me')) return json(remote.discordProfile);
  throw new Error('unexpected call ' + url);
};

let admin;
before(async () => {
  await db.connectDB('pglite://memory');
  process.env.ADMIN_EMAILS = 'boss@example.com';
  admin = request.agent(app);
  await admin.post('/api/auth/register').send({ username: 'Boss', email: 'boss@example.com', password: 'password123' }).expect(201);
  await require('./setup').proveEmail('boss@example.com');
});
after(async () => { global.fetch = realFetch; await db.closeDB(); });
beforeEach(() => { remote.calls = []; sent.length = 0; });

const waitForMail = async () => { for (let i = 0; i < 50 && !sent.length; i++) await new Promise(r => setTimeout(r, 10)); };

test('public config reports which sign-in options are configured', async () => {
  const res = await request(app).get('/api/config').expect(200);
  assert.equal(res.body.discordEnabled, false);
  assert.equal(res.body.turnstileSiteKey, '');
  assert.equal(res.body.passwordReset, false);
  await request(app).post('/api/auth/forgot').send({ email: 'boss@example.com' }).expect(503);
});

test('password reset: e-mail link, single use, expiry and same answer for unknown addresses', async () => {
  await admin.put('/api/admin/settings').send({ smtpHost: 'smtp.example.com', smtpPort: '587', smtpFrom: 'IONARA <shop@example.com>', smtpPass: 'secret-pass' }).expect(200);
  const settings = (await admin.get('/api/admin/settings').expect(200)).body.settings;
  assert.equal(settings.smtpPass, undefined);
  assert.equal(settings.smtpPassSet, true);
  assert.equal(settings.emailEnabled, true);
  assert.equal((await request(app).get('/api/config')).body.passwordReset, true);

  await request(app).post('/api/auth/forgot').send({ email: 'nobody@example.com' }).expect(200);
  await new Promise(r => setTimeout(r, 30));
  assert.equal(sent.length, 0);

  await request(app).post('/api/auth/forgot').send({ email: 'Boss@Example.com', locale: 'ar' }).expect(200);
  await waitForMail();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'boss@example.com');
  assert.match(sent[0].subject, /IONARA/);
  assert.match(sent[0].html, /dir="rtl"/);
  const token = sent[0].text.match(/\?reset=([0-9a-f]{64})/)[1];

  await request(app).post('/api/auth/reset').send({ token: 'f'.repeat(64), password: 'new-password-1' }).expect(400);
  await request(app).post('/api/auth/reset').send({ token, password: 'short' }).expect(400);
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/reset').send({ token, password: 'new-password-1' }).expect(200);
  assert.equal(res.body.user.email, 'boss@example.com');
  await agent.get('/api/auth/me').expect(200);
  // A new password ends the sessions opened before it, on every device.
  await admin.get('/api/auth/me').expect(401);
  await admin.post('/api/auth/login').send({ email: 'boss@example.com', password: 'new-password-1' }).expect(200);
  await request(app).post('/api/auth/reset').send({ token, password: 'another-pass-2' }).expect(400);
  await request(app).post('/api/auth/login').send({ email: 'boss@example.com', password: 'password123' }).expect(401);
  await request(app).post('/api/auth/login').send({ email: 'boss@example.com', password: 'new-password-1' }).expect(200);

  sent.length = 0;
  await request(app).post('/api/auth/forgot').send({ email: 'boss@example.com' }).expect(200);
  await waitForMail();
  const expired = sent[0].text.match(/\?reset=([0-9a-f]{64})/)[1];
  await db.query("UPDATE password_resets SET expires_at = NOW() - INTERVAL '1 minute'");
  await request(app).post('/api/auth/reset').send({ token: expired, password: 'new-password-3' }).expect(400);

  await admin.post('/api/admin/settings/test-email').send({}).expect(200);
  assert.equal(sent.at(-1).to, 'boss@example.com');
});

test('Turnstile is checked on login and registration once both keys are set', async () => {
  await admin.put('/api/admin/settings').send({ turnstileSiteKey: '1x00000000000000000000AA', turnstileSecretKey: '1x0000000000000000000000000000000AA' }).expect(200);
  assert.equal((await request(app).get('/api/config')).body.turnstileSiteKey, '1x00000000000000000000AA');
  await request(app).post('/api/auth/login').send({ email: 'boss@example.com', password: 'new-password-1' }).expect(400).expect(r => assert.equal(r.body.code, 'CAPTCHA_FAILED'));
  await request(app).post('/api/auth/login').send({ email: 'boss@example.com', password: 'new-password-1', turnstileToken: 'ok-token' }).expect(200);
  assert.match(remote.calls[0].body, /response=ok-token/);
  remote.turnstile = false;
  await request(app).post('/api/auth/register').send({ username: 'Bot', email: 'bot@example.com', password: 'password123', turnstileToken: 'bad' }).expect(400);
  remote.turnstile = true;
  await admin.put('/api/admin/settings').send({ turnstileSecretKey: '' }).expect(200);
  assert.equal((await request(app).get('/api/config')).body.turnstileSiteKey, '');
  await request(app).post('/api/auth/login').send({ email: 'boss@example.com', password: 'new-password-1' }).expect(200);
});

test('Discord sign-in: state check, verified e-mail, account linking and creation', async () => {
  const off = await request(app).get('/api/auth/discord').expect(302);
  assert.equal(off.headers.location, 'http://localhost:3000/?auth_error=DISCORD_NOT_CONFIGURED');
  await admin.put('/api/admin/settings').send({ discordClientId: '123456789012345678', discordClientSecret: 'abcdefghijklmnopqrstuvwxyz012345' }).expect(200);
  assert.equal((await request(app).get('/api/config')).body.discordEnabled, true);

  const browser = request.agent(app);
  const start = await browser.get('/api/auth/discord?returnTo=/panier').expect(302);
  const url = new URL(start.headers.location);
  assert.equal(url.origin, 'https://discord.com');
  assert.equal(url.searchParams.get('redirect_uri'), 'http://localhost:3000/api/auth/discord/callback');
  const state = url.searchParams.get('state');

  const forged = await request(app).get('/api/auth/discord/callback?code=abc&state=' + state).expect(302);
  assert.match(forged.headers.location, /auth_error=DISCORD_AUTH_FAILED/);

  remote.discordProfile = { id: '998877665544332211', username: 'bossgamer', email: 'boss@example.com', verified: true };
  const done = await browser.get('/api/auth/discord/callback?code=abc&state=' + state).expect(302);
  assert.equal(done.headers.location, 'http://localhost:3000/panier?auth=discord');
  const me = await browser.get('/api/auth/me').expect(200);
  assert.equal(me.body.user.email, 'boss@example.com');
  assert.equal((await User.findByEmail('boss@example.com')).discordId, '998877665544332211');

  const replay = await browser.get('/api/auth/discord/callback?code=abc&state=' + state).expect(302);
  assert.match(replay.headers.location, /auth_error=DISCORD_AUTH_FAILED/);

  const fresh = request.agent(app);
  const s2 = new URL((await fresh.get('/api/auth/discord').expect(302)).headers.location).searchParams.get('state');
  remote.discordProfile = { id: '111122223333444455', username: 'newbie', global_name: 'New Gamer', email: 'new@example.com', verified: false };
  assert.match((await fresh.get('/api/auth/discord/callback?code=x&state=' + s2)).headers.location, /DISCORD_EMAIL_UNVERIFIED/);
  const s3 = new URL((await fresh.get('/api/auth/discord').expect(302)).headers.location).searchParams.get('state');
  remote.discordProfile.verified = true;
  await fresh.get('/api/auth/discord/callback?code=x&state=' + s3).expect(302);
  const created = await fresh.get('/api/auth/me').expect(200);
  assert.equal(created.body.user.username, 'New Gamer');
  assert.equal(created.body.user.provider, 'discord');

  const evil = await request(app).get('/api/auth/discord?returnTo=//evil.example').expect(302);
  assert.ok(evil.headers.location.startsWith('https://discord.com/'));
});

test('profile: the customer changes their name and password', async () => {
  const post = (agent, body) => agent.post('/api/auth/password').send(body);
  const phone = request.agent(app), laptop = request.agent(app);
  const login = { email: 'player@example.com', password: 'password123' };
  const registered = await phone.post('/api/auth/register').send({ username: 'Player', ...login }).expect(201);
  assert.equal(registered.body.user.hasPassword, true);
  await laptop.post('/api/auth/login').send(login).expect(200);

  await request(app).patch('/api/auth/profile').send({ username: 'Nobody' }).expect(401);
  await phone.patch('/api/auth/profile').send({ username: ' x ' }).expect(400).expect(r => assert.equal(r.body.code, 'INVALID_NAME'));
  // Only the name is taken from the request.
  const renamed = await phone.patch('/api/auth/profile').send({ username: '  New name ', role: 'admin', email: 'other@example.com' }).expect(200);
  assert.equal(renamed.body.user.username, 'New name');
  assert.equal(renamed.body.user.role, 'customer');
  assert.equal(renamed.body.user.email, 'player@example.com');

  await request(app).post('/api/auth/password').send({ newPassword: 'password456' }).expect(401);
  await post(phone, { newPassword: 'password456' }).expect(400).expect(r => assert.equal(r.body.code, 'WRONG_PASSWORD'));
  await post(phone, { currentPassword: 'not-this-one', newPassword: 'password456' }).expect(400).expect(r => assert.equal(r.body.code, 'WRONG_PASSWORD'));
  await post(phone, { currentPassword: 'password123', newPassword: 'short' }).expect(400).expect(r => assert.equal(r.body.code, 'INVALID_PASSWORD'));
  await post(phone, { currentPassword: 'password123', newPassword: 'password456' }).expect(200);
  // This device stays signed in, the others are signed out.
  await phone.get('/api/auth/me').expect(200);
  await laptop.get('/api/auth/me').expect(401);
  await request(app).post('/api/auth/login').send(login).expect(401);
  await request(app).post('/api/auth/login').send({ ...login, password: 'password456' }).expect(200);
});

test('profile: an account opened with Discord can choose a first password', async () => {
  const browser = request.agent(app);
  const state = new URL((await browser.get('/api/auth/discord').expect(302)).headers.location).searchParams.get('state');
  remote.discordProfile = { id: '222233334444555566', username: 'social', global_name: 'Social Gamer', email: 'social@example.com', verified: true };
  await browser.get('/api/auth/discord/callback?code=x&state=' + state).expect(302);
  assert.equal((await browser.get('/api/auth/me').expect(200)).body.user.hasPassword, false);
  const res = await browser.post('/api/auth/password').send({ newPassword: 'password456' }).expect(200);
  assert.equal(res.body.user.hasPassword, true);
  await browser.post('/api/auth/password').send({ newPassword: 'password789' }).expect(400);
  await request(app).post('/api/auth/login').send({ email: 'social@example.com', password: 'password456' }).expect(200);
});
