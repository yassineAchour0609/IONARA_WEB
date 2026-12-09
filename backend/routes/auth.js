const router = require('express').Router();
const { rateLimit } = require('express-rate-limit');
const User = require('../models/User');
const { ApiError, asyncRoute } = require('../lib/errors');
const { protect, setSession, cookieOptions } = require('../middleware/auth');
const google = require('../lib/google');
const publicUser = user => ({
  id: String(user._id),
  username: user.username,
  email: user.email,
  phone: user.phone,
  role: user.role,
  loyaltyPoints: user.loyaltyPoints ?? 25,
  referralCode: user.referralCode || '',
  referredBy: user.referredBy || '',
  provider: user.googleId ? 'google' : 'local',
});
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false, message: { code: 'RATE_LIMITED' } });
function credentials(body) {
  if (typeof body.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim()) || body.email.length > 254 || typeof body.password !== 'string' || body.password.length < 8 || Buffer.byteLength(body.password) > 72) throw new ApiError(400, 'INVALID_CREDENTIALS');
  return { email: body.email.trim().toLowerCase(), password: body.password };
}
router.post('/register', limiter, asyncRoute(async (req, res) => {
  const { email, password } = credentials(req.body);
  const username = typeof req.body.username === 'string' ? req.body.username.trim() : '';
  if (username.length < 3 || username.length > 60) throw new ApiError(400, 'INVALID_NAME');
  if (await User.findByEmail(email)) throw new ApiError(409, 'EMAIL_EXISTS');
  const referredBy = typeof req.body.referredBy === 'string' ? req.body.referredBy.trim().toUpperCase().slice(0, 24) : '';
  let startPoints = 25;
  if (referredBy) {
    const referrer = await User.findByReferralCode(referredBy);
    if (referrer) {
      startPoints = 50;
      await User.addPoints(referrer._id, 30);
    }
  }
  const user = await User.create({ username, email, password, referredBy, loyaltyPoints: startPoints });
  setSession(res, String(user._id));
  res.status(201).json({ user: publicUser(await User.applyAdminList(user)) });
}));
router.post('/login', limiter, asyncRoute(async (req, res) => {
  const { email, password } = credentials(req.body);
  const user = await User.findByEmail(email);
  if (!user || !await User.matchPassword(user, password)) throw new ApiError(401, 'INVALID_CREDENTIALS');
  setSession(res, String(user._id));
  res.json({ user: publicUser(await User.applyAdminList(user)) });
}));
router.post('/google', limiter, asyncRoute(async (req, res) => {
  const { googleId, email, name } = await google.verifyGoogleCredential(req.body.credential);
  let user = await User.findByGoogleId(googleId);
  let status = 200;
  if (!user) {
    // Google has verified this address, so an existing account with the same email is linked.
    user = await User.findByEmail(email);
    if (user) {
      user = await User.setGoogleId(user._id, googleId);
    } else {
      let username = name.trim().slice(0, 60) || email.split('@')[0].slice(0, 60);
      if (username.length < 3) username = (username + 'gamer').slice(0, 8);
      user = await User.create({ username, email, googleId });
      status = 201;
    }
  }
  setSession(res, String(user._id));
  res.status(status).json({ user: publicUser(await User.applyAdminList(user)) });
}));
router.post('/logout', (req, res) => { res.clearCookie('ionara_session', { ...cookieOptions, maxAge: undefined }); res.json({ success: true }); });
router.get('/me', protect, (req, res) => res.json({ user: publicUser(req.user) }));
module.exports = router;
