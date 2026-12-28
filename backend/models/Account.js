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
    planId: row.plan_id,
    region: row.region_id,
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

// Available / delivered counts per product, with the available codes per amount and region ("amount:region").
async function stock() {
  const { rows } = await db.query(
    `SELECT product_slug, plan_id, region_id, COUNT(*) FILTER (WHERE status = 'available')::int AS available, COUNT(*) FILTER (WHERE status = 'delivered')::int AS delivered
     FROM product_accounts GROUP BY product_slug, plan_id, region_id`,
  );
  const map = {};
  for (const r of rows) {
    const entry = map[r.product_slug] ||= { available: 0, delivered: 0 };
    entry.available += Number(r.available);
    entry.delivered += Number(r.delivered);
    if (r.plan_id || r.region_id) (entry.variants ||= {})[`${r.plan_id}:${r.region_id}`] = Number(r.available);
  }
  return map;
}

// Amount and region the codes of a product are for; '' when the product leaves no choice. Null when one is missing or unknown.
function variantOf(product, { planId = '', region = '' } = {}) {
  const plan = product.plans?.length > 1 ? product.plans.find(pl => pl.id === planId) : null;
  if (product.plans?.length > 1 && !plan) return null;
  if (!(product.regions?.length > 1)) return { planId: plan?.id || '', region: '' };
  const regionId = plan?.region || region;
  return product.regions.some(r => r.id === regionId) ? { planId: plan?.id || '', region: regionId } : null;
}

async function addMany(productSlug, entries, { planId = '', region = '' } = {}) {
  return db.withTransaction(async tx => {
    for (const e of entries) {
      await tx.query(
        'INSERT INTO product_accounts (id, product_slug, plan_id, region_id, login, secret, email, email_password, notes) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
        [randomUUID(), productSlug, planId, region, ...sealed(e)],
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

async function setVariant(id, { planId, region }) {
  const { rows } = await db.query("UPDATE product_accounts SET plan_id = $2, region_id = $3 WHERE id = $1 AND status = 'available' RETURNING *", [id, planId, region]);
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
  for (const row of rows) (map[row.order_id] ||= []).push({ productSlug: row.product_slug, planId: row.plan_id, region: row.region_id, ...decrypted(row), warranty: warrantyOf(row) });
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

// Served on the player's own account rather than with an account or code from the stock: top-ups, passes,
// and products asking for the player's ID.
const HAND_DELIVERED_CATEGORIES = ['currencies', 'passes'];
const HAND_DELIVERED_FIELDS = ['consoleId', 'eaId', 'microsoftEmail', 'riotId', 'giftRecipient'];

// What an order line asks for. Its productId is slug[:amount][:region]; with one part only, the product tells which it is.
function parseLine(item, products) {
  const [slug, a = '', b = ''] = String(item.productId || '').split(':');
  const product = products[slug];
  const isRegion = !b && product?.regions?.some(r => r.id === a) && !product.plans?.some(pl => pl.id === a);
  return {
    slug, title: item.title, quantity: item.quantity,
    planId: isRegion ? '' : a, region: isRegion ? a : b,
    needsPlan: product?.plans?.length > 1, needsRegion: product?.regions?.length > 1,
  };
}

// A code recorded for an amount or region only serves that one. One recorded without it serves the products
// that leave no doubt (a single amount, a single region).
const fits = (line, a) => (a.planId === line.planId || (!a.planId && !line.needsPlan))
  && (a.region === line.region || (!a.region && !line.needsRegion));

// Units of each line still to hand over. Accounts delivered before amounts were recorded count for any line of their product.
function withNeeds(lines, delivered) {
  const left = [...delivered];
  const take = (line, match) => {
    while (line.needed > 0) {
      const i = left.findIndex(a => a.productSlug === line.slug && match(a));
      if (i < 0) return;
      left.splice(i, 1);
      line.needed--;
    }
  };
  const result = lines.map(line => ({ ...line, needed: line.quantity }));
  for (const line of result) take(line, a => a.planId === line.planId && a.region === line.region);
  for (const line of result) take(line, a => fits(line, a));
  for (const line of result) take(line, a => !a.planId && !a.region);
  return result;
}

async function productsOf(slugs, q = db) {
  const { rows } = await q.query(
    `SELECT slug, data->>'category' AS category, data->>'accountField' AS account_field, data->'codeDelivery' = 'true'::jsonb AS code_delivery,
       data->'plans' AS plans, data->'regions' AS regions FROM products WHERE slug = ANY($1::text[])`,
    [slugs],
  );
  return Object.fromEntries(rows.map(r => [r.slug, r]));
}

async function countsOf(slugs, q = db) {
  const { rows } = await q.query(
    `SELECT product_slug, plan_id, region_id, COUNT(*)::int AS tracked, COUNT(*) FILTER (WHERE status = 'available')::int AS available
     FROM product_accounts WHERE product_slug = ANY($1::text[]) GROUP BY product_slug, plan_id, region_id`,
    [slugs],
  );
  return rows.map(r => ({ productSlug: r.product_slug, planId: r.plan_id, region: r.region_id, tracked: Number(r.tracked), available: Number(r.available) }));
}

// For an order line: how many accounts are available, and whether the admin serves it by hand. By hand means:
// - a card sold in several regions, as long as no code was ever stocked for the region bought;
// - a product served on the player's own account, as long as no account was ever stocked for it;
// - a product that is no longer in the catalog, since nothing can be stocked for it.
// A product marked "delivered with a code from the stock" is never served by hand.
function supplyOf(line, products, counts) {
  const product = products[line.slug];
  const own = counts.filter(c => c.productSlug === line.slug);
  const available = own.filter(c => fits(line, c)).reduce((n, c) => n + c.available, 0);
  const tracked = own.some(c => !line.needsRegion || (c.region && c.region === line.region));
  const byHand = !product || line.needsRegion || HAND_DELIVERED_CATEGORIES.includes(product.category) || HAND_DELIVERED_FIELDS.includes(product.account_field);
  return { available, manual: !tracked && !product?.code_delivery && byHand };
}

const slugsOf = orders => [...new Set(orders.flatMap(o => o.items.map(i => String(i.productId || '').split(':')[0])))];

// What each order still needs before it can be delivered (admin list), one array per order:
// { slug, planId?, region?, title, needed, available, manual } per line with units left to hand over.
async function pendingFor(orders) {
  const slugs = slugsOf(orders);
  if (!slugs.length) return orders.map(() => []);
  const [products, counts] = await Promise.all([productsOf(slugs), countsOf(slugs)]);
  return orders.map(order => withNeeds(order.items.map(i => parseLine(i, products)), order.deliveredAccounts)
    .filter(line => line.needed > 0)
    .map(line => ({
      slug: line.slug,
      ...(line.needsPlan ? { planId: line.planId } : {}),
      ...(line.needsRegion ? { region: line.region } : {}),
      title: line.title, needed: line.needed, ...supplyOf(line, products, counts),
    })));
}

// Gives the order one available account per purchased unit, of the amount and region bought. Returns
// { missing, manual }: units the stock could not serve, and units the admin serves by hand (see supplyOf).
// `complete`: all or nothing, no account leaves the stock when some are missing.
async function assignToOrder(order, { complete = false } = {}) {
  const defaultWarranty = await settings.warrantyDays();
  return db.withTransaction(async tx => {
    // Two confirmations of the same order at once must not hand over its accounts twice.
    await tx.query('SELECT id FROM orders WHERE id = $1 FOR UPDATE', [order._id]);
    const slugs = slugsOf([order]);
    const products = await productsOf(slugs, tx);
    const counts = await countsOf(slugs, tx);
    const { rows: done } = await tx.query('SELECT product_slug, plan_id, region_id FROM product_accounts WHERE order_id = $1', [order._id]);
    const lines = withNeeds(order.items.map(i => parseLine(i, products)), done.map(r => ({ productSlug: r.product_slug, planId: r.plan_id, region: r.region_id })));
    const picks = [];
    let missing = 0, manual = 0;
    for (const line of lines) {
      if (line.needed <= 0) continue;
      if (supplyOf(line, products, counts).manual) { manual += line.needed; continue; }
      const { rows: picked } = await tx.query(
        `SELECT id FROM product_accounts WHERE product_slug = $1 AND status = 'available' AND id <> ALL($3::uuid[])
           AND (plan_id = $4 OR (plan_id = '' AND NOT $5::boolean)) AND (region_id = $6 OR (region_id = '' AND NOT $7::boolean))
         ORDER BY created_at LIMIT $2 FOR UPDATE`,
        [line.slug, line.needed, picks, line.planId, Boolean(line.needsPlan), line.region, Boolean(line.needsRegion)],
      );
      picks.push(...picked.map(p => p.id));
      missing += line.needed - picked.length;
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

module.exports = { list, reveal, stock, variantOf, addMany, update, setVariant, remove, forOrders, pendingFor, assignToOrder, encryptLegacy };
