// What happens once an order is paid: the game accounts / codes in stock are handed over at once, and
// when every purchased unit came from the stock the order is marked delivered. The customer then sees
// the credentials on their order page (/mes-commandes/<order>) and gets an e-mail pointing to it.
const Order = require('../models/Order');
const Account = require('../models/Account');
const User = require('../models/User');
const mailer = require('./mailer');
const { ApiError } = require('./errors');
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

// The e-mail is sent in the background so a slow SMTP server never delays the confirmation.
async function notifyIfNew(order, before) {
  if (order.deliveredAccounts.length > before && await mailer.enabled().catch(() => false)) notifyDelivered(order);
}

// A payment was confirmed: hands over what the stock has, and marks the order delivered when it covered everything.
async function fulfillOrder(order) {
  if (!order || order.status === 'cancelled') return { order, missingAccounts: 0 };
  if (order.paymentStatus !== 'paid' && order.status !== 'delivered') return { order, missingAccounts: 0 };
  const before = order.deliveredAccounts?.length || 0;
  const { missing, manual } = await Account.assignToOrder(order);
  let updated = await Order.findById(order._id);
  if (!missing && !manual && updated.status !== 'delivered') {
    updated = await Order.updateById(order._id, { status: 'delivered' });
  }
  await notifyIfNew(updated, before);
  return { order: updated, missingAccounts: missing };
}

// The admin marks an order delivered: refused until it is paid and the stock covers every unit that is not served by hand.
async function deliverOrder(order, updates) {
  if ((updates.paymentStatus ?? order.paymentStatus) !== 'paid') throw new ApiError(409, 'ORDER_NOT_PAID');
  const { missing } = await Account.assignToOrder(order, { complete: true });
  if (missing) throw new ApiError(409, 'NO_ACCOUNT_IN_STOCK');
  const updated = await Order.updateById(order._id, updates);
  await notifyIfNew(updated, order.deliveredAccounts.length);
  return updated;
}

module.exports = { fulfillOrder, deliverOrder };
