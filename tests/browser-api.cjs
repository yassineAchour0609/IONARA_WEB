// The demo catalog seeds the temporary database (the shop itself starts empty).
process.env.CATALOG_SEED_FILE=require('path').join(__dirname,'..','backend','tests','fixtures','demo-catalog.json');
const db = require('../backend/config/db');
process.env.JWT_SECRET='isolated-browser-test-secret-at-least-32-characters';
process.env.CLIENT_URL='http://127.0.0.1:3100';
process.env.WHATSAPP_NUMBER='';
process.env.CONTACT_EMAIL='';
process.env.ADMIN_EMAILS='admin@example.com';
(async()=>{
  // Temporary in-memory PostgreSQL: never touches the shop database.
  await db.connectDB('pglite://memory');
  const server=require('../backend/app').listen(5101,'127.0.0.1');
  const close=async()=>{server.close();await db.closeDB();process.exit(0);};
  process.on('SIGTERM',close);process.on('SIGINT',close);
})().catch(err=>{console.error(err);process.exit(1);});
