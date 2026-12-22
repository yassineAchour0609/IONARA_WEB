const db = require('../config/db');

function fromRow(row) {
  if (!row) return null;
  const data = typeof row.data === 'string' ? JSON.parse(row.data) : row.data;
  return { ...data, slug: row.slug, active: Boolean(row.active), position: Number(row.position) };
}

async function list({ includeHidden = false } = {}) {
  const { rows } = await db.query(
    `SELECT slug, data, position, active FROM products ${includeHidden ? '' : 'WHERE active = TRUE'} ORDER BY position, created_at, slug`,
  );
  return rows.map(fromRow);
}

async function find(slug) {
  const { rows } = await db.query('SELECT slug, data, position, active FROM products WHERE slug = $1', [slug]);
  return fromRow(rows[0]);
}

async function count() {
  const { rows } = await db.query('SELECT COUNT(*)::int AS n FROM products');
  return Number(rows[0].n);
}

function split(product) {
  const { slug, active = true, position = 0, ...data } = product;
  return { slug, active: active !== false, position: Number.isInteger(position) ? position : 0, data };
}

async function create(product) {
  const { slug, active, position, data } = split(product);
  const { rows } = await db.query(
    'INSERT INTO products (slug, data, position, active) VALUES ($1, $2::jsonb, $3, $4) RETURNING slug, data, position, active',
    [slug, JSON.stringify(data), position, active],
  );
  return fromRow(rows[0]);
}

async function update(slug, product) {
  const { active, position, data } = split({ ...product, slug });
  const { rows } = await db.query(
    'UPDATE products SET data = $2::jsonb, position = $3, active = $4, updated_at = NOW() WHERE slug = $1 RETURNING slug, data, position, active',
    [slug, JSON.stringify(data), position, active],
  );
  return fromRow(rows[0]);
}

async function remove(slug) {
  const { rows } = await db.query('DELETE FROM products WHERE slug = $1 RETURNING slug', [slug]);
  if (rows.length) await db.query("DELETE FROM product_accounts WHERE product_slug = $1 AND status = 'available'", [slug]);
  return rows.length > 0;
}

// Products of the original demo catalog. They are removed once from existing shops, together with the
// demo reviews, so that only the real products added from the admin panel are sold. Stock accounts are kept.
const DEMO_SLUGS = ['pack-1000-games', 'black-myth-wukong', 'gta-6', 'ea-fc-27', 'xbox-game-pass-ultimate-1year', 'cod-black-ops-7',
  'forza-horizon-6', 'valorant-points', 'xbox-game-pass-ultimate-6months', 'resident-evil-requiem', 'eafc-26', 'cod-mw4',
  'assassins-creed-black-flag', 'nba-2k26', '007-first-light', 'ionara-gift-card', 'steam-gift-card', 'playstation-gift-card',
  'xbox-gift-card', 'roblox-gift-card', 'google-play-gift-card'];
const DEMO_FLAG = 'demo_catalog_removed';

async function removeDemoCatalog() {
  const { rows } = await db.query('SELECT 1 FROM settings WHERE key = $1', [DEMO_FLAG]);
  if (rows.length) return false;
  await db.withTransaction(async tx => {
    await tx.query('DELETE FROM products WHERE slug = ANY($1::varchar[])', [DEMO_SLUGS]);
    await tx.query('DELETE FROM reviews');
    await tx.query("INSERT INTO settings (key, value) VALUES ($1, '1') ON CONFLICT (key) DO NOTHING", [DEMO_FLAG]);
  });
  return true;
}

// Gives the gift cards already in the shop their regions, once: later choices made in the admin panel
// (including removing every region) are kept, and so are cards that already have regions.
const REGIONS_FLAG = 'gift_card_regions_added';

async function addGiftCardRegions(cards) {
  const { rows } = await db.query('SELECT 1 FROM settings WHERE key = $1', [REGIONS_FLAG]);
  if (rows.length) return false;
  await db.withTransaction(async tx => {
    for (const { slug, regions, defaultRegion } of cards.filter(c => c.category === 'giftcards' && c.regions?.length)) {
      await tx.query(
        "UPDATE products SET data = data || $2::jsonb, updated_at = NOW() WHERE slug = $1 AND COALESCE(jsonb_array_length(data->'regions'), 0) = 0",
        [slug, JSON.stringify({ regions, defaultRegion: defaultRegion || regions[0].id })],
      );
    }
    await tx.query("INSERT INTO settings (key, value) VALUES ($1, '1') ON CONFLICT (key) DO NOTHING", [REGIONS_FLAG]);
  });
  return true;
}

// The PSN card moves once from its first five euro regions to the four regions the shop sells. Its amounts are
// in euros, so they stay for France only; Saudi Arabia and the Emirates get their own dollar amounts, and a region
// without amounts (United States for now) shows "on request".
// A card whose regions were edited in the admin panel is left alone, and so are its own prices.
const PSN_REGIONS_FLAG = 'psn_card_regions_v2';

async function updatePsnRegions(cards) {
  const { rows: done } = await db.query('SELECT 1 FROM settings WHERE key = $1', [PSN_REGIONS_FLAG]);
  const card = cards.find(c => c.slug === 'carte-psn');
  if (done.length || !card) return false;
  await db.withTransaction(async tx => {
    const { rows } = await tx.query('SELECT slug, data, position, active FROM products WHERE slug = $1', [card.slug]);
    const current = fromRow(rows[0]);
    const ids = (current?.regions || []).map(r => r.id).join();
    if (ids === 'fr,de,it,es,be' || ids === card.regions.map(r => r.id).join()) {
      const { data } = split(current);
      data.regions = card.regions;
      data.defaultRegion = 'fr';
      if (data.plans && !data.plans.some(pl => pl.region)) data.plans = data.plans.map(pl => ({ ...pl, region: 'fr' }));
      const priced = new Set((data.plans || []).map(pl => pl.region));
      data.plans = [...(data.plans || []), ...card.plans.filter(pl => pl.region !== 'fr' && !priced.has(pl.region))
        .map(pl => ({ ...pl, prices: { TND: null, EUR: null, USD: null, ...pl.prices } }))];
      if (data.title === 'Carte PSN (EUR)') data.title = card.title;
      if (data.description?.startsWith('Carte PlayStation Store en euros')) data.description = data.description.replace(' en euros', '');
      await tx.query('UPDATE products SET data = $2::jsonb, updated_at = NOW() WHERE slug = $1', [card.slug, JSON.stringify(data)]);
    }
    await tx.query("INSERT INTO settings (key, value) VALUES ($1, '1') ON CONFLICT (key) DO NOTHING", [PSN_REGIONS_FLAG]);
  });
  return true;
}

// Inserts the starter catalog the first time the shop runs with an empty products table.
async function seedIfEmpty(seed) {
  if (await count()) return false;
  await db.withTransaction(async tx => {
    for (const [index, product] of seed.entries()) {
      const { slug, active, data } = split(product);
      await tx.query(
        'INSERT INTO products (slug, data, position, active) VALUES ($1, $2::jsonb, $3, $4) ON CONFLICT (slug) DO NOTHING',
        [slug, JSON.stringify(data), (index + 1) * 10, active],
      );
    }
  });
  return true;
}

module.exports = { list, find, count, create, update, remove, seedIfEmpty, removeDemoCatalog, addGiftCardRegions, updatePsnRegions, DEMO_SLUGS };
