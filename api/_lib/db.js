// @ts-check
/**
 * Postgres access (Neon on Vercel, any Postgres locally) + automatic schema setup.
 *
 * The first request after a deployment creates missing tables, loads the starter content
 * (only into empty tables) and creates the first admin from ADMIN_EMAIL / ADMIN_PASSWORD.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import { attachDatabasePool } from '@vercel/functions';
import { HttpError } from './http.js';
import { DATA_MIGRATIONS, EXTRA_DDL } from './schema.js';
import { BIZ_ITEMS_SEED } from './biz-seed.js';

// Return DATE / TIMESTAMP columns as plain strings (same format as the MySQL version) and counts as numbers.
pg.types.setTypeParser(1082, (v) => v);
pg.types.setTypeParser(1114, (v) => v.slice(0, 19));
pg.types.setTypeParser(1184, (v) => v.slice(0, 19));
pg.types.setTypeParser(20, (v) => parseInt(v, 10));
pg.types.setTypeParser(1700, (v) => Number.parseFloat(v)); // NUMERIC (money, quantities)

/** Unix time, in SQL. */
export const NOW = 'EXTRACT(EPOCH FROM now())::int';

/** Connection string from the Neon / Vercel Postgres integration (custom prefixes included). */
export function databaseUrl() {
  const env = process.env;
  if (env.DATABASE_URL) return env.DATABASE_URL;
  if (env.POSTGRES_URL) return env.POSTGRES_URL;
  const found = Object.entries(env).find(([k, v]) => v && /_(DATABASE_URL|POSTGRES_URL)$/.test(k));
  return found ? String(found[1]) : '';
}

/** @type {pg.Pool | null} */
let pool = null;

export function getPool() {
  if (pool) return pool;
  const url = databaseUrl();
  if (!url) throw new HttpError(503, 'database_not_configured');
  const local = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url) || url.includes('host=/');
  pool = new pg.Pool({
    connectionString: url,
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    ssl: local || /sslmode=disable/.test(url) ? undefined : { rejectUnauthorized: true },
  });
  pool.on('error', (e) => console.error('PSIPROD db pool error:', e.message));
  try {
    attachDatabasePool(pool); // lets Vercel close idle connections before the function is suspended
  } catch {
    /* not on Vercel */
  }
  return pool;
}

/**
 * @param {string} sql
 * @param {unknown[]} [params]
 */
export async function query(sql, params = []) {
  await ready();
  return getPool().query(sql, params);
}

/** @param {string} sql @param {unknown[]} [params] */
export async function rows(sql, params) {
  return (await query(sql, params)).rows;
}

/** @param {string} sql @param {unknown[]} [params] */
export async function one(sql, params) {
  return (await query(sql, params)).rows[0] || null;
}

/** @param {string} sql @param {unknown[]} [params] */
export async function scalar(sql, params) {
  const r = (await query(sql, params)).rows[0];
  return r ? Object.values(r)[0] : null;
}

// ------------------------------------------------------------------ schema

const SCHEMA_VERSION = 1;

const TS = 'TIMESTAMP(0) NOT NULL DEFAULT LOCALTIMESTAMP(0)';
const tr = (/** @type {string} */ name, /** @type {string} */ type) => ['en', 'fr', 'ar'].map((l) => `${name}_${l} ${type}`).join(', ');
const V = (/** @type {number} */ n) => `VARCHAR(${n}) NOT NULL DEFAULT ''`;

const DDL = [
  `CREATE TABLE IF NOT EXISTS users (id SERIAL PRIMARY KEY, name VARCHAR(120) NOT NULL, email VARCHAR(190) NOT NULL UNIQUE, password_hash VARCHAR(255) NOT NULL, role VARCHAR(20) NOT NULL DEFAULT 'admin', last_login_at TIMESTAMP(0) NULL, created_at ${TS})`,
  `CREATE TABLE IF NOT EXISTS settings ("key" VARCHAR(100) PRIMARY KEY, value TEXT)`,
  `CREATE TABLE IF NOT EXISTS texts ("key" VARCHAR(120) PRIMARY KEY, grp VARCHAR(60) NOT NULL DEFAULT 'General', label VARCHAR(190) NOT NULL DEFAULT '', kind VARCHAR(20) NOT NULL DEFAULT 'text', en TEXT, fr TEXT, ar TEXT, sort INT NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS services (id SERIAL PRIMARY KEY, slug VARCHAR(160) NOT NULL UNIQUE, icon ${V(60)}, image ${V(255)}, ${tr('title', V(190))}, ${tr('summary', 'TEXT')}, ${tr('body', 'TEXT')}, ${tr('deliverables', 'TEXT')}, sort INT NOT NULL DEFAULT 0, active BOOLEAN NOT NULL DEFAULT true, created_at ${TS}, updated_at ${TS})`,
  `CREATE TABLE IF NOT EXISTS projects (id SERIAL PRIMARY KEY, slug VARCHAR(160) NOT NULL UNIQUE, service_id INT NULL, client ${V(190)}, year ${V(10)}, ${tr('title', V(190))}, ${tr('location', V(190))}, ${tr('summary', 'TEXT')}, ${tr('body', 'TEXT')}, cover ${V(255)}, gallery TEXT, video_url ${V(255)}, featured BOOLEAN NOT NULL DEFAULT false, sort INT NOT NULL DEFAULT 0, active BOOLEAN NOT NULL DEFAULT true, created_at ${TS}, updated_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_projects_service ON projects (service_id)`,
  `CREATE TABLE IF NOT EXISTS clients (id SERIAL PRIMARY KEY, name ${V(190)}, logo ${V(255)}, url ${V(255)}, sort INT NOT NULL DEFAULT 0, active BOOLEAN NOT NULL DEFAULT true)`,
  `CREATE TABLE IF NOT EXISTS milestones (id SERIAL PRIMARY KEY, year ${V(10)}, ${tr('place', V(190))}, ${tr('text', 'TEXT')}, sort INT NOT NULL DEFAULT 0, active BOOLEAN NOT NULL DEFAULT true)`,
  `CREATE TABLE IF NOT EXISTS team (id SERIAL PRIMARY KEY, name ${V(190)}, ${tr('role', V(190))}, ${tr('bio', 'TEXT')}, photo ${V(255)}, sort INT NOT NULL DEFAULT 0, active BOOLEAN NOT NULL DEFAULT true)`,
  `CREATE TABLE IF NOT EXISTS testimonials (id SERIAL PRIMARY KEY, name ${V(190)}, company ${V(190)}, ${tr('quote', 'TEXT')}, photo ${V(255)}, sort INT NOT NULL DEFAULT 0, active BOOLEAN NOT NULL DEFAULT true)`,
  `CREATE TABLE IF NOT EXISTS productions (id SERIAL PRIMARY KEY, slug VARCHAR(160) NOT NULL UNIQUE, ${tr('title', V(190))}, ${tr('kind', V(190))}, ${tr('summary', 'TEXT')}, ${tr('body', 'TEXT')}, cover ${V(255)}, logo ${V(255)}, channel_url ${V(255)}, video_url ${V(255)}, gallery TEXT, sort INT NOT NULL DEFAULT 0, active BOOLEAN NOT NULL DEFAULT true, created_at ${TS}, updated_at ${TS})`,
  `CREATE TABLE IF NOT EXISTS artists (id SERIAL PRIMARY KEY, name ${V(190)}, ${tr('genre', V(190))}, photo ${V(255)}, url ${V(255)}, sort INT NOT NULL DEFAULT 0, active BOOLEAN NOT NULL DEFAULT true)`,
  `CREATE TABLE IF NOT EXISTS posts (id SERIAL PRIMARY KEY, slug VARCHAR(160) NOT NULL UNIQUE, service_id INT NULL, ${tr('title', V(255))}, ${tr('excerpt', 'TEXT')}, ${tr('body', 'TEXT')}, cover ${V(255)}, published_at DATE NULL, sort INT NOT NULL DEFAULT 0, active BOOLEAN NOT NULL DEFAULT true, created_at ${TS}, updated_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_posts_service ON posts (service_id)`,
  `CREATE TABLE IF NOT EXISTS pages (id SERIAL PRIMARY KEY, slug VARCHAR(160) NOT NULL UNIQUE, ${tr('title', V(255))}, ${tr('body', 'TEXT')}, sort INT NOT NULL DEFAULT 0, active BOOLEAN NOT NULL DEFAULT true, updated_at ${TS})`,
  `CREATE TABLE IF NOT EXISTS messages (id SERIAL PRIMARY KEY, name ${V(190)}, email ${V(190)}, phone ${V(60)}, company ${V(190)}, service ${V(190)}, budget ${V(60)}, message TEXT, lang VARCHAR(5) NOT NULL DEFAULT 'en', ip ${V(45)}, is_read BOOLEAN NOT NULL DEFAULT false, created_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_messages_created ON messages (created_at)`,
  `CREATE TABLE IF NOT EXISTS media (id SERIAL PRIMARY KEY, path VARCHAR(500) NOT NULL, original_name ${V(255)}, mime ${V(100)}, size BIGINT NOT NULL DEFAULT 0, width INT NOT NULL DEFAULT 0, height INT NOT NULL DEFAULT 0, created_at ${TS})`,
  `CREATE TABLE IF NOT EXISTS rate_limits (id SERIAL PRIMARY KEY, bucket VARCHAR(40) NOT NULL, ip VARCHAR(45) NOT NULL, created_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_rate ON rate_limits (bucket, ip, created_at)`,
];

/** Starter content shipped with the site (the same files the front end falls back to). */
function readSeed(/** @type {string} */ name) {
  const candidates = [
    path.join(process.cwd(), 'frontend/src/content', name),
    new URL(`../../frontend/src/content/${name}`, import.meta.url),
  ];
  for (const file of candidates) {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      /* try next */
    }
  }
  throw new Error(`Seed file ${name} not found`);
}

/**
 * Insert rows into an empty table (existing content is never touched).
 * @param {pg.PoolClient} c @param {string} table @param {any[]} list @param {(row: any) => any} [map]
 */
async function seedTable(c, table, list, map) {
  if (!Array.isArray(list) || !list.length) return;
  const count = (await c.query(`SELECT COUNT(*) AS n FROM ${table}`)).rows[0].n;
  if (count > 0) return;
  const cols = new Set((await c.query(`SELECT column_name FROM information_schema.columns WHERE table_name = $1`, [table])).rows.map((r) => r.column_name));
  for (const [i, raw] of list.entries()) {
    const row = map ? map({ ...raw }) : { ...raw };
    if (row.sort === undefined && cols.has('sort')) row.sort = i + 1;
    const keys = Object.keys(row).filter((k) => k !== 'id' && cols.has(k));
    const vals = keys.map((k) => (Array.isArray(row[k]) || (row[k] && typeof row[k] === 'object') ? JSON.stringify(row[k]) : row[k]));
    await c.query(
      `INSERT INTO ${table} (${keys.map((k) => `"${k}"`).join(', ')}) VALUES (${keys.map((_, j) => `$${j + 1}`).join(', ')})`,
      vals,
    );
  }
}

/**
 * Texts and settings: add missing keys only, never overwrite edited copy. Runs on install and
 * again whenever a deployment ships different default texts/settings (new keys appear in /admin).
 * @param {pg.PoolClient} c
 * @param {any} content
 * @param {any[]} texts
 */
async function addMissingTextsAndSettings(c, content, texts) {
  // One round trip each: this runs on the first request after a deployment, while the other requests wait.
  await c.query(
    `INSERT INTO texts ("key", grp, label, kind, en, fr, ar, sort)
     SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::int[]) ON CONFLICT ("key") DO NOTHING`,
    [
      texts.map((t) => t.key),
      texts.map((t) => t.group || 'General'),
      texts.map((t) => t.label || t.key),
      texts.map((t) => t.kind || 'text'),
      texts.map((t) => t.en || ''),
      texts.map((t) => t.fr || ''),
      texts.map((t) => t.ar || ''),
      texts.map((_, i) => i + 1),
    ],
  );
  const settings = { ...(content.settings || {}), default_lang: process.env.DEFAULT_LANG || 'en' };
  await c.query(`INSERT INTO settings ("key", value) SELECT * FROM unnest($1::text[], $2::text[]) ON CONFLICT ("key") DO NOTHING`, [Object.keys(settings), Object.values(settings).map((v) => JSON.stringify(v))]);
}

/** Fingerprint of the bundled default texts and settings. @param {any} content @param {any[]} texts */
function seedHash(content, texts) {
  return crypto.createHash('sha256').update(JSON.stringify([texts, content.settings || {}])).digest('hex').slice(0, 32);
}

/** @param {pg.PoolClient} c @param {any} content @param {any[]} texts */
async function migrate(c, content, texts) {
  for (const sql of DDL) await c.query(sql);
  await addMissingTextsAndSettings(c, content, texts);

  await seedTable(c, 'services', content.services);
  /** @type {Record<string, number>} */
  const serviceIds = {};
  for (const s of (await c.query('SELECT id, slug FROM services')).rows) serviceIds[s.slug] = s.id;
  const withService = (/** @type {any} */ row) => {
    if ('service' in row) {
      row.service_id = serviceIds[row.service] ?? null;
      delete row.service;
    }
    return row;
  };
  await seedTable(c, 'projects', content.projects, withService);
  await seedTable(c, 'posts', content.posts, withService);
  for (const table of ['clients', 'milestones', 'team', 'testimonials', 'productions', 'artists', 'pages']) {
    await seedTable(c, table, content[table]);
  }
}

/** Fingerprint of the additional DDL (schema.js): it runs again whenever a deployment changes it. */
const extraDdlHash = () =>
  crypto.createHash('sha256').update(EXTRA_DDL.join(';') + '|' + DATA_MIGRATIONS.map((m) => m.id).join(',')).digest('hex').slice(0, 32);

/**
 * Tables and columns added after the first release, plus one-time starter data for them.
 * @param {pg.PoolClient} c
 */
async function migrateExtra(c) {
  await c.query(EXTRA_DDL.join(';\n')); // one round trip, as above
  const flag = (await c.query(`SELECT value FROM meta WHERE "key" = 'seeded_biz_items'`)).rows[0];
  if (!flag) {
    const n = (await c.query('SELECT COUNT(*) AS n FROM biz_items')).rows[0].n;
    if (n === 0) {
      for (const it of BIZ_ITEMS_SEED) {
        await c.query(
          'INSERT INTO biz_items (ref, name, kind, category, description, unit, price, tax_rate, track_stock, stock_initial, stock_min) VALUES ($1,$2,$3,$4,$5,$6,$7,20,$8,$9,$10)',
          [it.ref, it.name, it.kind, it.category, it.description || '', it.unit, it.price, !!it.track_stock, it.stock_initial || 0, it.stock_min || 0],
        );
      }
    }
    await c.query(`INSERT INTO meta ("key", value) VALUES ('seeded_biz_items', '1') ON CONFLICT ("key") DO NOTHING`);
  }
  for (const m of DATA_MIGRATIONS) {
    const key = `data_migration_${m.id}`;
    if ((await c.query(`SELECT 1 FROM meta WHERE "key" = $1`, [key])).rows.length) continue;
    await m.run(c);
    await c.query(`INSERT INTO meta ("key", value) VALUES ($1, '1')`, [key]);
  }
}

/** First admin account, from the ADMIN_EMAIL / ADMIN_PASSWORD environment variables. @param {pg.PoolClient} c */
async function ensureAdmin(c) {
  const users = (await c.query('SELECT COUNT(*) AS n FROM users')).rows[0].n;
  if (users > 0) return;
  const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = String(process.env.ADMIN_PASSWORD || '');
  if (!email || password.length < 8) return;
  const name = String(process.env.ADMIN_NAME || 'Admin').trim() || 'Admin';
  await c.query('INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING', [name, email, await bcrypt.hash(password, 12)]);
  await c.query(`INSERT INTO settings ("key", value) VALUES ('notify_email', $1) ON CONFLICT ("key") DO NOTHING`, [JSON.stringify(email)]);
  console.log('PSIPROD: first admin account created for', email);
}

/** @type {Promise<void> | null} */
let readyPromise = null;
/** @type {string} */
let sessionSecret = '';

/**
 * What this deployment expects to find in the database. Each fingerprint is recorded under its own key, so
 * two deployments that are live at the same time never undo each other's record and set up again and again.
 */
function setupPlan() {
  const content = readSeed('content.json');
  const texts = readSeed('texts.json');
  const seed = seedHash(content, texts);
  const ddl = extraDdlHash();
  return { content, texts, seed, ddl, seedKey: `seed_hash_${seed}`, ddlKey: `extra_ddl_hash_${ddl}` };
}

/**
 * @param {pg.Pool | pg.PoolClient} c
 * @param {ReturnType<typeof setupPlan>} plan
 */
async function setupState(c, plan) {
  const list = (await c.query(`SELECT "key", value FROM meta WHERE "key" = ANY($1)`, [
    ['schema_version', 'session_secret', 'seed_hash', 'extra_ddl_hash', plan.seedKey, plan.ddlKey],
  ])).rows;
  /** @type {Record<string, string>} */
  const meta = Object.fromEntries(list.map((r) => [r.key, r.value]));
  return {
    schema: Number(meta.schema_version || 0) >= SCHEMA_VERSION,
    // seed_hash and extra_ddl_hash: single records written by earlier versions of this file.
    seed: plan.seedKey in meta || meta.seed_hash === plan.seed,
    ddl: plan.ddlKey in meta || meta.extra_ddl_hash === plan.ddl,
    secret: meta.session_secret || '',
  };
}

/** True when the database is already set up for this deployment. No lock, no transaction: a new instance never waits for another. @param {ReturnType<typeof setupPlan>} plan */
async function alreadySetUp(plan) {
  try {
    const db = getPool();
    const [state, users] = await Promise.all([setupState(db, plan), db.query('SELECT EXISTS (SELECT 1 FROM users) AS found')]);
    if (!state.schema || !state.seed || !state.ddl || !state.secret || !users.rows[0].found) return false;
    sessionSecret = process.env.SESSION_SECRET || state.secret;
    return true;
  } catch (e) {
    if (/** @type {any} */ (e)?.code === '42P01') return false; // empty database: no tables yet
    throw e;
  }
}

/** Runs once per function instance: schema, starter content, first admin, session secret. */
export function ready() {
  if (!readyPromise) {
    readyPromise = (async () => {
      const plan = setupPlan();
      if (await alreadySetUp(plan)) return;
      const c = await getPool().connect();
      try {
        await c.query('BEGIN');
        await c.query('SELECT pg_advisory_xact_lock(4827101)'); // one deployment instance migrates at a time
        await c.query(`CREATE TABLE IF NOT EXISTS meta ("key" VARCHAR(60) PRIMARY KEY, value TEXT)`);
        const state = await setupState(c, plan); // read again: another instance may have done it while this one waited
        const record = (/** @type {string} */ key, /** @type {string} */ value) =>
          c.query(`INSERT INTO meta ("key", value) VALUES ($1, $2) ON CONFLICT ("key") DO UPDATE SET value = EXCLUDED.value`, [key, value]);
        if (!state.schema) {
          await migrate(c, plan.content, plan.texts);
          await record('schema_version', String(SCHEMA_VERSION));
        } else if (!state.seed) {
          await addMissingTextsAndSettings(c, plan.content, plan.texts);
        }
        if (!state.seed) await record(plan.seedKey, '1');
        if (!state.ddl) {
          await migrateExtra(c);
          await record(plan.ddlKey, '1');
        }
        let { secret } = state;
        if (!secret) {
          secret = crypto.randomBytes(32).toString('hex');
          await c.query(`INSERT INTO meta ("key", value) VALUES ('session_secret', $1)`, [secret]);
        }
        sessionSecret = process.env.SESSION_SECRET || secret;
        await ensureAdmin(c);
        await c.query('COMMIT');
      } catch (e) {
        await c.query('ROLLBACK').catch(() => {});
        throw e;
      } finally {
        c.release();
      }
    })().catch((e) => {
      readyPromise = null; // retry on the next request
      if (e instanceof HttpError) throw e;
      console.error('PSIPROD database setup failed:', e);
      throw new HttpError(503, 'database_unavailable');
    });
  }
  return readyPromise;
}

export async function getSessionSecret() {
  await ready();
  return sessionSecret;
}

// ------------------------------------------------------------------ settings

export async function settingsAll() {
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const r of await rows(`SELECT "key", value FROM settings`)) {
    try {
      out[r.key] = JSON.parse(r.value);
    } catch {
      out[r.key] = r.value;
    }
  }
  return out;
}

/** @param {string} key @param {unknown} value */
export async function settingSet(key, value) {
  await query(`INSERT INTO settings ("key", value) VALUES ($1, $2) ON CONFLICT ("key") DO UPDATE SET value = EXCLUDED.value`, [key, JSON.stringify(value)]);
}

/** DB-backed rate limiter: false when the limit is exceeded. */
export async function rateLimit(/** @type {string} */ bucket, /** @type {string} */ ip, /** @type {number} */ max, /** @type {number} */ windowSeconds) {
  await query(`DELETE FROM rate_limits WHERE created_at < LOCALTIMESTAMP - INTERVAL '1 day'`);
  const n = await scalar(`SELECT COUNT(*) FROM rate_limits WHERE bucket = $1 AND ip = $2 AND created_at > LOCALTIMESTAMP - make_interval(secs => $3)`, [bucket, ip, windowSeconds]);
  if (Number(n) >= max) return false;
  await query('INSERT INTO rate_limits (bucket, ip) VALUES ($1, $2)', [bucket, ip]);
  return true;
}

export async function rateLimitClear(/** @type {string} */ bucket, /** @type {string} */ ip) {
  await query('DELETE FROM rate_limits WHERE bucket = $1 AND ip = $2', [bucket, ip]);
}
