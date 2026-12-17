const { randomUUID } = require('crypto');
const db = require('../config/db');

function fromRow(row) {
  return {
    id: row.id,
    productSlug: row.product_slug,
    login: row.login,
    secret: row.secret,
    email: row.email || '',
    emailPassword: row.email_password || '',
    notes: row.notes,
    status: row.status,
    orderNumber: row.order_number || null,
    createdAt: row.created_at,
    deliveredAt: row.delivered_at || null,
  };
}

async function list({ productSlug, status } = {}) {
  const where = [], params = [];
  if (productSlug) { params.push(productSlug); where.push(`a.product_slug = $${params.length}`); }
  if (status) { params.push(status); where.push(`a.status = $${params.length}`); }
  const { rows } = await db.query(
    `SELECT a.*, o.order_number FROM product_accounts a LEFT JOIN orders o ON o.id = a.order_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY a.status, a.created_at DESC LIMIT 500`,
    params,
  );
  return rows.map(fromRow);
}

// Available / delivered counts per product.
async function stock() {
  const { rows } = await db.query(
    `SELECT product_slug, COUNT(*) FILTER (WHERE status = 'available')::int AS available, COUNT(*) FILTER (WHERE status = 'delivered')::int AS delivered
     FROM product_accounts GROUP BY product_slug`,
  );
  return Object.fromEntries(rows.map(r => [r.product_slug, { available: Number(r.available), delivered: Number(r.delivered) }]));
}

async function addMany(productSlug, entries) {
  return db.withTransaction(async tx => {
    for (const e of entries) {
      await tx.query(
        'INSERT INTO product_accounts (id, product_slug, login, secret, email, email_password, notes) VALUES ($1, $2, $3, $4, $5, $6, $7)',
        [randomUUID(), productSlug, e.login, e.secret, e.email, e.emailPassword, e.notes],
      );
    }
    return entries.length;
  });
}

async function update(id, fields) {
  const { rows } = await db.query(
    `UPDATE product_accounts SET login = $2, secret = $3, email = $4, email_password = $5, notes = $6 WHERE id = $1 AND status = 'available' RETURNING *`,
    [id, fields.login, fields.secret, fields.email, fields.emailPassword, fields.notes],
  );
  return rows[0] ? fromRow(rows[0]) : null;
}

async function remove(id) {
  const { rows } = await db.query("DELETE FROM product_accounts WHERE id = $1 AND status = 'available' RETURNING id", [id]);
  return rows.length > 0;
}

// Accounts delivered to the given orders, grouped by order id.
async function forOrders(orderIds) {
  if (!orderIds.length) return {};
  const { rows } = await db.query(
    "SELECT * FROM product_accounts WHERE order_id = ANY($1::uuid[]) AND status = 'delivered' ORDER BY delivered_at, created_at",
    [orderIds],
  );
  const map = {};
  for (const row of rows) (map[row.order_id] ||= []).push({ productSlug: row.product_slug, login: row.login, secret: row.secret, email: row.email || '', emailPassword: row.email_password || '', notes: row.notes });
  return map;
}

// Gives the order one available account per purchased unit, for products that have accounts in stock.
// Returns { missing, untracked }: units not served because the stock ran out, and units of products
// that have no accounts at all (delivered by hand, like top-ups on the player's own account).
async function assignToOrder(order) {
  const wanted = {};
  for (const item of order.items) {
    const slug = String(item.productId || '').split(':')[0];
    wanted[slug] = (wanted[slug] || 0) + item.quantity;
  }
  return db.withTransaction(async tx => {
    let missing = 0, untracked = 0;
    for (const [slug, quantity] of Object.entries(wanted)) {
      const { rows: tracked } = await tx.query('SELECT COUNT(*)::int AS n FROM product_accounts WHERE product_slug = $1', [slug]);
      if (!Number(tracked[0].n)) { untracked += quantity; continue; }
      const { rows: done } = await tx.query('SELECT COUNT(*)::int AS n FROM product_accounts WHERE product_slug = $1 AND order_id = $2', [slug, order._id]);
      const need = quantity - Number(done[0].n);
      if (need <= 0) continue;
      const { rows: picked } = await tx.query(
        "SELECT id FROM product_accounts WHERE product_slug = $1 AND status = 'available' ORDER BY created_at LIMIT $2 FOR UPDATE",
        [slug, need],
      );
      if (picked.length) {
        await tx.query(
          "UPDATE product_accounts SET status = 'delivered', order_id = $2, delivered_at = NOW() WHERE id = ANY($1::uuid[])",
          [picked.map(p => p.id), order._id],
        );
      }
      missing += need - picked.length;
    }
    return { missing, untracked };
  });
}

module.exports = { list, stock, addMany, update, remove, forOrders, assignToOrder };
