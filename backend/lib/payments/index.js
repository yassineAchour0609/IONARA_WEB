// Online payment gateway selection. Disabled unless a gateway and its credentials are configured,
// either in backend/.env (PAYMENT_PROVIDER + keys) or from the admin panel (Konnect keys).
const { createKonnect } = require('./konnect');
const { createFlouci } = require('./flouci');
const settings = require('../settings');

async function defaultHttp(url, options = {}) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(15000) });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(`Payment gateway HTTP ${response.status}`);
    error.gatewayStatus = response.status;
    throw error;
  }
  return data;
}

let httpImpl = defaultHttp;
// Tests replace the HTTP client so no real gateway or blockchain API is called.
function setHttpClient(fn) { httpImpl = fn || defaultHttp; }
const http = (url, options) => httpImpl(url, options);

const factories = { konnect: createKonnect, flouci: createFlouci };

async function getProvider(env = process.env) {
  const effective = { ...env };
  const [apiKey, walletId, konnectEnv] = await Promise.all([settings.stored('konnectApiKey'), settings.stored('konnectWalletId'), settings.stored('konnectEnv')]);
  if (apiKey && walletId) {
    Object.assign(effective, { PAYMENT_PROVIDER: 'konnect', KONNECT_API_KEY: apiKey, KONNECT_WALLET_ID: walletId, KONNECT_ENV: konnectEnv || env.KONNECT_ENV || 'sandbox' });
  }
  const name = (effective.PAYMENT_PROVIDER || '').trim().toLowerCase();
  const factory = factories[name];
  if (!factory) return null;
  const provider = factory(effective, http);
  return provider.configured ? provider : null;
}

// Public origin used for return links and webhooks (the Next.js site, which proxies /api).
function publicUrl(env = process.env) {
  return (env.PAYMENT_PUBLIC_URL || env.CLIENT_URL || 'http://localhost:3000').replace(/\/+$/, '');
}

module.exports = { getProvider, publicUrl, setHttpClient, http };
