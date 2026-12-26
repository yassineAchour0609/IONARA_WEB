// Which discount a code gives. Three kinds of codes exist: the ones managed from the admin panel (promo_codes table),
// the two packs of the "build your bundle" block, and customers' referral codes (ION-NAME-1A2B).
const PromoCode = require('../models/PromoCode');
const { ApiError } = require('./errors');

const BUNDLES = { BUNDLE3: { percent: 15, minQuantity: 3 }, BUNDLE5: { percent: 25, minQuantity: 5 } };
const REFERRAL_CODE = /^ION-[A-Z0-9]{2,10}-[A-F0-9]{4}$/;
const REFERRAL_PERCENT = 5;

const normalize = value => typeof value === 'string' ? value.trim().toUpperCase() : '';
const isReserved = code => Object.hasOwn(BUNDLES, code) || code.startsWith('ION-');

// Returns { code, percent, minQuantity? }, null without a code, or throws the reason why the code is refused.
// A referral code must belong to an existing account, and never to the buyer.
async function resolvePromo(value, buyerId = null) {
  const code = normalize(value);
  if (!code) return null;
  if (Object.hasOwn(BUNDLES, code)) return { code, ...BUNDLES[code] };
  if (REFERRAL_CODE.test(code)) {
    const referrer = await require('../models/User').findByReferralCode(code);
    if (!referrer || (buyerId && String(referrer._id) === String(buyerId))) throw new ApiError(400, 'INVALID_PROMO');
    return { code, percent: REFERRAL_PERCENT };
  }
  const promo = await PromoCode.find(code);
  PromoCode.assertUsable(promo);
  return { code, percent: promo.percent };
}

module.exports = { resolvePromo, normalize, isReserved };
