const db = require('../config/db');

// Admin audit trail: who revealed a password, changed the stock, a role, a setting or an order, from where, when.
// Never stores a secret value, only what was done and on which item.
async function record(req, action, target = '', details = '') {
  try {
    await db.query(
      'INSERT INTO audit_log (user_id, user_email, action, target, ip, details) VALUES ($1, $2, $3, $4, $5, $6)',
      [req.user?._id || null, String(req.user?.email || '').slice(0, 255), action.slice(0, 64), String(target).slice(0, 255), String(req.ip || '').slice(0, 64), String(details).slice(0, 2000)],
    );
  } catch (error) {
    console.error(`[audit] ${action} on ${target} could not be recorded: ${error.message}`);
  }
}

async function list(limit = 200) {
  const { rows } = await db.query('SELECT id, user_email, action, target, ip, details, created_at FROM audit_log ORDER BY created_at DESC, id DESC LIMIT $1', [limit]);
  return rows.map(r => ({ id: Number(r.id), userEmail: r.user_email, action: r.action, target: r.target, ip: r.ip, details: r.details, createdAt: r.created_at }));
}

module.exports = { record, list };
