// The shop starts with an empty catalog; the tests seed their temporary database with the former demo catalog.
process.env.CATALOG_SEED_FILE ||= require('node:path').join(__dirname, 'fixtures', 'demo-catalog.json');
process.env.DATA_ENCRYPTION_KEY ||= 'a'.repeat(64);
// ADMIN_EMAILS only promotes an address once it is proved (Google, Discord or a reset link): tests prove it directly.
exports.proveEmail = email => require('../config/db').query('UPDATE users SET email_verified = TRUE WHERE email = $1', [email]);
