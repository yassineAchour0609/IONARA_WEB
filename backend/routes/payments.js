const router = require('express').Router();
const { getProvider } = require('../lib/payments');
const { syncPayment } = require('../lib/payments/service');
const { asyncRoute } = require('../lib/errors');

// Public: tells the storefront whether online payment is available (no secrets).
function paymentConfig(req, res) {
  const provider = getProvider();
  res.json({ enabled: Boolean(provider), provider: provider ? provider.name : null, currency: 'TND' });
}

// Gateway notification. Konnect sends ?payment_ref=, Flouci sends ?payment_id=. The status is always
// re-checked with the gateway API, so a forged call cannot mark an order paid.
router.get('/webhook/:provider', asyncRoute(async (req, res) => {
  const provider = getProvider();
  if (!provider || provider.name !== req.params.provider) return res.status(404).json({ code: 'NOT_FOUND' });
  const reference = provider.referenceFromWebhook(req);
  try {
    const order = await syncPayment(provider, reference);
    if (!order) return res.status(404).json({ code: 'NOT_FOUND' });
    res.json({ received: true });
  } catch (error) {
    console.error(`[payments] ${provider.name} webhook verification failed: ${error.message}`);
    res.status(502).json({ code: 'PAYMENT_GATEWAY_ERROR' });
  }
}));

module.exports = { router, paymentConfig };
