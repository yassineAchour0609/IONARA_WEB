const router = require('express').Router();
const db = require('../config/db');
const { getProducts, getProduct } = require('../lib/catalog');
const { searchProducts } = require('../lib/search');
const { applySale } = require('../lib/sale');
const Order = require('../models/Order');
const Review = require('../models/Review');
const { protect } = require('../middleware/auth');
const { ApiError, asyncRoute } = require('../lib/errors');

const { coverSvg } = require('../lib/cover');
const { rateLimit } = require('express-rate-limit');
// Reviews: a few per hour per visitor (and one per account and product, see models/Review.js).
const reviewLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false, message: { code: 'RATE_LIMITED' } });
const Product = require('../models/Product');

// Public view of a product: the full game list is served on its own (GET /:slug/library) to keep the
// catalog light, and only its size travels with the product.
function publicView(p) {
  const { library, ...rest } = applySale(p);
  return Array.isArray(library) && library.length ? { ...rest, libraryCount: library.length } : rest;
}

// Sales, rating and review count come only from confirmed orders and real customer reviews.
async function enrichProducts(list) {
  const plain = list.map(publicView);
  if (!db.isConnected()) return plain;
  try {
    const [confirmedItems, dbReviews] = await Promise.all([Order.confirmedItems(), Review.allRatings()]);
    const soldMap = {};
    for (const item of confirmedItems) {
      const baseSlug = String(item.productId || '').split(':')[0];
      soldMap[baseSlug] = (soldMap[baseSlug] || 0) + (item.quantity || 1);
    }
    const reviewMap = {};
    for (const rev of dbReviews) (reviewMap[rev.productSlug] ||= []).push(rev.rating);
    return plain.map(p => {
      const { soldCount, rating, reviewCount, ...rest } = p;
      const sold = soldMap[p.slug] || 0;
      const ratings = reviewMap[p.slug] || [];
      const result = { ...rest, confirmedSold: sold, reviewCount: ratings.length };
      if (sold) result.soldCount = sold;
      if (ratings.length) result.rating = Number((ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1));
      return result;
    });
  } catch {
    return plain.map(({ soldCount, rating, reviewCount, ...rest }) => rest);
  }
}

router.get('/', asyncRoute(async (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.toLowerCase() : '';
  const products = await getProducts();
  const filtered = products.filter(p => (!req.query.category || req.query.category === 'all' || p.category === req.query.category) && (p.title + ' ' + p.platform).toLowerCase().includes(search));
  const data = await enrichProducts(filtered);
  res.json({ data });
}));

// Live search for the header: a few best matches plus the total number of matches.
router.get('/search', asyncRoute(async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 80) : '';
  const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 5, 1), 10);
  const { data, total } = searchProducts(await getProducts(), q, limit);
  // Only what the results list shows, to keep the response small while typing.
  const slim = data.map(p => applySale(p)).map(p => ({ slug: p.slug, title: p.title, image: p.image, platform: p.platform, category: p.category, inStock: p.inStock, featured: p.featured, prices: p.prices, plans: (p.plans || []).map(pl => ({ id: pl.id, label: pl.label, prices: pl.prices })) }));
  res.json({ data: slim, total });
}));

router.get('/:slug/reviews', asyncRoute(async (req, res) => {
  const product = await getProduct(req.params.slug);
  if (!product) return res.status(404).json({ code: 'NOT_FOUND' });
  const enriched = (await enrichProducts([product]))[0];
  let customReviews = [];
  if (db.isConnected()) {
    const docs = await Review.listForProduct(product.slug, 30);
    customReviews = docs.map(d => ({
      id: d.id,
      authorName: d.authorName,
      rating: d.rating,
      comment: d.comment,
      verifiedPurchase: Boolean(d.verifiedPurchase),
      createdAt: d.createdAt,
    }));
  }
  res.json({
    reviews: customReviews,
    rating: enriched.rating,
    reviewCount: enriched.reviewCount,
    soldCount: enriched.soldCount,
  });
}));

router.post('/:slug/reviews', reviewLimiter, protect, asyncRoute(async (req, res) => {
  const product = await getProduct(req.params.slug);
  if (!product) throw new ApiError(404, 'NOT_FOUND');
  const rating = Number(req.body.rating);
  const comment = typeof req.body.comment === 'string' ? req.body.comment.trim() : '';
  if (!Number.isInteger(rating) || rating < 1 || rating > 5 || comment.length < 3 || comment.length > 500) {
    throw new ApiError(400, 'INVALID_ORDER');
  }
  const hasOrder = await Order.userBoughtProduct(req.user._id, product.slug);
  const created = await Review.create({
    productSlug: product.slug,
    user: req.user._id,
    authorName: req.user.username,
    rating,
    comment,
    verifiedPurchase: Boolean(hasOrder),
  });
  const enriched = (await enrichProducts([product]))[0];
  res.status(201).json({
    review: {
      id: created.id,
      authorName: created.authorName,
      rating: created.rating,
      comment: created.comment,
      verifiedPurchase: created.verifiedPurchase,
      createdAt: created.createdAt,
    },
    rating: enriched.rating,
    reviewCount: enriched.reviewCount,
    soldCount: enriched.soldCount,
  });
}));

// Full list of the games included with a product (shared account, pack), sorted for display.
router.get('/:slug/library', asyncRoute(async (req, res) => {
  const product = await getProduct(req.params.slug);
  if (!product) return res.status(404).json({ code: 'NOT_FOUND' });
  const games = Array.isArray(product.library) ? product.library : [];
  res.setHeader('Cache-Control', 'public, max-age=60');
  res.json({ data: games.map((title, i) => ({ id: i + 1, title })), highlights: product.keyGames || [] });
}));

// Cover drawn from the product itself (title, platform, number of games), used by imported products.
router.get('/:slug/cover.svg', asyncRoute(async (req, res) => {
  const product = (db.isConnected() ? await Product.find(req.params.slug) : null) || await getProduct(req.params.slug);
  if (!product) return res.status(404).json({ code: 'NOT_FOUND' });
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
  res.type('image/svg+xml').send(coverSvg(product));
}));

router.get('/:slug', asyncRoute(async (req, res) => {
  const product = await getProduct(req.params.slug);
  if (!product) return res.status(404).json({ code: 'NOT_FOUND' });
  const enriched = (await enrichProducts([product]))[0];
  res.json({ data: enriched });
}));

module.exports = router;
