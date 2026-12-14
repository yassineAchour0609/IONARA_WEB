// Product search shared by the header search (GET /api/products/search).
// Accent and case insensitive; every word of the query must match the title, platform,
// category or one of the games in a pack. Results are ranked so that title matches come first.
const fold = value => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const words = query => fold(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 8);

function score(product, terms) {
  const title = fold(product.title);
  const other = fold([product.platform, product.category, ...(product.keyGames || []), ...(product.library || [])].join(' '));
  let total = 0;
  for (const term of terms) {
    const index = title.indexOf(term);
    if (index === 0) total += 6;
    else if (index > 0) total += /[^\p{L}\p{N}]/u.test(title[index - 1]) ? 4 : 2;
    else if (other.includes(term)) total += 1;
    else return 0;
  }
  return total;
}

function searchProducts(products, query, limit = 5) {
  const terms = words(query);
  if (!terms.length) return { data: [], total: 0 };
  const ranked = products
    .map((product, position) => ({ product, position, score: score(product, terms) }))
    .filter(entry => entry.score > 0)
    .sort((a, b) => b.score - a.score || Number(b.product.inStock) - Number(a.product.inStock) || Number(b.product.featured) - Number(a.product.featured) || a.position - b.position);
  return { data: ranked.slice(0, limit).map(entry => entry.product), total: ranked.length };
}

module.exports = { searchProducts, fold, words };
