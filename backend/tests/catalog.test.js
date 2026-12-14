require('./setup');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { quote, products } = require('../lib/catalog');

test('gift cards from the storefront are in the shared catalog with amounts and regions', () => {
  for (const slug of ['steam-gift-card', 'playstation-gift-card', 'xbox-gift-card', 'roblox-gift-card', 'google-play-gift-card']) {
    const card = products.find(p => p.slug === slug);
    assert.ok(card, slug);
    assert.equal(card.category, 'giftcards');
    assert.ok(card.plans.length >= 5);
    assert.ok(card.regions.some(r => r.id === card.defaultRegion));
  }
});

test('gift card quotes use the chosen amount and region', () => {
  const result = quote([{ slug: 'steam-gift-card', planId: 'steam-50', region: 'eu', quantity: 2 }], 'TND');
  assert.equal(result.total, 340);
  assert.equal(result.items[0].productId, 'steam-gift-card:steam-50:eu');
  assert.equal(result.items[0].title, 'Carte Cadeau Steam Wallet (50$ · Europe (France/UE))');
});

test('the default region is used when none is sent, and the same card in two regions is two lines', () => {
  assert.equal(quote([{ slug: 'steam-gift-card', planId: 'steam-10', quantity: 1 }], 'USD').items[0].productId, 'steam-gift-card:steam-10:us');
  const both = quote([{ slug: 'steam-gift-card', planId: 'steam-10', region: 'us', quantity: 1 }, { slug: 'steam-gift-card', planId: 'steam-10', region: 'tr', quantity: 1 }], 'USD');
  assert.equal(both.total, 20);
});

test('unknown regions, and regions on products without regions, are rejected', () => {
  assert.throws(() => quote([{ slug: 'steam-gift-card', planId: 'steam-10', region: 'mars', quantity: 1 }], 'TND'), { code: 'INVALID_ORDER' });
  assert.throws(() => quote([{ slug: 'pack-1000-games', region: 'us', quantity: 1 }], 'TND'), { code: 'INVALID_ORDER' });
});
