const db = require('../config/db');

// Settings editable from the admin panel. Environment variables remain the fallback.
const KEYS = { googleClientId: { key: 'google_client_id', env: 'GOOGLE_CLIENT_ID' } };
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

async function get(name) {
  const def = KEYS[name];
  let stored = '';
  try { stored = (await load())[def.key] || ''; } catch { stored = ''; }
  return stored || process.env[def.env] || '';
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

async function describe() {
  const stored = await load().catch(() => ({}));
  return {
    googleClientId: stored.google_client_id || '',
    googleClientIdFromEnv: Boolean(process.env.GOOGLE_CLIENT_ID),
    effectiveGoogleClientId: await get('googleClientId'),
  };
}

module.exports = { get, set, describe };
