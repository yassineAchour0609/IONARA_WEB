// Usage: npm run make-admin -- someone@example.com
// Gives the admin role to an existing account (create it on the site first, with a password or with Google).
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const db = require('../config/db');
const User = require('../models/User');

(async () => {
  const email = (process.argv[2] || '').trim().toLowerCase();
  if (!email) { console.error('Usage: npm run make-admin -- email@example.com'); process.exit(1); }
  await db.connectDB();
  const user = await User.setRole(email, 'admin');
  await db.closeDB();
  if (!user) { console.error(`No account found for ${email}. Create it on the site first, then run this again.`); process.exit(1); }
  console.log(`${email} is now an administrator. Open /admin on the site.`);
})().catch(async err => { console.error(err.message); await db.closeDB(); process.exit(1); });
