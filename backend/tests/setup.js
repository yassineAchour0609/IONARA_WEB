// The shop starts with an empty catalog; the tests seed their temporary database with the former demo catalog.
process.env.CATALOG_SEED_FILE ||= require('node:path').join(__dirname, 'fixtures', 'demo-catalog.json');
