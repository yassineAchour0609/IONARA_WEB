const db = require('../config/db');

function fromRow(row) {
  if (!row) return null;
  const data = typeof row.data === 'string' ? JSON.parse(row.data) : row.data;
  return { ...data, slug: row.slug, active: Boolean(row.active), position: Number(row.position) };
}

async function list({ includeHidden = false } = {}) {
  const { rows } = await db.query(
    `SELECT slug, data, position, active FROM products ${includeHidden ? '' : 'WHERE active = TRUE'} ORDER BY position, created_at, slug`,
  );
  return rows.map(fromRow);
}

async function find(slug) {
  const { rows } = await db.query('SELECT slug, data, position, active FROM products WHERE slug = $1', [slug]);
  return fromRow(rows[0]);
}

async function count() {
  const { rows } = await db.query('SELECT COUNT(*)::int AS n FROM products');
  return Number(rows[0].n);
}

function split(product) {
  const { slug, active = true, position = 0, ...data } = product;
  return { slug, active: active !== false, position: Number.isInteger(position) ? position : 0, data };
}

async function create(product) {
  const { slug, active, position, data } = split(product);
  const { rows } = await db.query(
    'INSERT INTO products (slug, data, position, active) VALUES ($1, $2::jsonb, $3, $4) RETURNING slug, data, position, active',
    [slug, JSON.stringify(data), position, active],
  );
  return fromRow(rows[0]);
}

async function update(slug, product) {
  const { active, position, data } = split({ ...product, slug });
  const { rows } = await db.query(
    'UPDATE products SET data = $2::jsonb, position = $3, active = $4, updated_at = NOW() WHERE slug = $1 RETURNING slug, data, position, active',
    [slug, JSON.stringify(data), position, active],
  );
  return fromRow(rows[0]);
}

async function remove(slug) {
  const { rows } = await db.query('DELETE FROM products WHERE slug = $1 RETURNING slug', [slug]);
  if (rows.length) await db.query("DELETE FROM product_accounts WHERE product_slug = $1 AND status = 'available'", [slug]);
  return rows.length > 0;
}

// Inserts the starter catalog the first time the shop runs with an empty products table.
async function seedIfEmpty(seed) {
  if (await count()) return false;
  await db.withTransaction(async tx => {
    for (const [index, product] of seed.entries()) {
      const { slug, active, data } = split(product);
      await tx.query(
        'INSERT INTO products (slug, data, position, active) VALUES ($1, $2::jsonb, $3, $4) ON CONFLICT (slug) DO NOTHING',
        [slug, JSON.stringify(data), (index + 1) * 10, active],
      );
    }
  });
  return true;
}

module.exports = { list, find, count, create, update, remove, seedIfEmpty };
