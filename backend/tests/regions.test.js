require('./setup');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const db = require('../config/db');
const Product = require('../models/Product');
const Account = require('../models/Account');
const catalog = require('../lib/catalog');
const { parseProduct } = require('../lib/productInput');
const cards = require('../../shared/instagram-products.json').filter(p => p.category === 'giftcards');
const bare = slug => { const { regions, defaultRegion, ...card } = parseProduct(cards.find(c => c.slug === slug)); return { ...card, plans: card.plans.map(({ region, ...pl }) => pl) }; };

before(async () => { await db.connectDB('pglite://memory'); });
after(async () => { await db.closeDB(); });

test('existing gift cards get their regions once and admin choices are kept', async () => {
  await db.query("DELETE FROM settings WHERE key = 'gift_card_regions_added'");
  await Product.create(bare('carte-psn'));
  const own = [{ id: 'tr', label: 'Turquie', flag: '🇹🇷' }];
  await Product.create({ ...bare('carte-steam'), regions: own, defaultRegion: 'tr' });
  assert.equal(await Product.addGiftCardRegions(cards), true);
  const psn = await Product.find('carte-psn');
  assert.deepEqual(psn.regions.map(r => r.id), ['fr', 'us', 'sa', 'ae']);
  assert.equal(psn.defaultRegion, 'fr');
  assert.equal(psn.plans.length, 4);
  assert.deepEqual((await Product.find('carte-steam')).regions, own);
  // Regions removed later from the admin panel do not come back.
  await Product.update('carte-psn', bare('carte-psn'));
  assert.equal(await Product.addGiftCardRegions(cards), false);
  assert.equal((await Product.find('carte-psn')).regions, undefined);
});

test('the PSN card moves once from its five euro regions to the four sold ones, keeping its prices', async () => {
  const old = { ...bare('carte-psn'), title: 'Carte PSN (EUR)', defaultRegion: 'fr', regions: ['fr', 'de', 'it', 'es', 'be'].map(id => ({ id, label: id })) };
  old.plans = old.plans.map(({ region, ...pl }) => ({ ...pl, prices: { ...pl.prices, TND: pl.prices.TND + 1 } }));
  await Product.update('carte-psn', old);
  await db.query("DELETE FROM settings WHERE key = 'psn_card_regions_v2'");
  assert.equal(await Product.updatePsnRegions(cards), true);
  const psn = await Product.find('carte-psn');
  assert.equal(psn.title, 'Carte PSN');
  assert.deepEqual(psn.regions.map(r => r.id), ['fr', 'us', 'sa', 'ae']);
  assert.deepEqual(psn.plans.map(pl => [pl.region, pl.prices.TND]), [['fr', 41], ['fr', 81], ['fr', 196], ['fr', 391]]);
  assert.equal(await Product.updatePsnRegions(cards), false);
});

test('an amount tied to a region is refused for another region, and must name a region of the product', () => {
  const list = cards.map(c => parseProduct({ ...c }));
  assert.throws(() => catalog.quote([{ slug: 'carte-psn', planId: '20', region: 'us', quantity: 1 }], 'TND', '', list), { code: 'INVALID_ORDER' });
  assert.throws(() => catalog.quote([{ slug: 'carte-psn', region: 'us', quantity: 1 }], 'TND', '', list), { code: 'PRICE_UNAVAILABLE' });
  const psn = cards.find(c => c.slug === 'carte-psn');
  assert.throws(() => parseProduct({ ...psn, regions: psn.regions.slice(1) }), { code: 'INVALID_PRODUCT' });
});

test('the chosen region is written on the order line', () => {
  const { items } = catalog.quote([{ slug: 'carte-psn', planId: '20', region: 'fr', quantity: 1 }], 'TND', '', cards.map(c => parseProduct({ ...c })));
  assert.equal(items[0].title, 'Carte PSN (20 € · France)');
  assert.equal(items[0].price, 80);
});

test('codes in stock are not handed over automatically when a card has several regions', async () => {
  const order = { _id: randomUUID(), items: [{ productId: 'carte-psn:20:fr', quantity: 1 }] };
  await Product.update('carte-psn', parseProduct(cards.find(c => c.slug === 'carte-psn')));
  await Account.addMany('carte-psn', [{ login: 'CODE-FR', secret: '', email: '', emailPassword: '', notes: '' }]);
  assert.deepEqual(await Account.assignToOrder(order), { missing: 1, untracked: 0 });
  assert.equal((await Account.stock())['carte-psn'].available, 1);
});
