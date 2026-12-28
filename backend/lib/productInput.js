const { ApiError } = require('./errors');
const { MAX_PERCENT } = require('./sale');

const CATEGORIES = ['steam', 'preorder', 'nouveautes', 'passes', 'currencies', 'giftcards'];
const ACCOUNT_FIELDS = ['', 'steamOffline', 'consoleId', 'eaId', 'microsoftEmail', 'riotId', 'giftRecipient'];
const bad = field => new ApiError(400, 'INVALID_PRODUCT', field);

function text(value, field, { min = 0, max = 200, optional = false } = {}) {
  if (value === undefined || value === null) { if (optional) return ''; throw bad(field); }
  if (typeof value !== 'string') throw bad(field);
  const v = value.trim();
  if (v.length < min || v.length > max) throw bad(field);
  return v;
}
function id(value, field) {
  const v = text(value, field, { min: 1, max: 60 });
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(v)) throw bad(field);
  return v;
}
function price(value, field) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 1e6) throw bad(field);
  return Math.round(n * 1000) / 1000;
}
function prices(value, field) {
  if (!value || typeof value !== 'object') throw bad(field);
  return { TND: price(value.TND, field), EUR: price(value.EUR, field), USD: price(value.USD, field) };
}
function image(value) {
  const v = text(value, 'image', { min: 1, max: 500 });
  if (!/^(\/[^\s]*|https:\/\/[^\s]+)$/.test(v)) throw bad('image');
  return v;
}
// Full list of the games on an account or in a pack (for example a shared Steam account), shown and
// searchable on the product page. Blank lines and duplicates are dropped.
const LIBRARY_MAX = 20000;
function library(value) {
  if (!Array.isArray(value)) return [];
  if (value.length > LIBRARY_MAX) throw bad('library');
  const seen = new Set();
  const games = [];
  for (const entry of value) {
    if (typeof entry !== 'string') throw bad('library');
    const title = entry.trim().replace(/\s+/g, ' ');
    if (!title) continue;
    if (title.length > 150) throw bad('library');
    const key = title.toLowerCase();
    if (!seen.has(key)) { seen.add(key); games.push(title); }
  }
  return games;
}
// Covers drawn by the API (GET /api/products/:slug/cover.svg) follow the product's slug.
const AUTO_COVER = /^\/api\/products\/[a-z0-9-]+\/cover\.svg$/;

// Promotion on the product: a percentage off, with or without an end date. A date already past is kept (the sale is over).
function sale(value) {
  if (value === undefined || value === null) return null;
  const percent = Number(value.percent);
  if (!Number.isInteger(percent) || percent < 1 || percent > MAX_PERCENT) throw bad('sale');
  if (value.endsAt === undefined || value.endsAt === null || value.endsAt === '') return { percent };
  const endsAt = new Date(text(value.endsAt, 'sale', { max: 40 }));
  if (Number.isNaN(endsAt.getTime())) throw bad('sale');
  return { percent, endsAt: endsAt.toISOString() };
}

// Validates and normalizes a product sent by the admin panel. Unknown fields are dropped.
function parseProduct(body, { slug: fixedSlug } = {}) {
  if (!body || typeof body !== 'object') throw bad('body');
  const slug = fixedSlug || text(body.slug, 'slug', { min: 2, max: 120 }).toLowerCase();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw bad('slug');
  const category = text(body.category, 'category');
  if (!CATEGORIES.includes(category)) throw bad('category');
  const accountField = text(body.accountField, 'accountField', { optional: true, max: 40 });
  if (!ACCOUNT_FIELDS.includes(accountField)) throw bad('accountField');
  const product = {
    slug,
    title: text(body.title, 'title', { min: 2, max: 160 }),
    image: AUTO_COVER.test(String(body.image || '').trim()) ? `/api/products/${slug}/cover.svg` : image(body.image),
    platform: text(body.platform, 'platform', { min: 1, max: 60 }),
    category,
    featured: Boolean(body.featured),
    inStock: body.inStock !== false,
    active: body.active !== false,
    prices: prices(body.prices, 'prices'),
    keyGames: Array.isArray(body.keyGames) ? body.keyGames.map(g => text(g, 'keyGames', { min: 1, max: 120 })).slice(0, 60) : [],
  };
  const description = text(body.description, 'description', { optional: true, max: 2000 });
  if (description) product.description = description;
  if (accountField) product.accountField = accountField;
  // Always delivered with a code from the stock, also in the categories the admin can serve by hand.
  if (body.codeDelivery) product.codeDelivery = true;
  const promotion = sale(body.sale);
  if (promotion) product.sale = promotion;
  const trailerUrl = text(body.trailerUrl, 'trailerUrl', { optional: true, max: 500 });
  if (trailerUrl) { if (!/^https:\/\/\S+$/.test(trailerUrl)) throw bad('trailerUrl'); product.trailerUrl = trailerUrl; }
  // Warranty of each account sold, in days (0 = none). Left out: the shop's default length applies.
  if (body.warrantyDays !== undefined && body.warrantyDays !== null && body.warrantyDays !== '') {
    const days = Number(body.warrantyDays);
    if (!Number.isInteger(days) || days < 0 || days > 3650) throw bad('warrantyDays');
    product.warrantyDays = days;
  }
  // Sales, ratings and review counts are never typed in: they come from real orders and customer reviews.
  const games = library(body.library);
  if (games.length) product.library = games;
  if (body.position !== undefined) product.position = Math.max(0, Math.min(1e6, Math.round(Number(body.position) || 0)));
  if (Array.isArray(body.plans) && body.plans.length) {
    if (body.plans.length > 40) throw bad('plans');
    product.plans = body.plans.map(pl => ({ id: id(pl?.id, 'plans'), label: text(pl?.label, 'plans', { min: 1, max: 80 }), prices: prices(pl?.prices, 'plans'), ...(pl?.region ? { region: id(pl.region, 'plans') } : {}) }));
    if (new Set(product.plans.map(p => p.id)).size !== product.plans.length) throw bad('plans');
    const defaultPlan = text(body.defaultPlan, 'defaultPlan', { optional: true, max: 60 });
    product.defaultPlan = product.plans.some(p => p.id === defaultPlan) ? defaultPlan : product.plans[0].id;
  }
  if (Array.isArray(body.regions) && body.regions.length) {
    if (body.regions.length > 40) throw bad('regions');
    product.regions = body.regions.map(r => {
      const region = { id: id(r?.id, 'regions'), label: text(r?.label, 'regions', { min: 1, max: 80 }) };
      const flag = text(r?.flag, 'regions', { optional: true, max: 16 });
      if (flag) region.flag = flag;
      return region;
    });
    if (new Set(product.regions.map(r => r.id)).size !== product.regions.length) throw bad('regions');
    const defaultRegion = text(body.defaultRegion, 'defaultRegion', { optional: true, max: 60 });
    product.defaultRegion = product.regions.some(r => r.id === defaultRegion) ? defaultRegion : product.regions[0].id;
  }
  // An amount tied to a region the product no longer has would never be sold.
  if (product.plans?.some(pl => pl.region && !product.regions?.some(r => r.id === pl.region))) throw bad('plans');
  if (body.specs && typeof body.specs === 'object') {
    const spec = s => Object.fromEntries(['os', 'cpu', 'ram', 'gpu', 'storage'].map(k => [k, text(s?.[k], 'specs', { optional: true, max: 120 })]));
    const specs = { min: spec(body.specs.min), rec: spec(body.specs.rec) };
    if ([...Object.values(specs.min), ...Object.values(specs.rec)].some(Boolean)) product.specs = specs;
  }
  return product;
}

module.exports = { parseProduct, CATEGORIES, ACCOUNT_FIELDS, LIBRARY_MAX };
