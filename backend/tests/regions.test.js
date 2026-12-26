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
  assert.equal(psn.plans.length, 16);
  assert.deepEqual((await Product.find('carte-steam')).regions, own);
  // Regions removed later from the admin panel do not come back.
  await Product.update('carte-psn', bare('carte-psn'));
  assert.equal(await Product.addGiftCardRegions(cards), false);
  assert.equal((await Product.find('carte-psn')).regions, undefined);
});

test('the PSN card moves once from its five euro regions to the four sold ones, keeping its prices', async () => {
  const old = { ...bare('carte-psn'), title: 'Carte PSN (EUR)', defaultRegion: 'fr', regions: ['fr', 'de', 'it', 'es', 'be'].map(id => ({ id, label: id })) };
  old.plans = old.plans.slice(0, 4).map(({ region, ...pl }) => ({ ...pl, prices: { ...pl.prices, TND: pl.prices.TND + 1 } }));
  await Product.update('carte-psn', old);
  await db.query("DELETE FROM settings WHERE key = 'psn_card_regions_v2'");
  assert.equal(await Product.updatePsnRegions(cards), true);
  const psn = await Product.find('carte-psn');
  assert.equal(psn.title, 'Carte PSN');
  assert.deepEqual(psn.regions.map(r => r.id), ['fr', 'us', 'sa', 'ae']);
  const of = region => psn.plans.filter(pl => pl.region === region).map(pl => [pl.label, pl.prices.TND]);
  assert.deepEqual(of('fr'), [['10 €', 41], ['20 €', 81], ['50 €', 196], ['100 €', 391]]);
  for (const region of ['sa', 'ae']) assert.deepEqual(of(region), [['10 $', 45], ['20 $', 90], ['50 $', 210], ['100 $', 420]]);
  assert.deepEqual(of('us'), [['10 $', 40], ['20 $', 80], ['50 $', 195], ['100 $', 390]]);
  assert.equal(psn.plans.length, 16);
  assert.equal(await Product.updatePsnRegions(cards), false);
});

test('an amount tied to a region is refused for another region, and must name a region of the product', () => {
  const list = cards.map(c => parseProduct({ ...c }));
  assert.throws(() => catalog.quote([{ slug: 'carte-psn', planId: '20', region: 'us', quantity: 1 }], 'TND', null, list), { code: 'INVALID_ORDER' });
  assert.throws(() => catalog.quote([{ slug: 'carte-psn', region: 'us', quantity: 1 }], 'TND', null, list), { code: 'PRICE_UNAVAILABLE' });
  assert.equal(catalog.quote([{ slug: 'carte-psn', planId: 'us-20', region: 'us', quantity: 1 }], 'TND', null, list).total, 80);
  const psn = cards.find(c => c.slug === 'carte-psn');
  assert.throws(() => parseProduct({ ...psn, regions: psn.regions.slice(1) }), { code: 'INVALID_PRODUCT' });
});

test('the chosen region is written on the order line', () => {
  const { items } = catalog.quote([{ slug: 'carte-psn', planId: '20', region: 'fr', quantity: 1 }], 'TND', null, cards.map(c => parseProduct({ ...c })));
  assert.equal(items[0].title, 'Carte PSN (20 € · France)');
  assert.equal(items[0].price, 80);
});

test('codes in stock are not handed over automatically when a card has several regions', async () => {
  const order = { _id: randomUUID(), items: [{ productId: 'carte-psn:20:fr', quantity: 1 }] };
  await Product.update('carte-psn', parseProduct(cards.find(c => c.slug === 'carte-psn')));
  await Account.addMany('carte-psn', [{ login: 'CODE-FR', secret: '', email: '', emailPassword: '', notes: '' }]);
  assert.deepEqual(await Account.assignToOrder(order), { missing: 0, manual: 1 });
  assert.equal((await Account.stock())['carte-psn'].available, 1);
});
