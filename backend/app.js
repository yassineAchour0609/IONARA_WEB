const express = require('express');
const cors = require('cors');
const db = require('./config/db');
const { rateLimit } = require('express-rate-limit');
const payments = require('./routes/payments');
const settings = require('./lib/settings');
const turnstile = require('./lib/turnstile');
const mailer = require('./lib/mailer');
const discord = require('./lib/discord');
const { asyncRoute } = require('./lib/errors');
const app = express();
const origin = (process.env.CLIENT_URL || 'http://localhost:3000').split(',')[0].trim().replace(/\/+$/, '');
// The site may be opened as localhost or 127.0.0.1 (the dev server listens on 127.0.0.1): both are the same
// local site, so writes from either loopback name are accepted. Any other origin is still refused.
const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];
function allowedOrigins(list) {
  const result = new Set();
  for (const entry of list.split(',').map(e => e.trim().replace(/\/+$/, '')).filter(Boolean)) {
    result.add(entry);
    try {
      const url = new URL(entry);
      if (LOOPBACK.includes(url.hostname)) for (const host of LOOPBACK) result.add(`${url.protocol}//${host}${url.port ? ':' + url.port : ''}`);
    } catch { /* ignore malformed entries */ }
  }
  return result;
}
const origins = allowedOrigins(process.env.CLIENT_URL || 'http://localhost:3000');
app.disable('x-powered-by');
app.use(cors({ origin: (requestOrigin, done) => done(null, !requestOrigin || origins.has(requestOrigin) ? requestOrigin || origin : false), credentials: true }));
const smallJson = express.json({ limit: '32kb' });
const imageJson = express.json({ limit: '6mb' });
const documentJson = express.json({ limit: '16mb' });
const productJson = express.json({ limit: '4mb' });
// Product images and documents are uploaded as base64 from the admin panel, and products can carry a long
// game list; every other request stays small.
function bodyParser(req) {
  if (req.method === 'POST' && req.path === '/api/admin/images') return imageJson;
  if (req.method === 'POST' && req.path === '/api/admin/products/import') return documentJson;
  if (['POST', 'PUT'].includes(req.method) && /^\/api\/admin\/products(\/[^/]+)?$/.test(req.path)) return productJson;
  return smallJson;
}
app.use((req, res, next) => bodyParser(req)(req, res, next));
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers.origin && !origins.has(req.headers.origin)) return res.status(403).json({ code: 'FORBIDDEN' });
  next();
});
app.get('/api/health', (req, res) => res.status(db.isConnected() ? 200 : 503).json({ status: db.isConnected() ? 'online' : 'unavailable', database: db.isConnected() ? 'connected' : 'disconnected', engine: db.getEngineName() }));
app.get('/api/config', asyncRoute(async (req, res) => res.json({ googleClientId: await settings.get('googleClientId'), discordEnabled: Boolean(await discord.credentials()), turnstileSiteKey: await turnstile.siteKey(), passwordReset: await mailer.enabled(), contactEmail: process.env.CONTACT_EMAIL || 'IonaraShop@outlook.fr', whatsapp: /^216[2459]\d{7}$/.test(process.env.WHATSAPP_NUMBER || '') ? process.env.WHATSAPP_NUMBER : '21627031500', instagram: /^https:\/\/(www\.)?instagram\.com\/[A-Za-z0-9._-]+\/?$/.test(process.env.INSTAGRAM_URL || '') ? process.env.INSTAGRAM_URL : 'https://www.instagram.com/ionara_shop/' })));
app.get('/api/payments/config', payments.paymentConfig);
app.use('/api/products', require('./routes/products'));
app.use('/api', rateLimit({ windowMs: 60 * 1000, limit: 120, standardHeaders: 'draft-7', legacyHeaders: false, message: { code: 'RATE_LIMITED' } }));
app.use('/api', (req, res, next) => db.isConnected() ? next() : res.status(503).json({ code: 'SERVICE_UNAVAILABLE' }));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/orders', require('./routes/orders'));
app.use('/api/payments', payments.router);
app.use('/api/admin', require('./routes/admin'));
app.get('/api/images/:id', asyncRoute(async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(404).json({ code: 'NOT_FOUND' });
  const { rows } = await db.query('SELECT mime, data FROM images WHERE id = $1', [req.params.id]);
  if (!rows[0]) return res.status(404).json({ code: 'NOT_FOUND' });
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.type(rows[0].mime).send(Buffer.from(rows[0].data));
}));
app.use((req, res) => res.status(404).json({ code: 'NOT_FOUND' }));
app.use((err, req, res, next) => {
  if (err.code === '23505') return res.status(409).json({ code: 'EMAIL_EXISTS' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ code: 'INVALID_ORDER' });
  if (err.type === 'entity.too.large') return res.status(413).json({ code: 'INVALID_ORDER' });
  res.status(err.status || 500).json({ code: err.status ? err.code : 'SERVICE_UNAVAILABLE', ...(err.status && err.field ? { field: err.field } : {}) });
});
module.exports = app;
