const { test } = require('node:test');
const assert = require('node:assert/strict');
const games = require('../frontend/src/lib/game-descriptions.json');
const products = require('../shared/instagram-products.json');
const load = () => import('../frontend/src/lib/gameName.mjs');

test('every single game of the Instagram catalog has a description, other products have none', async () => {
  const { findGame } = await load();
  for (const p of products) assert.equal(Boolean(findGame(games, p.title)), p.category === 'nouveautes', p.title);
});

test('descriptions are complete in the three languages', () => {
  for (const game of games) {
    assert.match(game.source, /^https:\/\//);
    for (const locale of ['fr', 'en', 'ar']) {
      const text = game[locale];
      assert.ok(text.tags.length && text.intro && text.outro, `${game.id} ${locale}`);
      assert.equal(text.features.length, game.fr.features.length, `${game.id} ${locale}`);
      for (const f of text.features) assert.ok(f.title && f.text);
    }
  }
});

test('titles are matched on the whole name of the game', async () => {
  const { findGame } = await load();
  const id = title => findGame(games, title)?.id;
  assert.equal(id('Compte GTA V (PC)'), 'gta-v');
  assert.equal(id('GTA VI - PS5 / Xbox Series X|S'), 'gta-vi');
  assert.equal(id('EA SPORTS FC™ 27 Standard Edition'), 'ea-sports-fc-27');
  for (const other of ['EA SPORTS FC 26', 'EA SPORTS FC 27 Points', 'Minecraft Dungeons', 'Red Dead Redemption', 'Compte Steam', '']) assert.equal(id(other), undefined, other);
});
