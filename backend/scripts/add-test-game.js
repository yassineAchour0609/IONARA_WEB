// Usage: npm run add-test-game   (stop the shop first: the embedded database allows one process at a time)
// Adds a free test product with a few fake accounts in stock, to try the whole purchase flow:
// add it to the cart, order it (nothing to pay), and the accounts show up in "Mes commandes".
// Run it again to top the stock back up. Hide or delete the product from /admin when you are done.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const db = require('../config/db');
const Product = require('../models/Product');
const Account = require('../models/Account');

const SLUG = 'jeu-test-gratuit';
const product = {
  slug: SLUG,
  title: 'Jeu test gratuit (IONARA)',
  image: '/assets/games/steam-gift-card.svg',
  platform: 'Steam',
  category: 'steam',
  featured: true,
  inStock: true,
  prices: { TND: 0, EUR: 0, USD: 0 },
  keyGames: [],
  accountField: '',
  description: 'Produit de test gratuit : commandez-le pour voir comment les comptes livrés apparaissent dans « Mes commandes ».',
  active: true,
  position: 0,
};

(async () => {
  await db.connectDB();
  // seedIfEmpty runs first so a brand-new database still gets the normal catalog too.
  await require('../lib/catalog').ensureLoaded();
  if (await Product.find(SLUG)) await Product.update(SLUG, product);
  else await Product.create(product);
  const available = (await Account.stock())[SLUG]?.available || 0;
  const toAdd = Math.max(0, 5 - available);
  const stamp = Date.now().toString(36).slice(-4);
  await Account.addMany(SLUG, Array.from({ length: toAdd }, (_, i) => ({
    login: `test_ionara_${stamp}${i + 1}`,
    secret: `Test-${Math.random().toString(36).slice(2, 10)}`,
    notes: 'Compte de démonstration : il ne fonctionne sur aucune plateforme.',
  })));
  await db.closeDB();
  console.log(`"${product.title}" is in the shop (0 TND) with ${available + toAdd} test accounts in stock.`);
  console.log('Start the shop (npm run dev), sign in, add it to the cart and order it.');
})().catch(async err => {
  console.error(err.message);
  await db.closeDB().catch(() => {});
  process.exit(1);
});
