const db = require('../config/db');
const User = require('../models/User');
const REFERRER_POINTS = 30;
// Awards loyalty points once per order; returns the points to store on the order (0 if already awarded).
// The first paid order of a referred customer also rewards the referrer, once.
async function awardOrderPoints(order) {
  if (order.pointsAwarded) return 0;
  // The extra charged for paying with Ooredoo credit earns nothing.
  const earnedPoints = Math.max(10, Math.round((order.total - (order.paymentFee || 0)) || 10));
  await User.addPoints(order.user, earnedPoints);
  const { rows } = await db.query(
    "UPDATE users SET referral_rewarded = TRUE WHERE id = $1 AND referral_rewarded = FALSE AND referred_by <> '' RETURNING referred_by",
    [order.user],
  );
  if (rows[0]) {
    const referrer = await User.findByReferralCode(rows[0].referred_by);
    if (referrer && String(referrer._id) !== String(order.user)) await User.addPoints(referrer._id, REFERRER_POINTS);
  }
  return earnedPoints;
}
module.exports = { awardOrderPoints };
