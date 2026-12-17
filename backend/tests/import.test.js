require('./setup');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
process.env.JWT_SECRET = 'test-only-secret-with-more-than-32-characters';
process.env.CLIENT_URL = 'http://localhost:3000';
process.env.ADMIN_EMAILS = 'boss@example.com';
const db = require('../config/db');
const app = require('../app');
const Product = require('../models/Product');
const { analyze, extractText } = require('../lib/documentImport');
const zlib = require('node:zlib');

let admin;
before(async () => {
  await db.connectDB('pglite://memory');
  admin = request.agent(app);
  await admin.post('/api/auth/register').send({ username: 'Boss', email: 'boss@example.com', password: 'password123' }).expect(201);
  await require('./setup').proveEmail('boss@example.com');
});
after(() => db.closeDB());

const doc = [
  'Compte Steam partagé',
  'Prix : 30 DT / 9 €',
  'Accès hors ligne à toute la bibliothèque, idéal pour découvrir.',
  '',
  'Liste des jeux :',
  '1. Grand Theft Auto V',
  '2. Stardew Valley',
  '- Elden Ring',
  '• 112 Operator',
  '10 Second Ninja X',
  'Stardew Valley',
].join('\n');

test('a document becomes a product draft: title, price, games, highlights and description', () => {
  const { product, report } = analyze(doc, 'steam.txt');
  assert.equal(product.title, 'Compte Steam partagé');
  assert.equal(product.slug, 'compte-steam-partage');
  assert.deepEqual(product.prices, { TND: 30, EUR: 9, USD: null });
  assert.equal(product.platform, 'Steam');
  assert.equal(product.category, 'steam');
  assert.deepEqual(product.library, ['Grand Theft Auto V', 'Stardew Valley', 'Elden Ring', '112 Operator', '10 Second Ninja X']);
  assert.equal(product.keyGames[0], 'Grand Theft Auto V');
  assert.match(product.description, /^Accès hors ligne/);
  assert.match(product.description, /5 jeux sur un compte Steam partagé/);
  assert.equal(product.image, '/api/products/compte-steam-partage/cover.svg');
  assert.equal(report.games, 5);
});

test('tables (CSV) use the title column; JSON lists are read', () => {
  const csv = analyze('id;Nom du jeu;Genre\n1;Hades;Rogue\n2;Celeste;Platform\n3;Terraria;Sandbox\n4;Portal 2;Puzzle', 'jeux.csv');
  assert.deepEqual(csv.product.library, ['Hades', 'Celeste', 'Terraria', 'Portal 2']);
  const json = analyze(JSON.stringify({ title: 'Pack Epic', price: 12, games: [{ title: 'Control' }, 'Alan Wake 2'] }), 'x.json');
  assert.equal(json.product.title, 'Pack Epic');
  assert.equal(json.product.prices.TND, 12);
  assert.deepEqual(json.product.library, ['Control', 'Alan Wake 2']);
});

// Builds a one-file .docx-like zip with a deflated word/document.xml.
function docx(paragraphs) {
  const xml = Buffer.from('<w:document><w:body>' + paragraphs.map(p => `<w:p><w:r><w:t>${p}</w:t></w:r></w:p>`).join('') + '</w:body></w:document>');
  const data = zlib.deflateRawSync(xml);
  const name = Buffer.from('word/document.xml');
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(xml.length, 22); local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(8, 10); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(xml.length, 24); central.writeUInt16LE(name.length, 28); central.writeUInt32LE(0, 42);
  const cdOffset = local.length + name.length + data.length;
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(central.length + name.length, 12); end.writeUInt32LE(cdOffset, 16);
  return Buffer.concat([local, name, data, central, name, end]);
}

test('Word documents are read', async () => {
  const text = await extractText(docx(['Titre : Steam Deluxe', 'Jeux :', 'Hades', 'Celeste &amp; co']), 'deluxe.docx');
  const { product } = analyze(text, 'deluxe.docx');
  assert.equal(product.title, 'Steam Deluxe');
  assert.deepEqual(product.library, ['Hades', 'Celeste & co']);
});

test('admins import a document, save the draft, and the shop shows the game list and its cover', async () => {
  await request(app).post('/api/admin/products/import').send({ fileName: 'a.txt', data: Buffer.from(doc).toString('base64') }).expect(401);
  const res = await admin.post('/api/admin/products/import').send({ fileName: 'steam.txt', data: Buffer.from(doc).toString('base64') }).expect(200);
  assert.equal(res.body.product.library.length, 5);
  assert.equal(await Product.find('compte-steam-partage'), null, 'the draft is not saved');
  await admin.post('/api/admin/products').send(res.body.product).expect(201);

  const list = await request(app).get('/api/products').expect(200);
  const listed = list.body.data.find(p => p.slug === 'compte-steam-partage');
  assert.equal(listed.libraryCount, 5);
  assert.equal(listed.library, undefined, 'the full list is not sent with the catalog');
  assert.equal(listed.rating, undefined, 'no rating without real reviews');
  assert.equal(listed.reviewCount, 0);
  const games = await request(app).get('/api/products/compte-steam-partage/library').expect(200);
  assert.equal(games.body.data.length, 5);
  assert.equal(games.body.data[2].title, 'Elden Ring');
  const cover = await request(app).get('/api/products/compte-steam-partage/cover.svg').expect(200);
  assert.match(cover.headers['content-type'], /image\/svg\+xml/);
  const svg = cover.text || cover.body.toString();
  assert.match(svg, /JEUX INCLUS/);
  assert.doesNotMatch(svg, /<script/i);
  const search = await request(app).get('/api/products/search?q=stardew').expect(200);
  assert.ok(search.body.data.some(p => p.slug === 'compte-steam-partage'), 'games of the list are searchable');

  // Importing the same document again suggests a free address.
  const again = await admin.post('/api/admin/products/import').send({ fileName: 'steam.txt', data: Buffer.from(doc).toString('base64') }).expect(200);
  assert.equal(again.body.product.slug, 'compte-steam-partage-2');
  assert.equal(again.body.product.image, '/api/products/compte-steam-partage-2/cover.svg');
  await admin.post('/api/admin/products/import').send({ fileName: 'x.bin', data: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0]).toString('base64') }).expect(422);
});

test('reviews are only real: no sample reviews, no typed-in ratings', async () => {
  const res = await request(app).get('/api/products/compte-steam-partage/reviews').expect(200);
  assert.deepEqual(res.body.reviews, []);
  assert.equal(res.body.reviewCount, 0);
  const typed = await admin.put('/api/admin/products/compte-steam-partage').send({ ...(await Product.find('compte-steam-partage')), rating: 5, reviewCount: 900, soldCount: 4000 }).expect(200);
  assert.equal(typed.body.product.rating, undefined);
  assert.equal(typed.body.product.soldCount, undefined);
});

test('the demo products and reviews are removed once from an existing shop', async () => {
  const demo = { slug: 'gta-6', title: 'GTA 6', image: '/x.png', platform: 'Steam', category: 'preorder', prices: { TND: 1, EUR: 1, USD: 1 }, keyGames: [] };
  await Product.remove('gta-6');
  await db.query("DELETE FROM settings WHERE key = 'demo_catalog_removed'");
  await Product.create(demo);
  assert.equal(await Product.removeDemoCatalog(), true);
  assert.equal(await Product.find('gta-6'), null);
  assert.ok(await Product.find('compte-steam-partage'), 'real products are kept');
  // Only once: a product created later with the same address stays.
  await Product.create(demo);
  assert.equal(await Product.removeDemoCatalog(), false);
  assert.ok(await Product.find('gta-6'));
});
