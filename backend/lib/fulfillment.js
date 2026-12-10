// What happens once an order is paid: the game accounts / codes in stock are handed over at once, and
// when every purchased unit came from the stock the order is marked delivered. The customer then sees
// the credentials on their order page (/mes-commandes/<order>) and gets an e-mail pointing to it.
const Order = require('../models/Order');
const Account = require('../models/Account');
const User = require('../models/User');
const mailer = require('./mailer');
const { publicUrl } = require('./payments');

async function notifyDelivered(order) {
  try {
    const user = await User.findById(order.user);
    const link = `${publicUrl()}/mes-commandes/${encodeURIComponent(order.orderNumber)}`;
    const mail = mailer.deliveredEmail({ locale: order.locale, username: user?.username || order.customer.name, link, orderNumber: order.orderNumber });
    await mailer.send({ to: order.customer.email, ...mail });
  } catch (error) {
    console.error(`[orders] delivery e-mail failed for ${order.orderNumber}: ${error.message}`);
  }
}

// `autoDeliver`: mark the order delivered when the stock covered everything (off when an admin picked a status).
async function fulfillOrder(order, { autoDeliver = true } = {}) {
  if (!order || order.status === 'cancelled') return { order, missingAccounts: 0 };
  if (order.paymentStatus !== 'paid' && order.status !== 'delivered') return { order, missingAccounts: 0 };
  const before = order.deliveredAccounts?.length || 0;
  const { missing, untracked } = await Account.assignToOrder(order);
  let updated = await Order.findById(order._id);
  if (autoDeliver && !missing && !untracked && updated.status !== 'delivered') {
    updated = await Order.updateById(order._id, { status: 'delivered' });
  }
  // The e-mail is sent in the background so a slow SMTP server never delays the payment confirmation.
  if (updated.deliveredAccounts.length > before && await mailer.enabled().catch(() => false)) notifyDelivered(updated);
  return { order: updated, missingAccounts: missing };
}

module.exports = { fulfillOrder };
