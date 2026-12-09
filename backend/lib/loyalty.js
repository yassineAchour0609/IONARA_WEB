const User = require('../models/User');
// Awards loyalty points once per order; returns the points to store on the order (0 if already awarded).
async function awardOrderPoints(order) {
  if (order.pointsAwarded) return 0;
  const earnedPoints = Math.max(10, Math.round(order.total || 10));
  await User.updateOne({ _id: order.user }, { $inc: { loyaltyPoints: earnedPoints } });
  return earnedPoints;
}
module.exports = { awardOrderPoints };
