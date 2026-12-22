// What the shop offers for now, set in backend/.env (restart the API after a change).
// Crypto payments (USDT TRC20 and "Crypto") are off until CRYPTO_PAYMENTS_ENABLED=true.
// Only dinars are shown and accepted until SHOP_CURRENCIES lists more, for example TND,EUR,USD.
const CURRENCIES = ['TND', 'EUR', 'USD'];
const CRYPTO_METHODS = ['crypto', 'usdt_trc20'];

function cryptoEnabled(env = process.env) {
  return ['true', '1', 'yes', 'on'].includes(String(env.CRYPTO_PAYMENTS_ENABLED || '').trim().toLowerCase());
}

// TND is always available: it is the shop's own currency.
function currencies(env = process.env) {
  const wanted = String(env.SHOP_CURRENCIES || '').toUpperCase().split(',').map(c => c.trim());
  return CURRENCIES.filter(c => c === 'TND' || wanted.includes(c));
}

module.exports = { cryptoEnabled, currencies, CRYPTO_METHODS };
