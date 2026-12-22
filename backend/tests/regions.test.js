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
const bare = slug => { const { regions, defaultRegion, ...card } = parseProduct(cards.find(c => c.slug === slug)); return card; };

before(async () => { await db.connectDB('pglite://memory'); });
after(async () => { await db.closeDB(); });

test('existing gift cards get their regions once and admin choices are kept', async () => {
  await db.query("DELETE FROM settings WHERE key = 'gift_card_regions_added'");
  await Product.create(bare('carte-psn'));
  const own = [{ id: 'tr', label: 'Turquie', flag: '🇹🇷' }];
  await Product.create({ ...bare('carte-steam'), regions: own, defaultRegion: 'tr' });
  assert.equal(await Product.addGiftCardRegions(cards), true);
  const psn = await Product.find('carte-psn');
  assert.deepEqual(psn.regions.map(r => r.id), ['fr', 'de', 'it', 'es', 'be']);
  assert.equal(psn.defaultRegion, 'fr');
  assert.equal(psn.plans.length, 4);
  assert.deepEqual((await Product.find('carte-steam')).regions, own);
  // Regions removed later from the admin panel do not come back.
  await Product.update('carte-psn', bare('carte-psn'));
  assert.equal(await Product.addGiftCardRegions(cards), false);
  assert.equal((await Product.find('carte-psn')).regions, undefined);
});

test('the chosen region is written on the order line', () => {
  const { items } = catalog.quote([{ slug: 'carte-psn', planId: '20', region: 'it', quantity: 1 }], 'TND', '', cards.map(c => parseProduct({ ...c })));
  assert.equal(items[0].title, 'Carte PSN (EUR) (20 € · Italie)');
  assert.equal(items[0].price, 80);
});

test('codes in stock are not handed over automatically when a card has several regions', async () => {
  const order = { _id: randomUUID(), items: [{ productId: 'carte-psn:20:it', quantity: 1 }] };
  await Product.update('carte-psn', parseProduct(cards.find(c => c.slug === 'carte-psn')));
  await Account.addMany('carte-psn', [{ login: 'CODE-FR', secret: '', email: '', emailPassword: '', notes: '' }]);
  assert.deepEqual(await Account.assignToOrder(order), { missing: 1, untracked: 0 });
  assert.equal((await Account.stock())['carte-psn'].available, 1);
});
