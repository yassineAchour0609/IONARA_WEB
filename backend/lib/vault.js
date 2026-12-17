// Encryption at rest for sensitive values (game account passwords, linked e-mail passwords, API keys).
// AES-256-GCM (authenticated): a stolen database file or backup is useless without DATA_ENCRYPTION_KEY,
// and any tampering with a stored value is detected on decryption.
// Stored format: "enc:v1:" + base64(iv[12] | tag[16] | ciphertext). The purpose (e.g. "account.secret")
// is bound as additional data, so a value cannot be copied from one field to another.
const fs = require('fs');
const path = require('path');
const { createCipheriv, createDecipheriv, randomBytes } = require('crypto');

const PREFIX = 'enc:v1:';
const ENV_FILE = path.join(__dirname, '..', '.env');
let cachedKey = null;
let cachedRaw = null;

function parseKey(raw) {
  const value = String(raw || '').trim();
  if (/^[0-9a-f]{64}$/i.test(value)) return Buffer.from(value, 'hex');
  const decoded = Buffer.from(value, 'base64');
  return decoded.length === 32 ? decoded : null;
}

function key() {
  const raw = process.env.DATA_ENCRYPTION_KEY;
  if (cachedKey && raw === cachedRaw) return cachedKey;
  const parsed = parseKey(raw);
  if (!parsed) throw new Error('DATA_ENCRYPTION_KEY is missing or invalid (64 hex characters expected) in backend/.env.');
  cachedKey = parsed;
  cachedRaw = raw;
  return parsed;
}

// Called at startup: creates the key once and saves it in backend/.env (mode 600) when it is missing.
function ensureKey({ envFile = ENV_FILE } = {}) {
  if (parseKey(process.env.DATA_ENCRYPTION_KEY)) return false;
  if (process.env.DATA_ENCRYPTION_KEY) throw new Error('DATA_ENCRYPTION_KEY in backend/.env is invalid: 64 hex characters expected.');
  const generated = randomBytes(32).toString('hex');
  let current = '';
  try { current = fs.readFileSync(envFile, 'utf8'); } catch { /* new file */ }
  const line = `DATA_ENCRYPTION_KEY=${generated}`;
  const next = /^DATA_ENCRYPTION_KEY=.*$/m.test(current)
    ? current.replace(/^DATA_ENCRYPTION_KEY=.*$/m, line)
    : current + (current && !current.endsWith('\n') ? '\n' : '') + line + '\n';
  fs.writeFileSync(envFile, next, { mode: 0o600 });
  process.env.DATA_ENCRYPTION_KEY = generated;
  return true;
}

const isEncrypted = value => typeof value === 'string' && value.startsWith(PREFIX);

function encrypt(plain, purpose) {
  if (plain === null || plain === undefined || plain === '') return '';
  if (isEncrypted(plain)) return plain;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  cipher.setAAD(Buffer.from(purpose));
  const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
}

// Values saved before encryption was introduced are returned as they are (and encrypted at startup).
function decrypt(stored, purpose) {
  if (!isEncrypted(stored)) return stored ?? '';
  const raw = Buffer.from(stored.slice(PREFIX.length), 'base64');
  if (raw.length < 28) throw new Error('Encrypted value is corrupted.');
  const decipher = createDecipheriv('aes-256-gcm', key(), raw.subarray(0, 12));
  decipher.setAAD(Buffer.from(purpose));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
}

module.exports = { encrypt, decrypt, isEncrypted, ensureKey, parseKey };
