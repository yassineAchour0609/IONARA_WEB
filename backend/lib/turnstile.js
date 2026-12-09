const { ApiError } = require('./errors');
const settings = require('./settings');

// Cloudflare Turnstile is active only when both keys are set (admin panel or backend/.env).
async function siteKey() {
  const [site, secret] = await Promise.all([settings.get('turnstileSiteKey'), settings.get('turnstileSecretKey')]);
  return site && secret ? site : '';
}

// Checks the token produced by the widget with Cloudflare. Does nothing while Turnstile is off.
async function verify(req) {
  const [site, secret] = await Promise.all([settings.get('turnstileSiteKey'), settings.get('turnstileSecretKey')]);
  if (!site || !secret) return;
  const token = req.body?.turnstileToken;
  if (typeof token !== 'string' || !token || token.length > 2048) throw new ApiError(400, 'CAPTCHA_FAILED');
  let result;
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret, response: token, ...(req.ip ? { remoteip: req.ip } : {}) }),
      signal: AbortSignal.timeout(10000),
    });
    result = await response.json();
  } catch { throw new ApiError(503, 'CAPTCHA_FAILED'); }
  if (result?.success !== true) throw new ApiError(400, 'CAPTCHA_FAILED');
}

module.exports = { siteKey, verify };
