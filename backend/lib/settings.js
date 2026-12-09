const db = require('../config/db');

// Settings editable from the admin panel. Environment variables remain the fallback.
const KEYS = {
  googleClientId: { key: 'google_client_id', env: 'GOOGLE_CLIENT_ID' },
  // USDT on the TRON network (TRC20): the shop's receiving wallet and an optional TronGrid API key.
  trc20Address: { key: 'trc20_address', env: 'TRC20_ADDRESS' },
  trongridApiKey: { key: 'trongrid_api_key', env: 'TRONGRID_API_KEY', secret: true },
  // Konnect card payments (Visa / Mastercard, e-DINAR). Stored values take priority over backend/.env.
  konnectApiKey: { key: 'konnect_api_key', env: 'KONNECT_API_KEY', secret: true },
  konnectWalletId: { key: 'konnect_wallet_id', env: 'KONNECT_WALLET_ID' },
  konnectEnv: { key: 'konnect_env', env: 'KONNECT_ENV' },
  // Discord sign-in (OAuth2 application from discord.com/developers).
  discordClientId: { key: 'discord_client_id', env: 'DISCORD_CLIENT_ID' },
  discordClientSecret: { key: 'discord_client_secret', env: 'DISCORD_CLIENT_SECRET', secret: true },
  // Cloudflare Turnstile bot protection on the login, registration and forgotten password forms.
  turnstileSiteKey: { key: 'turnstile_site_key', env: 'TURNSTILE_SITE_KEY' },
  turnstileSecretKey: { key: 'turnstile_secret_key', env: 'TURNSTILE_SECRET_KEY', secret: true },
  // Outgoing e-mail (SMTP) for password reset links.
  smtpHost: { key: 'smtp_host', env: 'SMTP_HOST' },
  smtpPort: { key: 'smtp_port', env: 'SMTP_PORT' },
  smtpUser: { key: 'smtp_user', env: 'SMTP_USER' },
  smtpPass: { key: 'smtp_pass', env: 'SMTP_PASS', secret: true },
  smtpFrom: { key: 'smtp_from', env: 'SMTP_FROM' },
};
let cache = null;
let cacheGeneration = -1;

async function load() {
  if (!db.isConnected()) return {};
  if (cache && cacheGeneration === db.getGeneration()) return cache;
  const { rows } = await db.query('SELECT key, value FROM settings');
  cache = Object.fromEntries(rows.map(r => [r.key, r.value]));
  cacheGeneration = db.getGeneration();
  return cache;
}

// Value saved from the admin panel only (no environment fallback).
async function stored(name) {
  try { return (await load())[KEYS[name].key] || ''; } catch { return ''; }
}

async function get(name) {
  return (await stored(name)) || process.env[KEYS[name].env] || '';
}

async function set(name, value) {
  const def = KEYS[name];
  await db.query(
    `INSERT INTO settings (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [def.key, value],
  );
  cache = null;
}

// Admin view: plain values for public settings, only "is set" flags for secrets.
async function describe() {
  const result = {};
  for (const [name, def] of Object.entries(KEYS)) {
    const value = await stored(name);
    if (def.secret) result[name + 'Set'] = Boolean(value);
    else result[name] = value;
    result[name + 'FromEnv'] = Boolean(process.env[def.env]);
  }
  result.effectiveGoogleClientId = await get('googleClientId');
  result.effectiveTrc20Address = await get('trc20Address');
  result.discordEnabled = Boolean(await get('discordClientId') && await get('discordClientSecret'));
  result.turnstileEnabled = Boolean(await get('turnstileSiteKey') && await get('turnstileSecretKey'));
  result.emailEnabled = Boolean(await get('smtpHost') && await get('smtpFrom'));
  return result;
}

module.exports = { get, set, stored, describe, KEYS };
