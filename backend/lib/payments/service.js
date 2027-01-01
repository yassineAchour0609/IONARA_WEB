const Order = require('../../models/Order');
const { ApiError } = require('../errors');
const { awardOrderPoints } = require('../loyalty');
const { getProvider, getCardProvider, publicUrl } = require('./index');
const { fulfillOrder } = require('../fulfillment');

const LIFESPAN_MINUTES = 20;

// newPayment: starting a card payment needs CARD_PAYMENTS_ENABLED; verifying one already started does not.
async function requireProvider({ newPayment = false } = {}) {
  const provider = await (newPayment ? getCardProvider() : getProvider());
  if (!provider) throw new ApiError(503, 'PAYMENT_UNAVAILABLE');
  return provider;
}

// Starts (or reuses) a hosted payment session for an unpaid TND order and returns the gateway link.
async function startPayment(order) {
  const provider = await requireProvider({ newPayment: true });
  if (order.paymentStatus === 'paid') throw new ApiError(409, 'ALREADY_PAID');
  if (order.status === 'cancelled' || order.currency !== 'TND') throw new ApiError(400, 'PAYMENT_UNAVAILABLE');
  // An order first placed with Ooredoo credit loses its extra charge once the customer pays by card.
  const amountMillimes = Math.round((order.total - order.paymentFee) * 1000);
  if (!Number.isInteger(amountMillimes) || amountMillimes <= 0) throw new ApiError(400, 'PAYMENT_UNAVAILABLE');
  const current = order.onlinePayment;
  const stillValid = current?.reference && current.status === 'pending' && current.provider === provider.name
    && current.amountMillimes === amountMillimes && Date.now() - new Date(current.startedAt).getTime() < (LIFESPAN_MINUTES - 2) * 60 * 1000;
  if (stillValid) return { payUrl: current.payUrl, provider: provider.name };
  const base = publicUrl();
  const back = status => `${base}/?payment=${status}&order=${encodeURIComponent(order.orderNumber)}`;
  let session;
  try {
    session = await provider.createPayment({
      amountMillimes,
      orderNumber: order.orderNumber,
      description: `IONARA ${order.orderNumber}`,
      customer: order.customer || {},
      successUrl: back('success'),
      failUrl: back('failed'),
      webhookUrl: `${base}/api/payments/webhook/${provider.name}`,
      lifespanMinutes: LIFESPAN_MINUTES,
    });
  } catch (error) {
    console.error(`[payments] ${provider.name} init failed for ${order.orderNumber}: ${error.message}`);
    throw new ApiError(502, 'PAYMENT_GATEWAY_ERROR');
  }
  await Order.updateWhere('id = $1 AND payment_status = \'unpaid\'', [order._id], {
    paymentMethod: 'online',
    paymentFee: 0,
    total: amountMillimes / 1000,
    onlineProvider: provider.name,
    onlineReference: session.reference,
    onlinePayUrl: session.payUrl,
    onlineStatus: 'pending',
    onlineAmountMillimes: amountMillimes,
    onlineStartedAt: new Date(),
    onlinePaidAt: null,
  });
  return { payUrl: session.payUrl, provider: provider.name };
}

// Asks the gateway for the real status of a payment reference (never trusts redirect or webhook params)
// and records it on the matching order. Returns the updated order, or null if no order matches.
async function syncPayment(provider, reference) {
  if (!reference || typeof reference !== 'string' || reference.length > 100) return null;
  const order = await Order.findByOnlineReference(provider.name, reference);
  if (!order) return null;
  if (order.paymentStatus === 'paid') return order;
  const result = await provider.getPayment(reference);
  if (result.status === 'paid') {
    if (result.amountMillimes !== order.onlinePayment.amountMillimes) {
      console.error(`[payments] amount mismatch on ${order.orderNumber}: paid ${result.amountMillimes}, expected ${order.onlinePayment.amountMillimes}`);
      await Order.updateById(order._id, { onlineStatus: 'amount_mismatch' });
      return Order.findById(order._id);
    }
    const updated = await Order.updateWhere(
      'id = $1 AND payment_status = \'unpaid\' AND online_reference = $2',
      [order._id, reference],
      { paymentStatus: 'paid', status: order.status === 'pending_confirmation' ? 'processing' : order.status, onlineStatus: 'paid', onlinePaidAt: new Date() },
    );
    if (!updated) return Order.findById(order._id);
    const points = await awardOrderPoints(updated);
    if (points) await Order.updateById(updated._id, { pointsAwarded: points });
    return (await fulfillOrder(await Order.findById(order._id))).order;
  }
  if (result.status === 'failed' && order.onlinePayment.status === 'pending') {
    await Order.updateWhere('id = $1 AND online_reference = $2', [order._id, reference], { onlineStatus: 'failed' });
  }
  return Order.findById(order._id);
}

module.exports = { startPayment, syncPayment, requireProvider };
