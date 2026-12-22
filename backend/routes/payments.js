const router = require('express').Router();
const { getProvider, getCardProvider } = require('../lib/payments');
const { syncPayment } = require('../lib/payments/service');
const { asyncRoute } = require('../lib/errors');
const settings = require('../lib/settings');
const { cryptoEnabled, currencies } = require('../lib/shopOptions');

// Public: tells the storefront which online payments are available (no secrets).
// The TRC20 wallet address is public by nature: customers need it to send USDT.
const paymentConfig = asyncRoute(async (req, res) => {
  const crypto = cryptoEnabled();
  const [provider, trc20Address] = await Promise.all([getCardProvider(), crypto ? settings.get('trc20Address') : '']);
  res.json({
    enabled: Boolean(provider),
    provider: provider ? provider.name : null,
    currency: 'TND',
    currencies: currencies(),
    crypto,
    trc20: { enabled: Boolean(trc20Address), address: trc20Address || null, currency: 'USD' },
  });
});

// Gateway notification. Konnect sends ?payment_ref=, Flouci sends ?payment_id=. The status is always
// re-checked with the gateway API, so a forged call cannot mark an order paid.
router.get('/webhook/:provider', asyncRoute(async (req, res) => {
  const provider = await getProvider();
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
