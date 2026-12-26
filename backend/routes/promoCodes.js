const router = require('express').Router();
const { rateLimit } = require('express-rate-limit');
const { resolvePromo } = require('../lib/promo');
const { ApiError, asyncRoute } = require('../lib/errors');

// Checks a code typed in the cart. Few tries per visitor, so codes cannot be guessed one after the other.
const limiter = rateLimit({ windowMs: 60 * 1000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false, message: { code: 'RATE_LIMITED' } });

router.post('/check', limiter, asyncRoute(async (req, res) => {
  const promo = await resolvePromo(req.body.code);
  if (!promo) throw new ApiError(400, 'INVALID_PROMO');
  res.json({ promo });
}));

module.exports = router;
