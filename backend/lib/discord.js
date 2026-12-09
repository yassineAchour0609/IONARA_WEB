const { ApiError } = require('./errors');
const settings = require('./settings');

const API = 'https://discord.com/api/v10';

function publicOrigin() {
  return (process.env.CLIENT_URL || 'http://localhost:3000').replace(/\/+$/, '');
}
function redirectUri() {
  return publicOrigin() + '/api/auth/discord/callback';
}

async function credentials() {
  const [clientId, clientSecret] = await Promise.all([settings.get('discordClientId'), settings.get('discordClientSecret')]);
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

async function authorizeUrl(state) {
  const creds = await credentials();
  if (!creds) throw new ApiError(503, 'DISCORD_NOT_CONFIGURED');
  const params = new URLSearchParams({ client_id: creds.clientId, response_type: 'code', redirect_uri: redirectUri(), scope: 'identify email', state, prompt: 'none' });
  return 'https://discord.com/oauth2/authorize?' + params;
}

// Exchanges the authorization code and returns the Discord profile. Only verified e-mail addresses are accepted.
async function profileFromCode(code) {
  const creds = await credentials();
  if (!creds) throw new ApiError(503, 'DISCORD_NOT_CONFIGURED');
  if (typeof code !== 'string' || !code || code.length > 200) throw new ApiError(400, 'DISCORD_AUTH_FAILED');
  let token, profile;
  try {
    const tokenResponse = await fetch(API + '/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: creds.clientId, client_secret: creds.clientSecret, grant_type: 'authorization_code', code, redirect_uri: redirectUri() }),
      signal: AbortSignal.timeout(10000),
    });
    token = await tokenResponse.json();
    if (!tokenResponse.ok || !token?.access_token) throw new Error('token');
    const meResponse = await fetch(API + '/users/@me', { headers: { Authorization: 'Bearer ' + token.access_token }, signal: AbortSignal.timeout(10000) });
    profile = await meResponse.json();
    if (!meResponse.ok) throw new Error('profile');
  } catch { throw new ApiError(401, 'DISCORD_AUTH_FAILED'); }
  if (!/^\d{5,25}$/.test(String(profile?.id || ''))) throw new ApiError(401, 'DISCORD_AUTH_FAILED');
  if (!profile.email || profile.verified !== true) throw new ApiError(401, 'DISCORD_EMAIL_UNVERIFIED');
  return { discordId: String(profile.id), email: String(profile.email).toLowerCase(), name: String(profile.global_name || profile.username || '') };
}

module.exports = { authorizeUrl, profileFromCode, redirectUri, publicOrigin, credentials };
