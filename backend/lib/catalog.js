const path = require('path');
const db = require('../config/db');
const Product = require('../models/Product');
const { ApiError } = require('./errors');
const { currencies } = require('./shopOptions');
const discounts = { IONARA10: 0.1, GAMER10: 0.1, VIP20: 0.2, PARRAIN5: 0.05, COINS10: 0.1, BUNDLE3: 0.15, BUNDLE5: 0.25 };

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

function quote(items, currency, promoCode = '', products = current) {
  if (!['TND', 'EUR', 'USD'].includes(currency) || !Array.isArray(items) || !items.length || items.length > 50) throw new ApiError(400, 'INVALID_ORDER');
  const seen = new Set();
  const precision = currency === 'TND' ? 1000 : 100;
  const lines = items.map(item => {
    const product = products.find(p => p.slug === item?.slug);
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
  const code = typeof promoCode === 'string' ? promoCode.trim().toUpperCase() : '';
  const isReferralCode = /^ION-[A-Z0-9]{2,10}-[A-F0-9]{4}$/.test(code);
  if (code && !Object.hasOwn(discounts, code) && !isReferralCode) throw new ApiError(400, 'INVALID_PROMO');
  if ((code === 'BUNDLE3' && totalQty < 3) || (code === 'BUNDLE5' && totalQty < 5)) throw new ApiError(400, 'INVALID_PROMO');
  const rate = isReferralCode ? 0.05 : (discounts[code] || 0);
  const subtotalUnits = lines.reduce((sum, line) => sum + Math.round(line.price * precision) * line.quantity, 0);
  const discountUnits = Math.round(subtotalUnits * rate);
  return { items: lines, currency, promoCode: code, subtotal: subtotalUnits / precision, discount: discountUnits / precision, total: (subtotalUnits - discountUnits) / precision };
}

const REFERRAL_CODE = /^ION-[A-Z0-9]{2,10}-[A-F0-9]{4}$/;
// Prices the order against the current database catalog. A referral code gives its discount only if it
// belongs to an existing account, and never to that account itself.
async function quoteOrder(items, currency, promoCode = '', buyerId = null) {
  if (!currencies().includes(currency)) throw new ApiError(400, 'INVALID_ORDER');
  const code = typeof promoCode === 'string' ? promoCode.trim().toUpperCase() : '';
  if (REFERRAL_CODE.test(code)) {
    const referrer = await require('../models/User').findByReferralCode(code);
    if (!referrer || (buyerId && String(referrer._id) === String(buyerId))) throw new ApiError(400, 'INVALID_PROMO');
  }
  return quote(items, currency, promoCode, await ensureLoaded());
}

module.exports = { products: seed, seed, quote, quoteOrder, getProducts, getProduct, invalidate, ensureLoaded };
