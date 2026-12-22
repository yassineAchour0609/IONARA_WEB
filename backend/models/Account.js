const { randomUUID } = require('crypto');
const db = require('../config/db');
const vault = require('../lib/vault');

// Every credential field is encrypted at rest (AES-256-GCM, see lib/vault.js).
const FIELDS = { login: 'login', secret: 'secret', email: 'email', emailPassword: 'email_password', notes: 'notes' };
const seal = (field, value) => vault.encrypt(value || '', 'account.' + field);
const open = (field, value) => vault.decrypt(value || '', 'account.' + field) || '';
const decrypted = row => Object.fromEntries(Object.entries(FIELDS).map(([field, column]) => [field, open(field, row[column])]));
const sealed = fields => Object.keys(FIELDS).map(field => seal(field, fields[field]));

function fromRow(row) {
  return {
    id: row.id,
    productSlug: row.product_slug,
    ...decrypted(row),
    status: row.status,
    orderNumber: row.order_number || null,
    createdAt: row.created_at,
    deliveredAt: row.delivered_at || null,
  };
}

// Admin list: passwords are never sent in bulk. The admin reveals one account at a time (and it is logged).
function masked(account) {
  const { secret, emailPassword, ...rest } = account;
  return { ...rest, secret: '', emailPassword: '', hasSecret: Boolean(secret), hasEmailPassword: Boolean(emailPassword) };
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
  return rows.map(row => masked(fromRow(row)));
}

// One account with its passwords in clear, for the admin who asked to see it.
async function reveal(id) {
  const { rows } = await db.query('SELECT a.*, o.order_number FROM product_accounts a LEFT JOIN orders o ON o.id = a.order_id WHERE a.id = $1', [id]);
  return rows[0] ? fromRow(rows[0]) : null;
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
        [randomUUID(), productSlug, ...sealed(e)],
      );
    }
    return entries.length;
  });
}

async function update(id, fields) {
  const { rows } = await db.query(
    `UPDATE product_accounts SET login = $2, secret = $3, email = $4, email_password = $5, notes = $6 WHERE id = $1 AND status = 'available' RETURNING *`,
    [id, ...sealed(fields)],
  );
  return rows[0] ? masked(fromRow(rows[0])) : null;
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
  for (const row of rows) (map[row.order_id] ||= []).push({ productSlug: row.product_slug, ...decrypted(row) });
  return map;
}

// Accounts saved before encryption was introduced are encrypted in place at startup.
async function encryptLegacy() {
  const plainCheck = Object.values(FIELDS).map(c => `(${c} <> '' AND ${c} NOT LIKE 'enc:v1:%')`).join(' OR ');
  const { rows } = await db.query(`SELECT * FROM product_accounts WHERE ${plainCheck}`);
  for (const row of rows) {
    await db.query('UPDATE product_accounts SET login = $2, secret = $3, email = $4, email_password = $5, notes = $6 WHERE id = $1', [row.id, ...sealed(decrypted(row))]);
  }
  return rows.length;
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
      // Stock lines do not say which region they are for: a card sold in several regions is never handed
      // over automatically, so nobody receives a code for the wrong region.
      const { rows: multi } = await tx.query("SELECT 1 FROM products WHERE slug = $1 AND jsonb_array_length(data->'regions') > 1", [slug]);
      if (multi.length) { missing += need; continue; }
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

module.exports = { list, reveal, stock, addMany, update, remove, forOrders, assignToOrder, encryptLegacy };
