// Preview of the sale price in the admin form. Same rounding as backend/lib/sale.js, which sets the real price.
export function salePreview(price: number, percent: number): number {
  const exact = price * (100 - percent) / 100;
  const rounded = Math.round(exact * 10) / 10;
  return rounded > 0 && rounded < price ? rounded : Math.max(0.001, Math.round(exact * 1000) / 1000);
}
