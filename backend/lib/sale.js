// Promotions on products. The admin keeps the normal price and sets a percentage, with or without an end date:
// `sale: { percent, endsAt? }`. The sale price is computed here, for the storefront and for orders alike, so the
// normal price comes back by itself when the sale ends and the crossed-out price is always the real one.
const MAX_PERCENT = 90;

function activeSale(product, now = Date.now()) {
  const sale = product?.sale;
  if (!sale || !(sale.percent > 0)) return null;
  if (sale.endsAt && new Date(sale.endsAt).getTime() <= now) return null;
  return sale;
}

// Dinars are rounded to 100 millimes, other currencies to the cent. A paid product never becomes free.
function salePrice(price, percent, currency) {
  if (!Number.isFinite(price) || price <= 0) return price;
  const exact = price * (100 - percent) / 100;
  const step = currency === 'TND' ? 10 : 100;
  const rounded = Math.round(exact * step) / step;
  if (rounded > 0 && rounded < price) return rounded;
  return Math.max(currency === 'TND' ? 0.001 : 0.01, Math.round(exact * 1000) / 1000);
}

const salePrices = (prices, percent) => Object.fromEntries(Object.entries(prices || {}).map(([c, v]) => [c, salePrice(v, percent, c)]));

// The product as it is sold right now: `prices` is what the customer pays and `compareAtPrices` the crossed-out price.
// An ended sale is dropped.
function applySale(product, now = Date.now()) {
  if (!product?.sale) return product;
  const { sale, ...rest } = product;
  const active = activeSale(product, now);
  if (!active) return rest;
  const discounted = item => ({ ...item, prices: salePrices(item.prices, active.percent), compareAtPrices: item.prices });
  return { ...discounted(rest), ...(rest.plans ? { plans: rest.plans.map(discounted) } : {}), sale: active };
}

module.exports = { applySale, activeSale, salePrice, MAX_PERCENT };
