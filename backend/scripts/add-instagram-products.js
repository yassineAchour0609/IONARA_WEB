// Usage: npm run add-instagram-products            (stop the shop first: the embedded database allows one process at a time)
//        npm run add-instagram-products -- --update   (also overwrites products that already exist with the same address)
//        npm run add-instagram-products -- --update --only=carte-psn,robux-roblox   (only these products)
// Adds the products published on the IONARA Instagram page (shared/instagram-products.json) to the shop.
// Products that already exist are left as they are, so edits made in /admin are kept, unless --update is given.
// Prices are in TND; everything stays editable (or can be hidden) from the admin panel afterwards.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const db = require('../config/db');
const Product = require('../models/Product');
const { parseProduct } = require('../lib/productInput');
const products = require('../../shared/instagram-products.json');

const overwrite = process.argv.includes('--update');
const onlyArg = process.argv.find(a => a.startsWith('--only='));
const only = onlyArg ? new Set(onlyArg.slice('--only='.length).split(',').map(s => s.trim()).filter(Boolean)) : null;

(async () => {
  // Validate everything before touching the database.
  const parsed = products.filter(p => !only || only.has(p.slug)).map(p => parseProduct(p));
  if (only && parsed.length !== only.size) throw new Error(`Produit inconnu dans --only (adresses connues : ${products.map(p => p.slug).join(', ')})`);
  await db.connectDB();
  // seedIfEmpty and the one-time demo clean-up run first, so they never remove what is added here.
  await require('../lib/catalog').ensureLoaded();
  const last = (await Product.list({ includeHidden: true })).reduce((max, p) => Math.max(max, p.position || 0), 0);
  const added = [], updated = [], kept = [];
  for (const [index, product] of parsed.entries()) {
    const existing = await Product.find(product.slug);
    if (!existing) {
      await Product.create({ ...product, position: last + (index + 1) * 10 });
      added.push(product.title);
    } else if (overwrite) {
      await Product.update(product.slug, { ...product, position: existing.position, active: existing.active, ...(existing.sale ? { sale: existing.sale } : {}) });
      updated.push(product.title);
    } else kept.push(product.title);
  }
  await db.closeDB();
  console.log(`${added.length} produit(s) ajouté(s)${added.length ? ' : ' + added.join(', ') : ''}.`);
  if (updated.length) console.log(`${updated.length} produit(s) mis à jour : ${updated.join(', ')}.`);
  if (kept.length) console.log(`${kept.length} produit(s) déjà présent(s), laissé(s) tel(s) quel(s) (ajoutez --update pour les écraser).`);
  console.log('Démarrez la boutique (npm run dev) : les produits sont visibles tout de suite et modifiables dans /admin.');
})().catch(async err => {
  console.error(err.field ? `${err.message} (${err.field})` : err.message);
  await db.closeDB().catch(() => {});
  process.exit(1);
});
