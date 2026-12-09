const { OAuth2Client } = require('google-auth-library');
const { ApiError } = require('./errors');
const settings = require('./settings');
const clients = new Map();
// Verifies a Google Identity Services ID token (signature, expiry, issuer and audience).
async function verifyGoogleCredential(credential) {
  const clientId = await settings.get('googleClientId');
  if (!clientId) throw new ApiError(503, 'GOOGLE_NOT_CONFIGURED');
  if (typeof credential !== 'string' || credential.length < 20 || credential.length > 4096) throw new ApiError(400, 'GOOGLE_AUTH_FAILED');
  if (!clients.has(clientId)) clients.set(clientId, new OAuth2Client(clientId));
  const client = clients.get(clientId);
  let payload;
  try { payload = (await client.verifyIdToken({ idToken: credential, audience: clientId })).getPayload(); }
  catch { throw new ApiError(401, 'GOOGLE_AUTH_FAILED'); }
  if (!payload?.sub || !payload.email || payload.email_verified !== true) throw new ApiError(401, 'GOOGLE_AUTH_FAILED');
  return { googleId: payload.sub, email: payload.email.toLowerCase(), name: payload.name || '' };
}
module.exports = { verifyGoogleCredential };
