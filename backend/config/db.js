const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const { PGlite } = require('@electric-sql/pglite');

const DEFAULT_LOCAL_PG_URI = 'pglite://./data/ionara_pg';
const SCHEMA_SQL = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');

let generation = 0;
let state = {
  connected: false,
  mode: null,
  pool: null,
  pglite: null,
  uri: null
};

function resolveDatabaseUri(overrideUri) {
  return overrideUri
    || process.env.DATABASE_URL
    || process.env.POSTGRES_URL
    || DEFAULT_LOCAL_PG_URI;
}

function buildPgPoolConfig(connectionString) {
  const needsSsl = /sslmode=(require|verify-ca|verify-full)/i.test(connectionString)
    || process.env.PGSSLMODE === 'require'
    || /supabase\.co|neon\.tech|render\.com|railway\.app/i.test(connectionString);

  return {
    connectionString,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    max: 10,
    ...(needsSsl ? { ssl: { rejectUnauthorized: false } } : {})
  };
}

async function connectDB(overrideUri) {
  const uri = resolveDatabaseUri(overrideUri);
  if (state.connected && state.uri === uri) {
    return state;
  }

  await closeDB();

  if (uri.startsWith('pglite://')) {
    const rawTarget = uri.slice('pglite://'.length).trim();
    let instance;
    if (!rawTarget || rawTarget === 'memory' || rawTarget === ':memory:') {
      instance = new PGlite();
    } else {
      const resolvedDir = path.isAbsolute(rawTarget)
        ? rawTarget
        : path.resolve(__dirname, '..', rawTarget);
      fs.mkdirSync(resolvedDir, { recursive: true });
      instance = new PGlite(resolvedDir);
    }

    await instance.waitReady;
    await instance.exec(SCHEMA_SQL);
    state = { connected: true, mode: 'pglite', pool: null, pglite: instance, uri };
    generation += 1;
    return state;
  }

  const pool = new Pool(buildPgPoolConfig(uri));
  try {
    await pool.query(SCHEMA_SQL);
    state = { connected: true, mode: 'pg', pool, pglite: null, uri };
    generation += 1;
    return state;
  } catch (err) {
    await pool.end().catch(() => {});
    throw err;
  }
}

async function closeDB() {
  const prev = state;
  state = { connected: false, mode: null, pool: null, pglite: null, uri: null };

  if (prev.pool) {
    await prev.pool.end().catch(() => {});
  }
  if (prev.pglite) {
    await prev.pglite.close().catch(() => {});
  }
}

function isConnected() {
  return state.connected;
}

function getEngineName() {
  return state.mode === 'pg' ? 'postgresql' : state.mode === 'pglite' ? 'postgresql-embedded' : 'disconnected';
}

function assertConnected() {
  if (!state.connected) {
    const err = new Error('Database unavailable');
    err.status = 503;
    err.code = 'SERVICE_UNAVAILABLE';
    throw err;
  }
}

async function query(sql, params = []) {
  assertConnected();
  if (state.mode === 'pg') {
    return state.pool.query(sql, params);
  }
  return state.pglite.query(sql, params);
}

async function withTransaction(fn) {
  assertConnected();
  if (state.mode === 'pg') {
    const client = await state.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }
  return state.pglite.transaction(fn);
}

module.exports = {
  getGeneration: () => generation,
  connectDB,
  closeDB,
  isConnected,
  getEngineName,
  query,
  withTransaction
};
