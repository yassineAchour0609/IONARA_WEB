// Konnect (konnect.network): bank cards, e-DINAR and Konnect wallet, settled in TND.
// Docs: https://docs.konnect.network — amounts are in millimes, auth is the `x-api-key` header.
const BASE_URLS = {
  sandbox: 'https://api.sandbox.konnect.network/api/v2',
  production: 'https://api.konnect.network/api/v2',
};

function createKonnect(env, http) {
  const apiKey = env.KONNECT_API_KEY || '';
  const walletId = env.KONNECT_WALLET_ID || '';
  const baseUrl = BASE_URLS[env.KONNECT_ENV === 'production' ? 'production' : 'sandbox'];
  const headers = { 'x-api-key': apiKey, 'Content-Type': 'application/json' };
  return {
    name: 'konnect',
    configured: Boolean(apiKey && walletId),
    async createPayment({ amountMillimes, orderNumber, description, customer, successUrl, failUrl, webhookUrl, lifespanMinutes }) {
      const [firstName, ...rest] = (customer.name || '').trim().split(/\s+/);
      const data = await http(baseUrl + '/payments/init-payment', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          receiverWalletId: walletId,
          token: 'TND',
          amount: amountMillimes,
          type: 'immediate',
          description,
          acceptedPaymentMethods: ['bank_card', 'e-DINAR', 'wallet'],
          lifespan: lifespanMinutes,
          checkoutForm: false,
          addPaymentFeesToAmount: false,
          firstName: firstName || '',
          lastName: rest.join(' '),
          phoneNumber: (customer.phone || '').replace(/^\+216/, ''),
          email: customer.email || '',
          orderId: orderNumber,
          webhook: webhookUrl,
          silentWebhook: true,
          successUrl,
          failUrl,
          theme: 'dark',
        }),
      });
      if (!data?.payUrl || !data?.paymentRef) throw new Error('Konnect returned no payment link');
      return { reference: String(data.paymentRef), payUrl: String(data.payUrl) };
    },
    async getPayment(reference) {
      const data = await http(baseUrl + '/payments/' + encodeURIComponent(reference), { headers });
      const payment = data?.payment;
      if (!payment) throw new Error('Konnect returned no payment');
      const status = payment.status === 'completed' ? 'paid' : ['pending', 'processing'].includes(payment.status) ? 'pending' : 'failed';
      return { status, amountMillimes: Number(payment.amount), orderNumber: payment.orderId || null };
    },
    // Konnect calls GET <webhook>?payment_ref=<ref>
    referenceFromWebhook: req => (typeof req.query.payment_ref === 'string' ? req.query.payment_ref : ''),
  };
}
module.exports = { createKonnect };
