const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { ApiError, asyncRoute } = require('../lib/errors');
const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/api', maxAge: 7 * 24 * 60 * 60 * 1000 };
// The session carries the account's session_version: raising it in the database ends every session at once.
function setSession(res, user) {
  const token = jwt.sign({ id: String(user._id), v: user.sessionVersion || 0 }, process.env.JWT_SECRET, { expiresIn: '7d', algorithm: 'HS256', issuer: 'ionara', audience: 'ionara-web' });
  res.cookie('ionara_session', token, cookieOptions);
}
function verifyToken(token) {
  try { return jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'], issuer: 'ionara', audience: 'ionara-web' }); }
  catch {
    // Sessions opened before issuer/audience were added stay valid until they expire (7 days at most).
    const legacy = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    if (legacy.iss || legacy.aud) throw new Error('invalid');
    return legacy;
  }
}
const protect = asyncRoute(async (req, res, next) => {
  const cookie = (req.headers.cookie || '').split(';').map(v => v.trim()).find(v => v.startsWith('ionara_session='));
  let decoded;
  try { decoded = verifyToken(cookie?.slice('ionara_session='.length) || ''); }
  catch { throw new ApiError(401, 'UNAUTHORIZED'); }
  if (typeof decoded?.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(decoded.id)) throw new ApiError(401, 'UNAUTHORIZED');
  const user = await User.applyAdminList(await User.findById(decoded.id));
  if (!user || (decoded.v || 0) !== user.sessionVersion) throw new ApiError(401, 'UNAUTHORIZED');
  req.user = user;
  next();
});
const requireAdmin = [protect, (req, res, next) => req.user.role === 'admin' ? next() : next(new ApiError(403, 'FORBIDDEN'))];
module.exports = { requireAdmin, protect, setSession, cookieOptions };
