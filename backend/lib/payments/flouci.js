// Flouci (flouci.com): bank cards and Flouci wallet, settled in TND.
// Docs: https://docs.flouci.com — amounts are in millimes, auth is `Bearer <PUBLIC_KEY>:<PRIVATE_KEY>`.
// Test keys come from the "TEST APP" in the Flouci developer dashboard; the base URL is the same.
const BASE_URL = 'https://developers.flouci.com/api/v2';

function createFlouci(env, http) {
  const publicKey = env.FLOUCI_PUBLIC_KEY || '';
  const privateKey = env.FLOUCI_PRIVATE_KEY || '';
  const headers = { Authorization: `Bearer ${publicKey}:${privateKey}`, 'Content-Type': 'application/json' };
  return {
    name: 'flouci',
    configured: Boolean(publicKey && privateKey),
    async createPayment({ amountMillimes, orderNumber, successUrl, failUrl, webhookUrl, lifespanMinutes }) {
      const data = await http(BASE_URL + '/generate_payment', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          amount: String(amountMillimes),
          success_link: successUrl,
          fail_link: failUrl,
          webhook: webhookUrl,
          webhook_version: 1,
          developer_tracking_id: orderNumber,
          session_timeout_secs: lifespanMinutes * 60,
          accept_card: true,
        }),
      });
      const result = data?.result;
      if (!result?.success || !result.link || !result.payment_id) throw new Error('Flouci returned no payment link');
      return { reference: String(result.payment_id), payUrl: String(result.link) };
    },
    async getPayment(reference) {
      const data = await http(BASE_URL + '/verify_payment/' + encodeURIComponent(reference), { headers });
      if (!data?.success || !data.result) throw new Error('Flouci returned no payment');
      const s = data.result.status;
      const status = s === 'SUCCESS' ? 'paid' : s === 'PENDING' ? 'pending' : 'failed';
      return { status, amountMillimes: Number(data.result.amount), orderNumber: data.result.developer_tracking_id || null };
    },
    // Flouci webhook v1 calls GET <webhook>?payment_id=<id>&success=<True|False>
    referenceFromWebhook: req => (typeof req.query.payment_id === 'string' ? req.query.payment_id : ''),
  };
}
module.exports = { createFlouci };
