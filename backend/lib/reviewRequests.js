// Asks the customer for a review some time after the delivery: one e-mail per order, with a link to each product
// they have not reviewed yet. The delay is chosen in the admin panel (Réglages > E-mails), 0 turns it off.
const db = require('../config/db');
const Order = require('../models/Order');
const Review = require('../models/Review');
const User = require('../models/User');
const mailer = require('./mailer');
const settings = require('./settings');
const { getProduct } = require('./catalog');
const { publicUrl } = require('./payments');

const DELAY_CHOICES = ['0', '1', '3', '7']; // days after the delivery
const DEFAULT_DELAY = '1';
const DAY_MS = 24 * 60 * 60 * 1000;
// An order whose request is this late (e-mail was not configured, shop was stopped) is left alone.
const MAX_LATE_DAYS = 14;
const MAX_ATTEMPTS = 3;

async function delayDays() {
  const value = await settings.get('reviewRequestDays');
  return Number(DELAY_CHOICES.includes(value) ? value : DEFAULT_DELAY);
}

// Products of the order that are still on the site and that this customer has not reviewed.
async function productsToReview(order) {
  const slugs = [...new Set(order.items.map(item => item.productId.split(':')[0]))];
  const reviewed = await Review.reviewedSlugs(order.user, slugs);
  const products = await Promise.all(slugs.filter(slug => !reviewed.includes(slug)).map(slug => getProduct(slug)));
  return products.filter(Boolean).map(p => ({ title: p.title, link: `${publicUrl()}/produit/${encodeURIComponent(p.slug)}#reviews` }));
}

async function sendRequest(id) {
  // Claimed before sending: a crash or a second run can never write twice to the same customer.
  const { rowCount, rows } = await db.query("UPDATE orders SET review_request = 'sent' WHERE id = $1 AND review_request = 'pending' RETURNING id", [id]);
  if (!(rowCount ?? rows.length)) return false;
  try {
    const order = await Order.findById(id);
    const products = await productsToReview(order);
    if (!products.length) {
      await db.query("UPDATE orders SET review_request = 'skipped' WHERE id = $1", [id]);
      return false;
    }
    const user = await User.findById(order.user);
    const mail = mailer.reviewRequestEmail({ locale: order.locale, username: user?.username || order.customer.name, orderNumber: order.orderNumber, products });
    await mailer.send({ to: order.customer.email, ...mail });
    return true;
  } catch (error) {
    console.error(`[reviews] request e-mail failed for order ${id}: ${error.message}`);
    await db.query(
      `UPDATE orders SET review_request_attempts = review_request_attempts + 1,
         review_request = CASE WHEN review_request_attempts + 1 >= $2 THEN 'failed' ELSE 'pending' END WHERE id = $1`,
      [id, MAX_ATTEMPTS],
    );
    return false;
  }
}

// Sends the requests that are due and returns how many left.
async function sendDue(now = Date.now()) {
  if (!db.isConnected() || !await mailer.enabled()) return 0;
  const days = await delayDays();
  if (!days) return 0;
  const { rows } = await db.query(
    `SELECT id FROM orders WHERE review_request = 'pending' AND status = 'delivered' AND delivered_at <= $1 AND delivered_at > $2
     ORDER BY review_request_attempts, delivered_at LIMIT 50`,
    [new Date(now - days * DAY_MS), new Date(now - (days + MAX_LATE_DAYS) * DAY_MS)],
  );
  let sent = 0;
  for (const row of rows) if (await sendRequest(row.id)) sent++;
  if (sent) console.log(`[reviews] ${sent} review request(s) sent.`);
  return sent;
}

// Checked shortly after the start, then every hour while the API runs.
function startReviewRequests(intervalMs = 60 * 60 * 1000) {
  const run = () => sendDue().catch(error => console.error(`[reviews] ${error.message}`));
  for (const timer of [setTimeout(run, 60 * 1000), setInterval(run, intervalMs)]) timer.unref?.();
}

module.exports = { sendDue, startReviewRequests, delayDays, DELAY_CHOICES };
