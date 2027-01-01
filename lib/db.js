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
  `create index if not exists case_entities_value_idx on case_entities (kind, value)`,
  // The intelligence desk (lib/intel.js). An identifier in a case can be the other side's, the complainant's own, or of no use;
  // only the other side's is ever linked or scored. role_by says whether the words around it or a person decided.
  `alter table case_entities add column if not exists role text not null default 'other'`,
  `alter table case_entities add column if not exists role_by text not null default 'auto'`,
  `alter table cases add column if not exists roles_read boolean not null default false`,
  `alter table scam_reports add column if not exists entities_read boolean not null default false`,
  `create table if not exists report_entities (
     report_id uuid not null,
     kind text not null,
     value text not null,
     primary key (report_id, kind, value)
   )`,
  `create index if not exists report_entities_value_idx on report_entities (kind, value)`,
  // What reviewers decided about an identifier, and which outside lists named it.
  `create table if not exists indicators (
     id uuid primary key,
     kind text not null,
     value text not null,
     created_at timestamptz not null default now(),
     updated_at timestamptz,
     status text not null default 'watch',
     source_grade text,
     info_grade integer,
     note text,
     tags jsonb not null default '[]'::jsonb,
     sources jsonb not null default '[]'::jsonb,
     unique (kind, value)
   )`,
  `create table if not exists intel_dismissed (key text primary key, at timestamptz not null default now())`,
  `create table if not exists intel_log (id uuid primary key, at timestamptz not null default now(), action text not null, detail jsonb not null default '{}'::jsonb)`,
  `create index if not exists intel_log_at_idx on intel_log (at desc)`,
  // The forensics desk (lib/scans.js): one row per phone scan. "record" is what the phone said, "sha256" is the fingerprint of that record,
  // and "result" is what the rules made of it. scan_apps finds the same bad app on two phones.
  `create table if not exists phone_scans (
     id uuid primary key,
     ref text not null,
     created_at timestamptz not null default now(),
     case_id uuid,
     device text not null default '',
     level integer not null default 0,
     record jsonb not null,
     result jsonb not null,
     sha256 text not null,
     ai_notes jsonb,
     note text
   )`,
  `create index if not exists phone_scans_created_idx on phone_scans (created_at desc)`,
  `create index if not exists phone_scans_case_idx on phone_scans (case_id)`,
  `create table if not exists scan_apps (scan_id uuid not null, package text not null, sha256 text not null default '', label text, level integer not null, primary key (scan_id, package, sha256))`,
  `create index if not exists scan_apps_package_idx on scan_apps (package)`,
  // Choices made on the site, such as which AI model to use, and the marks each model got in its test.
  // People who may sign in with a key of their own (lib/people.js). Only the fingerprint of a key is kept.
  `create table if not exists people (id uuid primary key, name text not null, role text not null default 'viewer', key_hash text not null unique, created_at timestamptz not null default now(), created_by text, last_seen timestamptz, off boolean not null default false)`,
  // Files that belong to a case (lib/evidence.js). "data" is the file exactly as it came; the log says who added, opened or read it.
  `create table if not exists evidence (id uuid primary key, case_id uuid not null, ref text not null, created_at timestamptz not null default now(), added_by text, name text not null, kind text not null, size integer not null, sha256 text not null, data bytea, text text not null default '', facts jsonb not null default '{}'::jsonb, note text)`,
  `create index if not exists evidence_case_idx on evidence (case_id)`,
  `create table if not exists evidence_log (id uuid primary key, evidence_id uuid not null, case_id uuid not null, at timestamptz not null default now(), who text, action text not null, detail text)`,
  `create index if not exists evidence_log_idx on evidence_log (evidence_id)`,
  // The agent (lib/agent.js): every run with every step, what it proposed and who decided, and what investigators taught it.
  `create table if not exists agent_runs (id uuid primary key, ref text not null, case_id uuid not null, created_at timestamptz not null default now(), who text, goal text not null default '', team text not null, model text, status text not null, steps jsonb not null default '[]'::jsonb, report jsonb, ms integer not null default 0)`,
  `create index if not exists agent_runs_case_idx on agent_runs (case_id)`,
  `create table if not exists agent_proposals (id uuid primary key, run_id uuid not null, case_id uuid not null, created_at timestamptz not null default now(), kind text not null, payload jsonb not null, why text not null, status text not null default 'waiting', decided_by text, decided_at timestamptz, reason text)`,
  `create index if not exists agent_proposals_status_idx on agent_proposals (status)`,
  `create table if not exists agent_lessons (id uuid primary key, created_at timestamptz not null default now(), who text, about text not null default 'all', text text not null)`,
  `create table if not exists briefs (day date primary key, data jsonb not null, created_at timestamptz not null default now())`,
  // Cases that came from the help page with the person's yes (lib/companion.js). The code they come back with is kept only as a fingerprint.
  `alter table cases add column if not exists desk_message text`,
  `create table if not exists handovers (id uuid primary key, case_id uuid not null unique, code_hash text not null unique, created_at timestamptz not null default now(), lang text not null default 'en', contact text, ip_hash text, seen_at timestamptz)`,
  `create table if not exists settings (key text primary key, value jsonb not null, updated_at timestamptz not null default now())`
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
