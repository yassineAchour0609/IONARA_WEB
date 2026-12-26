const db = require('../config/db');
const { ApiError } = require('../lib/errors');

// A use is an order placed with the code since it was created. Nothing is stored apart: cancelling or deleting
// the order gives the use back.
const USES = `(SELECT COUNT(*)::int FROM orders o WHERE o.promo_code = p.code AND o.status <> 'cancelled' AND o.created_at >= p.created_at) AS uses`;

function fromRow(row) {
  if (!row) return null;
  return {
    code: row.code,
    percent: Number(row.percent),
    endsAt: row.ends_at ? new Date(row.ends_at).toISOString() : null,
    maxUses: row.max_uses === null ? null : Number(row.max_uses),
    active: Boolean(row.active),
    uses: Number(row.uses || 0),
    createdAt: row.created_at,
  };
}

function assertUsable(promo, now = Date.now()) {
  if (!promo || !promo.active) throw new ApiError(400, 'INVALID_PROMO');
  if (promo.endsAt && new Date(promo.endsAt).getTime() <= now) throw new ApiError(400, 'PROMO_EXPIRED');
  if (promo.maxUses !== null && promo.uses >= promo.maxUses) throw new ApiError(400, 'PROMO_USED_UP');
}

async function find(code, runner = db) {
  const { rows } = await runner.query(`SELECT p.*, ${USES} FROM promo_codes p WHERE p.code = $1`, [code]);
  return fromRow(rows[0]);
}

async function list() {
  const { rows } = await db.query(`SELECT p.*, ${USES} FROM promo_codes p ORDER BY p.created_at DESC, p.code`);
  return rows.map(fromRow);
}

// Called inside the transaction that saves the order: the code's row is locked first, so two customers ordering at the
// same moment cannot both take the last use. Bundle and referral codes have no row and no limit.
async function reserve(tx, code) {
  if (!code) return;
  const { rows } = await tx.query('SELECT code FROM promo_codes WHERE code = $1 FOR UPDATE', [code]);
  if (rows.length) assertUsable(await find(code, tx));
}

async function create({ code, percent, endsAt, maxUses, active }) {
  const { rows } = await db.query(
    'INSERT INTO promo_codes (code, percent, ends_at, max_uses, active) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (code) DO NOTHING RETURNING code',
    [code, percent, endsAt, maxUses, active],
  );
  return rows[0] ? find(code) : null;
}

async function update(code, { percent, endsAt, maxUses, active }) {
  const { rows } = await db.query(
    'UPDATE promo_codes SET percent = $2, ends_at = $3, max_uses = $4, active = $5, updated_at = NOW() WHERE code = $1 RETURNING code',
    [code, percent, endsAt, maxUses, active],
  );
  return rows[0] ? find(code) : null;
}

async function remove(code) {
  const { rows } = await db.query('DELETE FROM promo_codes WHERE code = $1 RETURNING code', [code]);
  return rows.length > 0;
}

module.exports = { find, list, create, update, remove, reserve, assertUsable };
