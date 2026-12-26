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

// One review per account and product (unique index): posting again replaces the earlier review.
async function create({ productSlug, user, authorName, rating, comment, verifiedPurchase }) {
  const { rows } = await db.query(
    `INSERT INTO reviews (id, product_slug, user_id, author_name, rating, comment, verified_purchase)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (product_slug, user_id) DO UPDATE SET author_name = EXCLUDED.author_name, rating = EXCLUDED.rating,
       comment = EXCLUDED.comment, verified_purchase = EXCLUDED.verified_purchase, created_at = NOW()
     RETURNING *`,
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

// Among the given products, those this account has already reviewed.
async function reviewedSlugs(userId, slugs) {
  const { rows } = await db.query('SELECT product_slug FROM reviews WHERE user_id = $1 AND product_slug = ANY($2::text[])', [userId, slugs]);
  return rows.map(r => r.product_slug);
}

module.exports = { create, reviewedSlugs, listForProduct, allRatings };
