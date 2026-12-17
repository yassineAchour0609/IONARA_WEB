const { randomUUID } = require('crypto');
const db = require('../config/db');

const fromRow = row => ({
  id: row.id,
  productSlug: row.product_slug,
  authorName: row.author_name,
  rating: Number(row.rating),
  comment: row.comment,
  verifiedPurchase: Boolean(row.verified_purchase),
  createdAt: row.created_at,
});

// One review per account and product: posting again replaces the earlier review instead of adding one.
async function create({ productSlug, user, authorName, rating, comment, verifiedPurchase }) {
  const { rows: updated } = await db.query(
    `UPDATE reviews SET author_name = $3, rating = $4, comment = $5, verified_purchase = $6, created_at = NOW()
     WHERE id = (SELECT id FROM reviews WHERE product_slug = $1 AND user_id = $2 ORDER BY created_at DESC LIMIT 1) RETURNING *`,
    [productSlug, user, String(authorName).trim().slice(0, 60), rating, comment, Boolean(verifiedPurchase)],
  );
  if (updated[0]) return fromRow(updated[0]);
  const { rows } = await db.query(
    `INSERT INTO reviews (id, product_slug, user_id, author_name, rating, comment, verified_purchase)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [randomUUID(), productSlug, user, String(authorName).trim().slice(0, 60), rating, comment, Boolean(verifiedPurchase)],
  );
  return fromRow(rows[0]);
}

async function listForProduct(productSlug, limit = 30) {
  const { rows } = await db.query('SELECT * FROM reviews WHERE product_slug = $1 ORDER BY created_at DESC LIMIT $2', [productSlug, limit]);
  return rows.map(fromRow);
}

async function allRatings() {
  const { rows } = await db.query('SELECT product_slug, rating FROM reviews');
  return rows.map(r => ({ productSlug: r.product_slug, rating: Number(r.rating) }));
}

module.exports = { create, listForProduct, allRatings };
