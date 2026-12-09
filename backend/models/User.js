const bcrypt = require('bcryptjs');
const { randomBytes, randomUUID } = require('crypto');
const db = require('../config/db');

const COLUMNS = 'id, username, email, password_hash, google_id, discord_id, phone, role, loyalty_points, referral_code, referred_by, created_at';

function fromRow(row) {
  if (!row) return null;
  return {
    _id: row.id,
    id: row.id,
    username: row.username,
    email: row.email,
    password: row.password_hash || null,
    googleId: row.google_id || null,
    discordId: row.discord_id || null,
    phone: row.phone || '',
    role: row.role,
    loyaltyPoints: Number(row.loyalty_points),
    referralCode: row.referral_code || '',
    referredBy: row.referred_by || '',
    createdAt: row.created_at,
  };
}

async function one(sql, params) {
  const { rows } = await db.query(sql, params);
  return fromRow(rows[0]);
}

function makeReferralCode(username) {
  const prefix = (username || 'GAMER').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6) || 'GAMER';
  return `ION-${prefix}-${randomBytes(2).toString('hex').toUpperCase()}`;
}

const findById = id => one(`SELECT ${COLUMNS} FROM users WHERE id = $1`, [id]);
const findByEmail = email => one(`SELECT ${COLUMNS} FROM users WHERE email = $1`, [String(email).toLowerCase()]);
const findByGoogleId = googleId => one(`SELECT ${COLUMNS} FROM users WHERE google_id = $1`, [googleId]);
const findByDiscordId = discordId => one(`SELECT ${COLUMNS} FROM users WHERE discord_id = $1`, [discordId]);
const findByReferralCode = code => one(`SELECT ${COLUMNS} FROM users WHERE referral_code = $1`, [code]);

async function create({ username, email, password, googleId = null, discordId = null, referredBy = '', loyaltyPoints = 25, phone = '' }) {
  const passwordHash = password ? await bcrypt.hash(password, 10) : null;
  return one(
    `INSERT INTO users (id, username, email, password_hash, google_id, discord_id, phone, loyalty_points, referral_code, referred_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING ${COLUMNS}`,
    [randomUUID(), username.trim(), email.trim().toLowerCase(), passwordHash, googleId, discordId, phone, loyaltyPoints, makeReferralCode(username), referredBy],
  );
}

async function addPoints(id, points) {
  await db.query('UPDATE users SET loyalty_points = loyalty_points + $2, updated_at = NOW() WHERE id = $1', [id, points]);
}

const setGoogleId = (id, googleId) => one(`UPDATE users SET google_id = $2, updated_at = NOW() WHERE id = $1 RETURNING ${COLUMNS}`, [id, googleId]);
const setDiscordId = (id, discordId) => one(`UPDATE users SET discord_id = $2, updated_at = NOW() WHERE id = $1 RETURNING ${COLUMNS}`, [id, discordId]);
async function setPassword(id, password) {
  return one(`UPDATE users SET password_hash = $2, updated_at = NOW() WHERE id = $1 RETURNING ${COLUMNS}`, [id, await bcrypt.hash(password, 10)]);
}
const setRole = (email, role) => one(`UPDATE users SET role = $2, updated_at = NOW() WHERE email = $1 RETURNING ${COLUMNS}`, [String(email).toLowerCase(), role]);

// Emails listed in ADMIN_EMAILS (comma separated) are promoted to admin when they sign in.
function adminEmails() {
  return (process.env.ADMIN_EMAILS || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean);
}
async function applyAdminList(user) {
  if (user && user.role !== 'admin' && adminEmails().includes(user.email)) return setRole(user.email, 'admin');
  return user;
}

const ADMIN_COLUMNS = `u.id, u.username, u.email, u.google_id, u.discord_id, u.password_hash IS NOT NULL AS has_password, u.phone, u.role, u.loyalty_points, u.created_at,
  (SELECT COUNT(*)::int FROM orders o WHERE o.user_id = u.id) AS order_count`;
async function listForAdmin(search = '') {
  const params = [];
  let where = '';
  if (search) { params.push('%' + search.toLowerCase().replace(/[\\%_]/g, '\\$&') + '%'); where = 'WHERE LOWER(u.email) LIKE $1 OR LOWER(u.username) LIKE $1'; }
  const { rows } = await db.query(`SELECT ${ADMIN_COLUMNS} FROM users u ${where} ORDER BY u.created_at DESC LIMIT 500`, params);
  return rows.map(r => ({
    id: r.id, username: r.username, email: r.email, phone: r.phone || '', role: r.role,
    provider: [r.google_id && 'google', r.discord_id && 'discord', r.has_password && 'local'].filter(Boolean).join('+') || 'local',
    loyaltyPoints: Number(r.loyalty_points), orderCount: Number(r.order_count), createdAt: r.created_at,
  }));
}
const setRoleById = (id, role) => one(`UPDATE users SET role = $2, updated_at = NOW() WHERE id = $1 RETURNING ${COLUMNS}`, [id, role]);

async function count(email) {
  const { rows } = email
    ? await db.query('SELECT COUNT(*)::int AS n FROM users WHERE email = $1', [String(email).toLowerCase()])
    : await db.query('SELECT COUNT(*)::int AS n FROM users');
  return Number(rows[0].n);
}

async function matchPassword(user, enteredPassword) {
  if (!user?.password) return false;
  return bcrypt.compare(enteredPassword, user.password);
}

module.exports = { applyAdminList, listForAdmin, setRoleById, findById, findByEmail, findByGoogleId, findByDiscordId, findByReferralCode, create, addPoints, setGoogleId, setDiscordId, setPassword, setRole, count, matchPassword };
