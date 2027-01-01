// Ooredoo credit: total × 1.4, or × 1.3 when it is over 100 DT, rounded up to a whole dinar.
// The server applies the same rule (backend/lib/paymentFee.js) and refuses an order whose total differs.
export const OOREDOO = 'solde ooredoo';
export function ooredooTotal(total: number) {
  const millimes = Math.round(total * 1000);
  const tenths = millimes > 100000 ? 13 : 14;
  const increased = Math.ceil(millimes * tenths / 10000);
  return { total: increased, fee: (increased * 1000 - millimes) / 1000, percent: (tenths - 10) * 10 };
}
