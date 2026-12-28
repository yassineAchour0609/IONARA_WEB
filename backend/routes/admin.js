const router = require('express').Router();
const { randomUUID } = require('crypto');
const db = require('../config/db');
const Product = require('../models/Product');
const Account = require('../models/Account');
const User = require('../models/User');
const PromoCode = require('../models/PromoCode');
const catalog = require('../lib/catalog');
const settings = require('../lib/settings');
const promo = require('../lib/promo');
const mailer = require('../lib/mailer');
const { DELAY_CHOICES } = require('../lib/reviewRequests');
const { isTronAddress } = require('../lib/payments/trc20');
const { parseProduct } = require('../lib/productInput');
const { extractText, analyze } = require('../lib/documentImport');
const { coverSvg } = require('../lib/cover');
const { requireAdmin } = require('../middleware/auth');
const { ApiError, asyncRoute } = require('../lib/errors');
const audit = require('../lib/audit');

router.use(requireAdmin);

// ---- Products ----
router.get('/products', asyncRoute(async (req, res) => {
  await catalog.ensureLoaded();
  const [products, stock] = await Promise.all([Product.list({ includeHidden: true }), Account.stock()]);
  res.json({ products: products.map(p => ({ ...p, accountStock: stock[p.slug] || { available: 0, delivered: 0 } })) });
}));

router.post('/products', asyncRoute(async (req, res) => {
  await catalog.ensureLoaded();
  const product = parseProduct(req.body);
  if (await Product.find(product.slug)) throw new ApiError(409, 'SLUG_EXISTS');
  if (product.position === undefined) {
    const { rows } = await db.query('SELECT COALESCE(MAX(position), 0)::int AS m FROM products');
    product.position = Number(rows[0].m) + 10;
  }
  const created = await Product.create(product);
  catalog.invalidate();
  await audit.record(req, 'product.create', product.slug);
  res.status(201).json({ product: created });
}));

// Reads a document (Word, PDF, Excel, CSV, text, JSON…) and returns a product draft for the admin to review.
// Nothing is saved here: the draft opens in the product form.
router.post('/products/import', asyncRoute(async (req, res) => {
  const fileName = typeof req.body.fileName === 'string' ? req.body.fileName.slice(0, 200) : '';
  const data = typeof req.body.data === 'string' && /^[A-Za-z0-9+/=\s]+$/.test(req.body.data) ? Buffer.from(req.body.data, 'base64') : null;
  if (!data || data.length < 2 || data.length > 12 * 1024 * 1024) throw new ApiError(400, 'INVALID_DOCUMENT');
  let text;
  try { text = await extractText(data, fileName); } catch { throw new ApiError(422, 'INVALID_DOCUMENT'); }
  const { product, report } = analyze(text, fileName);
  if (!report.games && !report.titleFound) throw new ApiError(422, 'EMPTY_DOCUMENT');
  // A product with this address already exists: suggest a free one.
  await catalog.ensureLoaded();
  const base = product.slug;
  for (let n = 2; await Product.find(product.slug) && n < 100; n++) product.slug = `${base}-${n}`.slice(0, 120);
  if (product.image.endsWith('/cover.svg')) product.image = `/api/products/${product.slug}/cover.svg`;
  res.json({ product, report });
}));

// Cover preview for a product that is not saved yet (imported draft).
router.post('/products/cover-preview', asyncRoute(async (req, res) => {
  const b = req.body || {};
  const str = (v, max) => typeof v === 'string' ? v.slice(0, max) : '';
  const svg = coverSvg({ title: str(b.title, 160), platform: str(b.platform, 60), libraryCount: Math.max(0, Math.min(1e6, Number(b.count) || 0)), keyGames: Array.isArray(b.keyGames) ? b.keyGames.slice(0, 14).map(g => str(g, 150)) : [] });
  res.json({ dataUrl: 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64') });
}));

router.put('/products/:slug', asyncRoute(async (req, res) => {
  const existing = await Product.find(req.params.slug);
  if (!existing) throw new ApiError(404, 'NOT_FOUND');
  const product = parseProduct(req.body, { slug: existing.slug });
  if (product.position === undefined) product.position = existing.position;
  const updated = await Product.update(existing.slug, product);
  catalog.invalidate();
  await audit.record(req, 'product.update', existing.slug);
  res.json({ product: updated });
}));

router.delete('/products/:slug', asyncRoute(async (req, res) => {
  if (!await Product.remove(req.params.slug)) throw new ApiError(404, 'NOT_FOUND');
  catalog.invalidate();
  await audit.record(req, 'product.delete', req.params.slug);
  res.json({ success: true });
}));

// ---- Promo codes ----
function promoFields(body) {
  const invalid = field => new ApiError(400, 'INVALID_PROMO_FIELDS', field);
  const percent = Number(body?.percent);
  if (!Number.isInteger(percent) || percent < 1 || percent > 90) throw invalid('percent');
  const empty = v => v === undefined || v === null || v === '';
  let endsAt = null;
  if (!empty(body.endsAt)) {
    const date = new Date(typeof body.endsAt === 'string' ? body.endsAt : NaN);
    if (Number.isNaN(date.getTime())) throw invalid('endsAt');
    endsAt = date.toISOString();
  }
  const maxUses = empty(body.maxUses) ? null : Number(body.maxUses);
  if (maxUses !== null && (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 1e6)) throw invalid('maxUses');
  return { percent, endsAt, maxUses, active: body.active !== false };
}
const promoSummary = p => JSON.stringify({ percent: p.percent, endsAt: p.endsAt, maxUses: p.maxUses, active: p.active });

router.get('/promo-codes', asyncRoute(async (req, res) => res.json({ promoCodes: await PromoCode.list() })));

router.post('/promo-codes', asyncRoute(async (req, res) => {
  const code = promo.normalize(req.body.code);
  if (!/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(code) || promo.isReserved(code)) throw new ApiError(400, 'INVALID_PROMO_FIELDS', 'code');
  const created = await PromoCode.create({ code, ...promoFields(req.body) });
  if (!created) throw new ApiError(409, 'PROMO_EXISTS');
  await audit.record(req, 'promo.create', code, promoSummary(created));
  res.status(201).json({ promoCode: created });
}));

router.put('/promo-codes/:code', asyncRoute(async (req, res) => {
  const updated = await PromoCode.update(promo.normalize(req.params.code), promoFields(req.body));
  if (!updated) throw new ApiError(404, 'NOT_FOUND');
  await audit.record(req, 'promo.update', updated.code, promoSummary(updated));
  res.json({ promoCode: updated });
}));

router.delete('/promo-codes/:code', asyncRoute(async (req, res) => {
  const code = promo.normalize(req.params.code);
  if (!await PromoCode.remove(code)) throw new ApiError(404, 'NOT_FOUND');
  await audit.record(req, 'promo.delete', code);
  res.json({ success: true });
}));

// ---- Images (stored in the database so they survive rebuilds and redeploys) ----
const IMAGE_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' };
router.post('/images', asyncRoute(async (req, res) => {
  const match = typeof req.body.dataUrl === 'string' && /^data:(image\/[a-z+]+);base64,([A-Za-z0-9+/=]+)$/.exec(req.body.dataUrl);
  if (!match || !IMAGE_TYPES[match[1]]) throw new ApiError(400, 'INVALID_IMAGE');
  const data = Buffer.from(match[2], 'base64');
  if (!data.length || data.length > 4 * 1024 * 1024) throw new ApiError(413, 'INVALID_IMAGE');
  const id = randomUUID();
  await db.query('INSERT INTO images (id, mime, data) VALUES ($1, $2, $3)', [id, match[1], data]);
  res.status(201).json({ url: `/api/images/${id}` });
}));

// ---- Game accounts / codes in stock ----
function accountFields(body) {
  const login = typeof body?.login === 'string' ? body.login.trim() : '';
  const secret = typeof body?.secret === 'string' ? body.secret.trim() : '';
  const email = typeof body?.email === 'string' ? body.email.trim() : '';
  const emailPassword = typeof body?.emailPassword === 'string' ? body.emailPassword.trim() : '';
  const notes = typeof body?.notes === 'string' ? body.notes.trim() : '';
  if (!login || login.length > 255 || secret.length > 500 || email.length > 255 || emailPassword.length > 500 || notes.length > 500) throw new ApiError(400, 'INVALID_ACCOUNT');
  return { login, secret, email, emailPassword, notes };
}

// Products sold in several amounts or regions: the codes must say which one they are for.
function accountVariant(product, body) {
  const pick = v => typeof v === 'string' ? v : '';
  const variant = Account.variantOf(product, { planId: pick(body?.planId), region: pick(body?.region) });
  if (!variant) throw new ApiError(400, 'ACCOUNT_VARIANT_REQUIRED');
  return variant;
}

router.get('/accounts', asyncRoute(async (req, res) => {
  const productSlug = typeof req.query.product === 'string' ? req.query.product : '';
  const status = ['available', 'delivered'].includes(req.query.status) ? req.query.status : '';
  res.json({ accounts: await Account.list({ productSlug, status }), stock: await Account.stock() });
}));

router.post('/accounts', asyncRoute(async (req, res) => {
  const productSlug = typeof req.body.productSlug === 'string' ? req.body.productSlug : '';
  const product = await Product.find(productSlug);
  if (!product) throw new ApiError(404, 'NOT_FOUND');
  const variant = accountVariant(product, req.body);
  const entries = Array.isArray(req.body.accounts) ? req.body.accounts : [];
  if (!entries.length || entries.length > 500) throw new ApiError(400, 'INVALID_ACCOUNT');
  const added = await Account.addMany(productSlug, entries.map(accountFields), variant);
  await audit.record(req, 'accounts.add', productSlug, [`${added} account(s)`, variant.planId, variant.region].filter(Boolean).join(' · '));
  res.status(201).json({ added, stock: await Account.stock() });
}));

// Shows the passwords of one account. Every reveal is recorded in the audit log.
router.post('/accounts/:id/reveal', asyncRoute(async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) throw new ApiError(404, 'NOT_FOUND');
  const account = await Account.reveal(req.params.id);
  if (!account) throw new ApiError(404, 'NOT_FOUND');
  await audit.record(req, 'accounts.reveal', req.params.id, account.productSlug);
  res.json({ secret: account.secret, emailPassword: account.emailPassword });
}));

router.put('/accounts/:id', asyncRoute(async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) throw new ApiError(404, 'NOT_FOUND');
  const account = await Account.update(req.params.id, accountFields(req.body));
  if (!account) throw new ApiError(404, 'NOT_FOUND');
  await audit.record(req, 'accounts.update', req.params.id, account.productSlug);
  res.json({ account });
}));

// Says which amount / region a code in stock is for (codes added before this was recorded).
router.patch('/accounts/:id', asyncRoute(async (req, res) => {
  const existing = /^[0-9a-f-]{36}$/i.test(req.params.id) ? await Account.reveal(req.params.id) : null;
  const product = existing && await Product.find(existing.productSlug);
  if (!product) throw new ApiError(404, 'NOT_FOUND');
  const variant = accountVariant(product, req.body);
  const account = await Account.setVariant(existing.id, variant);
  if (!account) throw new ApiError(404, 'NOT_FOUND');
  await audit.record(req, 'accounts.update', existing.id, [existing.productSlug, variant.planId, variant.region].filter(Boolean).join(' · '));
  res.json({ account, stock: await Account.stock() });
}));

router.delete('/accounts/:id', asyncRoute(async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id) || !await Account.remove(req.params.id)) throw new ApiError(404, 'NOT_FOUND');
  await audit.record(req, 'accounts.delete', req.params.id);
  res.json({ success: true, stock: await Account.stock() });
}));

// ---- Customers ----
router.get('/users', asyncRoute(async (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
  res.json({ users: await User.listForAdmin(search) });
}));

router.patch('/users/:id', asyncRoute(async (req, res) => {
  if (!['customer', 'admin'].includes(req.body.role) || !/^[0-9a-f-]{36}$/i.test(req.params.id)) throw new ApiError(400, 'INVALID_ROLE');
  if (req.params.id === String(req.user._id) && req.body.role !== 'admin') throw new ApiError(400, 'INVALID_ROLE');
  const user = await User.setRoleById(req.params.id, req.body.role);
  if (!user) throw new ApiError(404, 'NOT_FOUND');
  await audit.record(req, 'user.role', user.email, req.body.role);
  res.json({ success: true });
}));

// ---- Settings ----
router.get('/settings', asyncRoute(async (req, res) => res.json({ settings: await settings.describe() })));

// Only the fields sent are changed. Secrets (API keys) are never sent back; an empty string clears a value.
const SETTING_RULES = {
  googleClientId: [v => /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/i.test(v), 'INVALID_GOOGLE_CLIENT_ID'],
  trc20Address: [v => isTronAddress(v), 'INVALID_TRC20_ADDRESS'],
  trongridApiKey: [v => /^[A-Za-z0-9-]{20,80}$/.test(v), 'INVALID_SETTING'],
  konnectApiKey: [v => /^[A-Za-z0-9:_-]{10,200}$/.test(v), 'INVALID_SETTING'],
  konnectWalletId: [v => /^[A-Za-z0-9]{10,64}$/.test(v), 'INVALID_SETTING'],
  konnectEnv: [v => ['sandbox', 'production'].includes(v), 'INVALID_SETTING'],
  discordClientId: [v => /^\d{15,25}$/.test(v), 'INVALID_SETTING'],
  discordClientSecret: [v => /^[A-Za-z0-9_-]{20,100}$/.test(v), 'INVALID_SETTING'],
  turnstileSiteKey: [v => /^[0-9a-zA-Z_-]{10,100}$/.test(v), 'INVALID_SETTING'],
  turnstileSecretKey: [v => /^[0-9a-zA-Z_-]{10,100}$/.test(v), 'INVALID_SETTING'],
  smtpHost: [v => /^[a-z0-9.-]{3,253}$/i.test(v), 'INVALID_SETTING'],
  smtpPort: [v => /^\d{2,5}$/.test(v) && Number(v) <= 65535, 'INVALID_SETTING'],
  smtpUser: [v => v.length <= 254 && !/[\r\n]/.test(v), 'INVALID_SETTING'],
  smtpPass: [v => v.length <= 254 && !/[\r\n]/.test(v), 'INVALID_SETTING'],
  smtpFrom: [v => v.length <= 254 && !/[\r\n]/.test(v) && /[^\s@<]+@[^\s@>]+\.[^\s@>]+/.test(v), 'INVALID_SETTING'],
  warrantyDays: [v => /^\d{1,4}$/.test(v) && Number(v) <= 3650, 'INVALID_SETTING'],
  reviewRequestDays: [v => DELAY_CHOICES.includes(v), 'INVALID_SETTING'],
};
router.put('/settings', asyncRoute(async (req, res) => {
  const updates = [];
  for (const [name, [valid, code]] of Object.entries(SETTING_RULES)) {
    if (req.body[name] === undefined) continue;
    const value = typeof req.body[name] === 'string' ? req.body[name].trim() : '';
    if (value && !valid(value)) throw new ApiError(400, code);
    updates.push([name, value]);
  }
  for (const [name, value] of updates) await settings.set(name, value);
  if (updates.length) await audit.record(req, 'settings.update', '', updates.map(([name]) => name).join(', '));
  res.json({ settings: await settings.describe() });
}));

// Sends a test e-mail to the signed-in admin so the SMTP settings can be checked.
router.post('/settings/test-email', asyncRoute(async (req, res) => {
  if (!await mailer.enabled()) throw new ApiError(400, 'RESET_UNAVAILABLE');
  try {
    await mailer.send({ to: req.user.email, subject: 'IONARA — e-mail test', text: 'SMTP OK. Password reset e-mails can be sent.', html: '<p>SMTP OK. Password reset e-mails can be sent.</p>' });
  } catch (err) {
    console.error('Test e-mail failed:', err.message);
    throw new ApiError(502, 'EMAIL_FAILED');
  }
  res.json({ success: true, to: req.user.email });
}));

// ---- Audit log ----
router.get('/audit', asyncRoute(async (req, res) => res.json({ entries: await audit.list(300) })));

module.exports = router;
