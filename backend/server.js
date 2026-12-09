require('dotenv').config({ path: require('path').join(__dirname, '.env') });
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32 || process.env.JWT_SECRET.includes('your_jwt')) {
  console.error('Set JWT_SECRET to a random secret of at least 32 characters in backend/.env.');
  process.exit(1);
}
const { connectDB, getEngineName } = require('./config/db');
const app = require('./app');
const PORT = process.env.PORT || 5000;

function startServer() {
  const admins = (process.env.ADMIN_EMAILS || '').split(',').map(e => e.trim()).filter(Boolean);
  console.log(admins.length
    ? `Admin panel: ${admins.length} email(s) in ADMIN_EMAILS become administrators when they sign in.`
    : 'Admin panel: ADMIN_EMAILS is empty in backend/.env, so nobody is promoted to admin automatically.');
  app.listen(PORT, '127.0.0.1', () => console.log(`IONARA API ready on http://127.0.0.1:${PORT}`));
}

connectDB()
  .then(async () => {
    console.log(`PostgreSQL connected (${getEngineName()}).`);
    // Seeds the products table from shared/catalog.json the first time, then serves the catalog from the database.
    await require('./lib/catalog').ensureLoaded();
    require('./lib/payments/trc20Watcher').startWatcher();
    startServer();
  })
  .catch((err) => {
    console.warn(`[WARN] PostgreSQL non disponible (${err.message}). Lancement de l'API en mode catalogue.`);
    startServer();
    const interval = setInterval(async () => {
      try {
        await connectDB();
        console.log('PostgreSQL connecte avec succes !');
        clearInterval(interval);
      } catch {}
    }, 15000);
    if (interval.unref) interval.unref();
  });
