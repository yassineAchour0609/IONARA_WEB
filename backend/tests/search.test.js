require('./setup');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { searchProducts } = require('../lib/search');

const products = [
  { slug: 'a', title: 'EA SPORTS FC 26', platform: 'Steam', category: 'nouveautes', inStock: true, featured: false },
  { slug: 'b', title: 'Pack 1000 jeux', platform: 'Steam', category: 'steam', keyGames: ['EA FC 25'], inStock: true, featured: true },
  { slug: 'c', title: 'Fcxyz Pokémon', platform: 'Xbox / PC', category: 'nouveautes', inStock: true, featured: false },
  { slug: 'd', title: 'Carte Cadeau PlayStation', platform: 'PlayStation', category: 'giftcards', inStock: false, featured: false },
];

test('title word matches rank before other fields, every word must match', () => {
  const r = searchProducts(products, 'fc');
  assert.deepEqual(r.data.map(p => p.slug), ['c', 'a', 'b']);
  assert.equal(r.total, 3);
  assert.deepEqual(searchProducts(products, 'fc 26').data.map(p => p.slug), ['a']);
});

test('accent and case insensitive, platform matches, empty query and limit', () => {
  assert.deepEqual(searchProducts(products, 'POKEMON').data.map(p => p.slug), ['c']);
  assert.deepEqual(searchProducts(products, 'playstation').data.map(p => p.slug), ['d']);
  assert.deepEqual(searchProducts(products, '  ').data, []);
  assert.equal(searchProducts(products, 'fc', 1).data.length, 1);
  assert.equal(searchProducts(products, 'fc', 1).total, 3);
});
