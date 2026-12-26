// Database access. Production uses Postgres through the connection string the hosting sets
// (DATABASE_URL_POOLED, DATABASE_URL or POSTGRES_URL). Local work and tests can use an in-process Postgres
// (PGlite) by setting LOCAL_DB=memory or LOCAL_DB=<folder>; that package is a dev dependency only.
let ready;

const connection = () => process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
export const dbConfigured = () => Boolean(connection() || process.env.LOCAL_DB);

const SCHEMA = [
  `create table if not exists scam_reports (
     id uuid primary key,
     created_at timestamptz not null default now(),
     updated_at timestamptz,
     status text not null default 'new',
     channel text not null,
     description text not null,
     loss_band text not null default 'not_said',
     state text,
     indicators jsonb not null default '{}'::jsonb,
     analysis jsonb not null default '{}'::jsonb,
     contact_email text,
     consent boolean not null,
     ip_hash text,
     admin_note text
   )`,
  `create index if not exists scam_reports_created_idx on scam_reports (created_at desc)`,
  `create index if not exists scam_reports_status_idx on scam_reports (status)`,
  `create table if not exists checker_rules (
     id uuid primary key,
     created_at timestamptz not null default now(),
     phrase text not null,
     label text not null,
     weight integer not null default 5,
     pattern_key text,
     technique_ids jsonb not null default '[]'::jsonb,
     enabled boolean not null default true
   )`,
  `create table if not exists usage_counters (
     day date not null,
     name text not null,
     count integer not null default 0,
     primary key (day, name)
   )`,
  // The case desk (lib/cases.js): one row per case, and one row per identifier named in it so that
  // two cases naming the same number, account or link can be found together.
  `create table if not exists cases (
     id uuid primary key,
     ref text not null,
     created_at timestamptz not null default now(),
     updated_at timestamptz,
     status text not null default 'open',
     title text not null,
     narrative text not null,
     complainant jsonb not null default '{}'::jsonb,
     incident_at text,
     channel text not null default 'other',
     amount_lost numeric,
     case_type text not null default 'other',
     analysis jsonb not null default '{}'::jsonb,
     entities jsonb not null default '[]'::jsonb,
     ai_notes jsonb,
     checklist jsonb not null default '{}'::jsonb,
     notes jsonb not null default '[]'::jsonb
   )`,
  `create index if not exists cases_created_idx on cases (created_at desc)`,
  `create table if not exists case_entities (
     case_id uuid not null,
     kind text not null,
     value text not null,
     primary key (case_id, kind, value)
   )`,
  `create index if not exists case_entities_value_idx on case_entities (kind, value)`
];

async function open() {
  const url = connection();
  let db;
  if (url) {
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({ connectionString: url, max: 5, idleTimeoutMillis: 5000, connectionTimeoutMillis: 8000 });
    try { const { attachDatabasePool } = await import('@vercel/functions'); attachDatabasePool(pool); } catch { /* not on Vercel */ }
    db = pool;
  } else if (process.env.LOCAL_DB) {
    // The name is assembled at run time so the production bundle never pulls this dev-only package in.
    const name = ['@electric-sql', 'pglite'].join('/');
    const { PGlite } = await import(name);
    db = process.env.LOCAL_DB === 'memory' ? new PGlite() : new PGlite(process.env.LOCAL_DB);
  } else {
    const err = new Error('No database is configured.');
    err.code = 'DB_NOT_CONFIGURED';
    throw err;
  }
  for (const statement of SCHEMA) await db.query(statement);
  return db;
}

export async function query(text, params = []) {
  if (!ready) ready = open().catch(err => { ready = undefined; throw err; });
  const db = await ready;
  const result = await db.query(text, params);
  return result.rows;
}

// For tests: forget the open database so the next query opens a fresh one.
export async function closeDb() {
  if (!ready) return;
  const db = await ready.catch(() => null);
  ready = undefined;
  if (db && typeof db.end === 'function') await db.end(); else if (db && typeof db.close === 'function') await db.close();
}
