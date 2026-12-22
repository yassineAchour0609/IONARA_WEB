const router = require('express').Router();
const { rateLimit } = require('express-rate-limit');
const User = require('../models/User');
const { ApiError, asyncRoute } = require('../lib/errors');
const { protect, setSession, cookieOptions } = require('../middleware/auth');
const google = require('../lib/google');
const discord = require('../lib/discord');
const turnstile = require('../lib/turnstile');
const mailer = require('../lib/mailer');
const db = require('../config/db');
const { createHash, randomBytes } = require('crypto');
const publicUser = user => ({
  id: String(user._id),
  username: user.username,
  email: user.email,
  phone: user.phone,
  role: user.role,
  loyaltyPoints: user.loyaltyPoints ?? 25,
  referralCode: user.referralCode || '',
  referredBy: user.referredBy || '',
  hasPassword: Boolean(user.password),
  provider: user.googleId ? 'google' : user.discordId ? 'discord' : 'local',
});
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false, message: { code: 'RATE_LIMITED' } });
// Reset e-mails are expensive and can be abused for spam: few requests per address per hour.
// Brute force on one account from many addresses: failed sign-ins are also counted per e-mail.
const accountLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 10, skipSuccessfulRequests: true, standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: req => 'login:' + (typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 254) : ''),
  message: { code: 'RATE_LIMITED' },
});
const resetLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 8, standardHeaders: 'draft-7', legacyHeaders: false, message: { code: 'RATE_LIMITED' } });
function passwordValue(value) {
  if (typeof value !== 'string' || value.length < 8 || Buffer.byteLength(value) > 72) throw new ApiError(400, 'INVALID_PASSWORD');
  return value;
}
// Google and Discord: a verified e-mail address that matches an existing account is linked to it.
async function socialUser({ findById, link, field, id, email, name }) {
  let user = await findById(id);
  let created = false;
  if (!user) {
    user = await User.findByEmail(email);
    if (user) user = await link(user._id, id);
    else {
      let username = name.trim().slice(0, 60) || email.split('@')[0].slice(0, 60);
      if (username.length < 3) username = (username + 'gamer').slice(0, 8);
      user = await User.create({ username, email, [field]: id });
      created = true;
    }
  }
  return { user, created };
}
function usernameValue(value) {
  const username = typeof value === 'string' ? value.trim() : '';
  if (username.length < 3 || username.length > 60) throw new ApiError(400, 'INVALID_NAME');
  return username;
}
function credentials(body) {
  if (typeof body.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim()) || body.email.length > 254 || typeof body.password !== 'string' || body.password.length < 8 || Buffer.byteLength(body.password) > 72) throw new ApiError(400, 'INVALID_CREDENTIALS');
  return { email: body.email.trim().toLowerCase(), password: body.password };
}
router.post('/register', limiter, asyncRoute(async (req, res) => {
  const { email, password } = credentials(req.body);
  await turnstile.verify(req);
  const username = usernameValue(req.body.username);
  if (await User.findByEmail(email)) throw new ApiError(409, 'EMAIL_EXISTS');
  const code = typeof req.body.referredBy === 'string' ? req.body.referredBy.trim().toUpperCase().slice(0, 24) : '';
  // Only an existing code is kept. The referrer is rewarded when this customer's first order is paid (lib/loyalty.js).
  const referredBy = code && await User.findByReferralCode(code) ? code : '';
  const startPoints = referredBy ? 50 : 25;
  const user = await User.create({ username, email, password, referredBy, loyaltyPoints: startPoints });
  setSession(res, user);
  res.status(201).json({ user: publicUser(await User.applyAdminList(user)) });
}));
router.post('/login', limiter, accountLimiter, asyncRoute(async (req, res) => {
  const { email, password } = credentials(req.body);
  await turnstile.verify(req);
  const user = await User.findByEmail(email);
  if (!user || !await User.matchPassword(user, password)) throw new ApiError(401, 'INVALID_CREDENTIALS');
  setSession(res, user);
  res.json({ user: publicUser(await User.applyAdminList(user)) });
}));
router.post('/google', limiter, asyncRoute(async (req, res) => {
  const { googleId, email, name } = await google.verifyGoogleCredential(req.body.credential);
  const { user, created } = await socialUser({ findById: User.findByGoogleId, link: User.setGoogleId, field: 'googleId', id: googleId, email, name });
  setSession(res, user);
  res.status(created ? 201 : 200).json({ user: publicUser(await User.applyAdminList(user)) });
}));

// Discord sign-in (OAuth2 authorization code). The state cookie ties the callback to this browser.
const STATE_COOKIE = 'ionara_discord_state';
const stateCookie = { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/api/auth/discord', maxAge: 10 * 60 * 1000 };
function readCookie(req, name) {
  const found = (req.headers.cookie || '').split(';').map(v => v.trim()).find(v => v.startsWith(name + '='));
  return found ? decodeURIComponent(found.slice(name.length + 1)) : '';
}
function backToShop(res, params, returnTo = '/') {
  const path = /^\/(?!\/)[\w\-./]*$/.test(returnTo) ? returnTo : '/';
  res.redirect(302, discord.publicOrigin() + path + '?' + new URLSearchParams(params));
}
router.get('/discord', limiter, asyncRoute(async (req, res) => {
  const returnTo = typeof req.query.returnTo === 'string' ? req.query.returnTo.slice(0, 200) : '/';
  if (!await discord.credentials()) return backToShop(res, { auth_error: 'DISCORD_NOT_CONFIGURED' }, returnTo);
  const state = randomBytes(24).toString('hex');
  res.cookie(STATE_COOKIE, state + '|' + returnTo, stateCookie);
  res.redirect(302, await discord.authorizeUrl(state));
}));
router.get('/discord/callback', limiter, asyncRoute(async (req, res) => {
  const [expected, returnTo = '/'] = readCookie(req, STATE_COOKIE).split('|');
  res.clearCookie(STATE_COOKIE, { ...stateCookie, maxAge: undefined });
  if (!expected || req.query.state !== expected) return backToShop(res, { auth_error: 'DISCORD_AUTH_FAILED' }, returnTo);
  if (req.query.error) return backToShop(res, { auth_error: 'DISCORD_CANCELLED' }, returnTo);
  try {
    const { discordId, email, name } = await discord.profileFromCode(req.query.code);
    const { user } = await socialUser({ findById: User.findByDiscordId, link: User.setDiscordId, field: 'discordId', id: discordId, email, name });
    await User.applyAdminList(user);
    setSession(res, user);
    backToShop(res, { auth: 'discord' }, returnTo);
  } catch (err) {
    backToShop(res, { auth_error: err instanceof ApiError ? err.code : 'DISCORD_AUTH_FAILED' }, returnTo);
  }
}));

// Forgotten password: the answer is the same whether or not the address has an account.
const hashToken = token => createHash('sha256').update(token).digest('hex');
router.post('/forgot', resetLimiter, asyncRoute(async (req, res) => {
  if (typeof req.body.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(req.body.email.trim()) || req.body.email.length > 254) throw new ApiError(400, 'INVALID_CREDENTIALS');
  if (!await mailer.enabled()) throw new ApiError(503, 'RESET_UNAVAILABLE');
  await turnstile.verify(req);
  const user = await User.findByEmail(req.body.email.trim());
  if (user) {
    const token = randomBytes(32).toString('hex');
    await db.query('DELETE FROM password_resets WHERE user_id = $1', [user._id]);
    await db.query("INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES ($1, $2, NOW() + INTERVAL '1 hour')", [hashToken(token), user._id]);
    const locale = ['fr', 'en', 'ar'].includes(req.body.locale) ? req.body.locale : 'fr';
    const message = mailer.resetEmail({ locale, username: user.username, link: discord.publicOrigin() + '/?reset=' + token });
    // Sent in the background so the response time does not reveal whether the account exists.
    mailer.send({ to: user.email, ...message }).catch(err => console.error('Password reset e-mail failed:', err.message));
  }
  res.json({ success: true });
}));
router.post('/reset', limiter, asyncRoute(async (req, res) => {
  const token = typeof req.body.token === 'string' && /^[0-9a-f]{64}$/.test(req.body.token) ? req.body.token : '';
  const password = passwordValue(req.body.password);
  if (!token) throw new ApiError(400, 'RESET_INVALID');
  const { rows } = await db.query('UPDATE password_resets SET used_at = NOW() WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW() RETURNING user_id', [hashToken(token)]);
  if (!rows[0]) throw new ApiError(400, 'RESET_INVALID');
  const user = await User.setPassword(rows[0].user_id, password, { verifiedEmail: true });
  if (!user) throw new ApiError(400, 'RESET_INVALID');
  await db.query('DELETE FROM password_resets WHERE user_id = $1', [user._id]);
  setSession(res, user);
  res.json({ user: publicUser(await User.applyAdminList(user)) });
}));
router.post('/logout', (req, res) => { res.clearCookie('ionara_session', { ...cookieOptions, maxAge: undefined }); res.json({ success: true }); });
// Ends the sessions of this account on every device (lost phone, shared computer).
router.post('/logout-all', protect, asyncRoute(async (req, res) => {
  await User.endSessions(req.user._id);
  res.clearCookie('ionara_session', { ...cookieOptions, maxAge: undefined });
  res.json({ success: true });
}));
// Profile page: the customer changes their own name or password.
router.patch('/profile', protect, asyncRoute(async (req, res) => {
  res.json({ user: publicUser(await User.setUsername(req.user._id, usernameValue(req.body.username))) });
}));
// The current password is required, so an unlocked device is not enough to take over the account. Accounts opened
// with Google or Discord have none yet and can choose a first one. Every other device is signed out.
const passwordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 10, skipSuccessfulRequests: true, standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: req => 'password:' + req.user._id,
  message: { code: 'RATE_LIMITED' },
});
router.post('/password', protect, passwordLimiter, asyncRoute(async (req, res) => {
  const password = passwordValue(req.body.newPassword);
  if (req.user.password) {
    const current = typeof req.body.currentPassword === 'string' ? req.body.currentPassword : '';
    if (!await User.matchPassword(req.user, current)) throw new ApiError(400, 'WRONG_PASSWORD');
  }
  const user = await User.setPassword(req.user._id, password);
  await db.query('DELETE FROM password_resets WHERE user_id = $1', [user._id]);
  setSession(res, user);
  res.json({ user: publicUser(user) });
}));
router.get('/me', protect, (req, res) => res.json({ user: publicUser(req.user) }));
module.exports = router;
