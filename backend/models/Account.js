const { randomUUID } = require('crypto');
const db = require('../config/db');
const vault = require('../lib/vault');
const settings = require('../lib/settings');

// Every credential field is encrypted at rest (AES-256-GCM, see lib/vault.js).
const FIELDS = { login: 'login', secret: 'secret', email: 'email', emailPassword: 'email_password', notes: 'notes' };
const seal = (field, value) => vault.encrypt(value || '', 'account.' + field);
const open = (field, value) => vault.decrypt(value || '', 'account.' + field) || '';
const decrypted = row => Object.fromEntries(Object.entries(FIELDS).map(([field, column]) => [field, open(field, row[column])]));
const sealed = fields => Object.keys(FIELDS).map(field => seal(field, fields[field]));

// Warranty length of an account's product: its own one, otherwise the shop's default. Top-ups, passes and gift
// cards are not accounts, so the default does not apply to them. `fallback` is the SQL parameter with the default.
const productWarranty = fallback => `COALESCE((SELECT COALESCE((p.data->>'warrantyDays')::int,
  CASE WHEN p.data->>'category' IN ('currencies', 'passes', 'giftcards') THEN 0 ELSE ${fallback}::int END)
  FROM products p WHERE p.slug = a.product_slug), 0)`;
const effectiveWarranty = fallback => `COALESCE(a.warranty_days, ${productWarranty(fallback)}) AS effective_warranty`;

const DAY_MS = 24 * 60 * 60 * 1000;
function warrantyOf(row) {
  const days = Number(row.effective_warranty) || 0;
  if (!days || row.status !== 'delivered' || !row.delivered_at) return null;
  return { days, endsAt: new Date(new Date(row.delivered_at).getTime() + days * DAY_MS).toISOString() };
}

function fromRow(row) {
  return {
    id: row.id,
    productSlug: row.product_slug,
    ...decrypted(row),
    status: row.status,
    orderNumber: row.order_number || null,
    createdAt: row.created_at,
    deliveredAt: row.delivered_at || null,
    warranty: warrantyOf(row),
  };
}

// Admin list: passwords are never sent in bulk. The admin reveals one account at a time (and it is logged).
function masked(account) {
  const { secret, emailPassword, ...rest } = account;
  return { ...rest, secret: '', emailPassword: '', hasSecret: Boolean(secret), hasEmailPassword: Boolean(emailPassword) };
}

async function list({ productSlug, status } = {}) {
  const where = [], params = [await settings.warrantyDays()];
  if (productSlug) { params.push(productSlug); where.push(`a.product_slug = $${params.length}`); }
  if (status) { params.push(status); where.push(`a.status = $${params.length}`); }
  const { rows } = await db.query(
    `SELECT a.*, o.order_number, ${effectiveWarranty('$1')} FROM product_accounts a LEFT JOIN orders o ON o.id = a.order_id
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
    `SELECT a.*, ${effectiveWarranty('$2')} FROM product_accounts a
     WHERE a.order_id = ANY($1::uuid[]) AND a.status = 'delivered' ORDER BY a.delivered_at, a.created_at`,
    [orderIds, await settings.warrantyDays()],
  );
  const map = {};
  for (const row of rows) (map[row.order_id] ||= []).push({ productSlug: row.product_slug, ...decrypted(row), warranty: warrantyOf(row) });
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

const slugOf = productId => String(productId || '').split(':')[0];
function unitsBySlug(order) {
  const wanted = {};
  for (const item of order.items) wanted[slugOf(item.productId)] = (wanted[slugOf(item.productId)] || 0) + item.quantity;
  return wanted;
}

// Served on the player's own account rather than with an account or code from the stock: top-ups, passes,
// and products asking for the player's ID.
const HAND_DELIVERED_CATEGORIES = ['currencies', 'passes'];
const HAND_DELIVERED_FIELDS = ['consoleId', 'eaId', 'microsoftEmail', 'riotId', 'giftRecipient'];

// For each product: how many accounts are available, and whether the admin serves it by hand. By hand means:
// - a card sold in several regions: stock lines do not say which region they are for, so nobody may receive
//   a code for the wrong one;
// - a product served on the player's own account, as long as no account was ever stocked for it;
// - a product that is no longer in the catalog, since nothing can be stocked for it.
async function supplyOf(slugs, q = db) {
  if (!slugs.length) return {};
  const { rows } = await q.query(
    `SELECT w.slug, p.slug IS NOT NULL AS known, p.data->>'accountField' AS account_field, p.data->>'category' AS category,
       COALESCE(jsonb_array_length(p.data->'regions'), 0) AS regions,
       (SELECT COUNT(*) FROM product_accounts a WHERE a.product_slug = w.slug)::int AS tracked,
       (SELECT COUNT(*) FROM product_accounts a WHERE a.product_slug = w.slug AND a.status = 'available')::int AS available
     FROM unnest($1::text[]) AS w(slug) LEFT JOIN products p ON p.slug = w.slug`,
    [slugs],
  );
  return Object.fromEntries(rows.map(r => {
    const byHand = !Number(r.tracked) && (!r.known || HAND_DELIVERED_CATEGORIES.includes(r.category) || HAND_DELIVERED_FIELDS.includes(r.account_field));
    return [r.slug, { available: Number(r.available), manual: Number(r.regions) > 1 || byHand }];
  }));
}

// What each order still needs before it can be delivered (admin list), one array per order:
// { slug, title, needed, available, manual } per product with units left to hand over.
async function pendingFor(orders) {
  const supply = await supplyOf([...new Set(orders.flatMap(o => Object.keys(unitsBySlug(o))))]);
  return orders.map(order => Object.entries(unitsBySlug(order)).map(([slug, quantity]) => ({
    slug,
    title: order.items.filter(i => slugOf(i.productId) === slug).map(i => i.title).join(', '),
    needed: quantity - order.deliveredAccounts.filter(a => a.productSlug === slug).length,
    ...supply[slug],
  })).filter(line => line.needed > 0));
}

// Gives the order one available account per purchased unit. Returns { missing, manual }: units the stock
// could not serve, and units the admin serves by hand (see supplyOf).
// `complete`: all or nothing, no account leaves the stock when some are missing.
async function assignToOrder(order, { complete = false } = {}) {
  const defaultWarranty = await settings.warrantyDays();
  return db.withTransaction(async tx => {
    // Two confirmations of the same order at once must not hand over its accounts twice.
    await tx.query('SELECT id FROM orders WHERE id = $1 FOR UPDATE', [order._id]);
    const wanted = unitsBySlug(order);
    const supply = await supplyOf(Object.keys(wanted), tx);
    const picks = [];
    let missing = 0, manual = 0;
    for (const [slug, quantity] of Object.entries(wanted)) {
      const { rows: done } = await tx.query('SELECT COUNT(*)::int AS n FROM product_accounts WHERE product_slug = $1 AND order_id = $2', [slug, order._id]);
      const need = quantity - Number(done[0].n);
      if (need <= 0) continue;
      if (supply[slug].manual) { manual += need; continue; }
      const { rows: picked } = await tx.query(
        "SELECT id FROM product_accounts WHERE product_slug = $1 AND status = 'available' ORDER BY created_at LIMIT $2 FOR UPDATE",
        [slug, need],
      );
      picks.push(...picked.map(p => p.id));
      missing += need - picked.length;
    }
    if (picks.length && !(complete && missing)) {
      await tx.query(
        `UPDATE product_accounts a SET status = 'delivered', order_id = $2, delivered_at = NOW(), warranty_days = ${productWarranty('$3')}
         WHERE a.id = ANY($1::uuid[])`,
        [picks, order._id, defaultWarranty],
      );
    }
    return { missing, manual };
  });
}

module.exports = { list, reveal, stock, addMany, update, remove, forOrders, pendingFor, assignToOrder, encryptLegacy };
