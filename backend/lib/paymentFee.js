// Paying with Ooredoo credit costs more: the total is multiplied by 1.4, or by 1.3 when it is over 100 DT (exactly
// 100 DT stays at 1.4), then rounded up to a whole dinar. Same rule in frontend/src/lib/paymentFee.ts.
const OOREDOO_METHODS = ['solde ooredoo', 'solde_ooredoo', 'ooredoo'];
const isOoredoo = method => OOREDOO_METHODS.includes(method);

// Adds `paymentFee` to the quote and includes it in its total. Counted in whole millimes to avoid float errors.
function withPaymentFee(pricing, method) {
  if (!isOoredoo(method)) return { ...pricing, paymentFee: 0 };
  const millimes = Math.round(pricing.total * 1000);
  const total = Math.ceil(millimes * (millimes > 100000 ? 13 : 14) / 10000);
  return { ...pricing, paymentFee: (total * 1000 - millimes) / 1000, total };
}

module.exports = { isOoredoo, withPaymentFee };
