// Online payment gateway selection. Disabled unless PAYMENT_PROVIDER and its credentials are set.
const { createKonnect } = require('./konnect');
const { createFlouci } = require('./flouci');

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
// Tests replace the HTTP client so no real gateway is called.
function setHttpClient(fn) { httpImpl = fn || defaultHttp; }

const factories = { konnect: createKonnect, flouci: createFlouci };

function getProvider(env = process.env) {
  const name = (env.PAYMENT_PROVIDER || '').trim().toLowerCase();
  const factory = factories[name];
  if (!factory) return null;
  const provider = factory(env, (url, options) => httpImpl(url, options));
  return provider.configured ? provider : null;
}

// Public origin used for return links and webhooks (the Next.js site, which proxies /api).
function publicUrl(env = process.env) {
  return (env.PAYMENT_PUBLIC_URL || env.CLIENT_URL || 'http://localhost:3000').replace(/\/+$/, '');
}

module.exports = { getProvider, publicUrl, setHttpClient };
