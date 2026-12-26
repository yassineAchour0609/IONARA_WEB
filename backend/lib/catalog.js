const path = require('path');
const db = require('../config/db');
const Product = require('../models/Product');
const { ApiError } = require('./errors');
const { currencies } = require('./shopOptions');
const { applySale } = require('./sale');
const { resolvePromo } = require('./promo');

// The catalog lives in the database and is edited from the admin panel. shared/catalog.json only seeds an
// empty database and serves as the fallback while the database is unreachable (catalog-only mode).
// It is empty: the shop sells only the products added from the admin panel. Tests point CATALOG_SEED_FILE
// at a demo catalog.
const seed = require(process.env.CATALOG_SEED_FILE ? path.resolve(process.env.CATALOG_SEED_FILE) : '../../shared/catalog.json');
let current = seed;
let loadedGeneration = -1;
let loading = null;

async function ensureLoaded() {
  if (!db.isConnected()) return current;
  const generation = db.getGeneration();
  if (loadedGeneration === generation) return current;
  loading ||= (async () => {
    await Product.removeDemoCatalog();
    await Product.seedIfEmpty(seed);
    const instagram = require('../../shared/instagram-products.json');
    await Product.addGiftCardRegions(instagram);
    await Product.updatePsnRegions(instagram);
    current = await Product.list();
    loadedGeneration = generation;
  })().finally(() => { loading = null; });
  await loading;
  return current;
}

// Called after every admin change so the storefront and order pricing use the new data immediately.
function invalidate() { loadedGeneration = -1; }

async function getProducts() { return ensureLoaded(); }
async function getProduct(slug) { return (await ensureLoaded()).find(p => p.slug === slug) || null; }

// `promo` is the discount found by resolvePromo: { code, percent, minQuantity? }.
function quote(items, currency, promo = null, products = current) {
  if (!['TND', 'EUR', 'USD'].includes(currency) || !Array.isArray(items) || !items.length || items.length > 50) throw new ApiError(400, 'INVALID_ORDER');
  const seen = new Set();
  const precision = currency === 'TND' ? 1000 : 100;
  const lines = items.map(item => {
    const product = applySale(products.find(p => p.slug === item?.slug));
    const plan = item?.planId ? product?.plans?.find(pl => pl.id === item.planId) : null;
    if (item?.planId && !plan) throw new ApiError(400, 'INVALID_ORDER');
    const region = product?.regions?.length ? product.regions.find(r => r.id === (item?.region ?? product.defaultRegion)) : null;
    if ((item?.region !== undefined || product?.regions?.length) && !region) throw new ApiError(400, 'INVALID_ORDER');
    if (plan?.region && plan.region !== region?.id) throw new ApiError(400, 'INVALID_ORDER');
    const lineKey = [item?.slug, plan?.id, region?.id].filter(Boolean).join(':');
    if (!product || !product.inStock || seen.has(lineKey) || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 10) throw new ApiError(400, 'INVALID_ORDER');
    seen.add(lineKey);
    const price = (plan ? plan.prices : product.prices)[currency];
    // 0 is a free product (giveaways, test product); a missing price means "ask us".
    if (!Number.isFinite(price) || price < 0) throw new ApiError(409, 'PRICE_UNAVAILABLE');
    return { productId: lineKey, title: product.title + (plan || region ? ` (${[plan?.label, region?.label].filter(Boolean).join(' · ')})` : ''), platform: product.platform, price, quantity: item.quantity };
  });
  const totalQty = lines.reduce((sum, l) => sum + l.quantity, 0);
  if (promo?.minQuantity > totalQty) throw new ApiError(400, 'INVALID_PROMO');
  const subtotalUnits = lines.reduce((sum, line) => sum + Math.round(line.price * precision) * line.quantity, 0);
  const discountUnits = Math.round(subtotalUnits * (promo?.percent || 0) / 100);
  return { items: lines, currency, promoCode: promo?.code || '', subtotal: subtotalUnits / precision, discount: discountUnits / precision, total: (subtotalUnits - discountUnits) / precision };
}

// Prices the order against the current database catalog.
async function quoteOrder(items, currency, promoCode = '', buyerId = null) {
  if (!currencies().includes(currency)) throw new ApiError(400, 'INVALID_ORDER');
  return quote(items, currency, await resolvePromo(promoCode, buyerId), await ensureLoaded());
}

module.exports = { products: seed, seed, quote, quoteOrder, getProducts, getProduct, invalidate, ensureLoaded };
