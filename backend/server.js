require('dotenv').config({ path: require('path').join(__dirname, '.env') });
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32 || process.env.JWT_SECRET.includes('your_jwt')) {
  console.error('Set JWT_SECRET to a random secret of at least 32 characters in backend/.env.');
  process.exit(1);
}
// Key for the encryption at rest of stock credentials and API keys: created once and saved in backend/.env.
// Keep a copy of backend/.env with your backups: without this key the encrypted data cannot be read.
try {
  if (require('./lib/vault').ensureKey()) console.log('DATA_ENCRYPTION_KEY created in backend/.env. Back it up with your database.');
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
const { connectDB, closeDB, getEngineName } = require('./config/db');
const app = require('./app');
const PORT = process.env.PORT || 5000;

function startServer() {
  const admins = (process.env.ADMIN_EMAILS || '').split(',').map(e => e.trim()).filter(Boolean);
  console.log(admins.length
    ? `Admin panel: ${admins.length} email(s) in ADMIN_EMAILS become administrators when they sign in.`
    : 'Admin panel: ADMIN_EMAILS is empty in backend/.env, so nobody is promoted to admin automatically.');
  server = app.listen(PORT, '127.0.0.1', () => console.log(`IONARA API ready on http://127.0.0.1:${PORT}`));
}

// Graceful shutdown: the embedded database (PGlite) must be closed properly, otherwise its files can be
// left inconsistent and it refuses to start again. Ctrl+C, closing the window and the launcher's
// "shutdown" message all go through here.
let server = null;
let shuttingDown = false;
async function shutdown(reason) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Stopping the API (${reason}), closing the database...`);
  const force = setTimeout(() => process.exit(1), 8000);
  if (force.unref) force.unref();
  try {
    if (server) await new Promise(resolve => { server.close(() => resolve()); server.closeAllConnections?.(); });
    await closeDB();
    console.log('Database closed cleanly.');
  } catch (error) {
    console.error(`Shutdown error: ${error.message}`);
  }
  process.exit(0);
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(signal, () => shutdown(signal));
process.on('message', message => { if (message === 'shutdown') shutdown('launcher'); });

async function encryptLegacyData() {
  const accounts = await require('./models/Account').encryptLegacy();
  const secrets = await require('./lib/settings').encryptLegacy();
  if (accounts || secrets) console.log(`Encrypted at rest: ${accounts} stock account(s), ${secrets} secret setting(s).`);
}

connectDB()
  .then(async () => {
    console.log(`PostgreSQL connected (${getEngineName()}).`);
    // Seeds the products table from shared/catalog.json the first time, then serves the catalog from the database.
    await require('./lib/catalog').ensureLoaded();
    await encryptLegacyData();
    require('./lib/payments/trc20Watcher').startWatcher();
    require('./lib/reviewRequests').startReviewRequests();
    startServer();
  })
  .catch((err) => {
    console.warn(`[WARN] PostgreSQL non disponible (${err.message}). Lancement de l'API en mode catalogue.`);
    startServer();
    const interval = setInterval(async () => {
      try {
        await connectDB();
        await encryptLegacyData();
        require('./lib/reviewRequests').startReviewRequests();
        console.log('PostgreSQL connecte avec succes !');
        clearInterval(interval);
      } catch {}
    }, 15000);
    if (interval.unref) interval.unref();
  });
