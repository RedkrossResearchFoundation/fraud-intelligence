// Everything the app keeps: scam reports from the public, extra checker rules added by reviewers, and daily counters.
import { randomUUID } from 'node:crypto';
import { query } from './db.js';
import { redact } from './text.js';
import { patternByKey, techniqueById } from './matrix.js';
import { HttpError } from './http.js';

export const CHANNELS = ['call', 'sms', 'whatsapp', 'telegram', 'email', 'social_media', 'website', 'app', 'in_person', 'other'];
export const LOSS_BANDS = ['not_said', 'none', 'under_10k', '10k_to_1l', '1l_to_10l', 'over_10l'];
export const STATUSES = ['new', 'reviewed', 'useful', 'rejected'];

const iso = v => (v instanceof Date ? v.toISOString() : v ? new Date(v).toISOString() : null);
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const list = (v, max, each) => (Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[\n,]+/) : [])
  .map(x => text(String(x), each)).filter(Boolean).slice(0, max);
const isUuid = v => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

function reportRow(r) {
  return {
    id: r.id, created_at: iso(r.created_at), updated_at: iso(r.updated_at), status: r.status, channel: r.channel,
    description: r.description, loss_band: r.loss_band, state: r.state, indicators: r.indicators || {}, analysis: r.analysis || {},
    contact_email: r.contact_email, admin_note: r.admin_note
  };
}

// Checks a public report and returns the clean values to store. Throws HttpError(400) with a plain message.
export function cleanReport(body) {
  const description = text(body.description, 4000);
  if (description.length < 30) throw new HttpError(400, 'Please describe what happened in at least 30 characters.');
  if (body.consent !== true) throw new HttpError(400, 'Please tick the box to agree before sending the report.');
  const channel = CHANNELS.includes(body.channel) ? body.channel : 'other';
  const loss_band = LOSS_BANDS.includes(body.loss_band) ? body.loss_band : 'not_said';
  const email = text(body.contact_email, 160);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new HttpError(400, 'The email address does not look right. Leave it empty if you do not want a reply.');
  const src = body.indicators && typeof body.indicators === 'object' ? body.indicators : {};
  return {
    description: redact(description), channel, loss_band, state: text(body.state, 60) || null, contact_email: email || null,
    // What the fraudster used, as the reporter gave it. Kept private and never published.
    indicators: { phones: list(src.phones, 5, 24), payment_ids: list(src.payment_ids, 5, 80), links: list(src.links, 5, 200) }
  };
}

export async function createReport(clean, { analysis, ipHash }) {
  const id = randomUUID();
  await query(
    `insert into scam_reports (id, channel, description, loss_band, state, indicators, analysis, contact_email, consent, ip_hash)
     values ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, true, $9)`,
    [id, clean.channel, clean.description, clean.loss_band, clean.state, JSON.stringify(clean.indicators), JSON.stringify(analysis || {}), clean.contact_email, ipHash || null]
  );
  return id;
}

export async function reportsFromAddress(ipHash, minutes = 60) {
  if (!ipHash) return 0;
  const rows = await query(`select count(*)::int as n from scam_reports where ip_hash = $1 and created_at > now() - ($2::int * interval '1 minute')`, [ipHash, minutes]);
  return rows[0].n;
}

export async function listReports({ status, limit = 25, offset = 0 } = {}) {
  const where = STATUSES.includes(status) ? 'where status = $3' : '';
  const params = STATUSES.includes(status) ? [limit, offset, status] : [limit, offset];
  const rows = await query(`select * from scam_reports ${where} order by created_at desc limit $1 offset $2`, params);
  const total = await query(`select count(*)::int as n from scam_reports ${where ? 'where status = $1' : ''}`, where ? [status] : []);
  return { total: total[0].n, reports: rows.map(reportRow) };
}

export async function updateReport(id, { status, admin_note }) {
  if (!isUuid(id)) throw new HttpError(400, 'That report ID is not valid.');
  if (status !== undefined && !STATUSES.includes(status)) throw new HttpError(400, `Status must be one of: ${STATUSES.join(', ')}.`);
  const rows = await query(
    `update scam_reports set status = coalesce($2, status), admin_note = coalesce($3, admin_note), updated_at = now() where id = $1 returning *`,
    [id, status ?? null, admin_note === undefined ? null : text(admin_note, 1000)]
  );
  if (!rows.length) throw new HttpError(404, 'No report has that ID.');
  return reportRow(rows[0]);
}

export async function deleteReport(id) {
  if (!isUuid(id)) throw new HttpError(400, 'That report ID is not valid.');
  const rows = await query(`delete from scam_reports where id = $1 returning id`, [id]);
  if (!rows.length) throw new HttpError(404, 'No report has that ID.');
  await query(`delete from report_entities where report_id = $1`, [id]);
  return true;
}

export async function summary() {
  const byStatus = await query(`select status, count(*)::int as n from scam_reports group by status`);
  const byChannel = await query(`select channel, count(*)::int as n from scam_reports group by channel order by n desc`);
  const byPattern = await query(
    `select analysis->>'top_pattern' as pattern, count(*)::int as n from scam_reports
     where analysis->>'top_pattern' is not null group by 1 order by n desc limit 10`);
  const week = await query(`select count(*)::int as n from scam_reports where created_at > now() - interval '7 days'`);
  return {
    total: byStatus.reduce((n, r) => n + r.n, 0), last_7_days: week[0].n,
    by_status: Object.fromEntries(byStatus.map(r => [r.status, r.n])),
    by_channel: byChannel.map(r => ({ channel: r.channel, count: r.n })),
    by_pattern: byPattern.map(r => ({ key: r.pattern, name: patternByKey.get(r.pattern)?.name || r.pattern, count: r.n }))
  };
}

// ---- Extra checker rules ----
const ruleRow = r => ({ id: r.id, created_at: iso(r.created_at), phrase: r.phrase, label: r.label, weight: r.weight, pattern_key: r.pattern_key, technique_ids: r.technique_ids || [], enabled: r.enabled });

export function cleanRule(body) {
  const phrase = text(body.phrase, 80).toLowerCase();
  if (phrase.length < 4) throw new HttpError(400, 'The phrase must be at least 4 characters long.');
  const label = text(body.label, 200);
  if (label.length < 10) throw new HttpError(400, 'Write a warning of at least 10 characters to show people when this phrase is found.');
  const weight = Number.parseInt(body.weight, 10);
  if (!(weight >= 1 && weight <= 10)) throw new HttpError(400, 'Weight must be a whole number from 1 to 10.');
  const pattern_key = text(body.pattern_key, 40) || null;
  if (pattern_key && !patternByKey.has(pattern_key)) throw new HttpError(400, 'That attack pattern key is not in the matrix.');
  const technique_ids = list(body.technique_ids, 8, 8).map(x => x.toUpperCase());
  const unknown = technique_ids.filter(id => !techniqueById.has(id));
  if (unknown.length) throw new HttpError(400, `Not in the matrix: ${unknown.join(', ')}. Technique IDs look like T0301.`);
  return { phrase, label, weight, pattern_key, technique_ids, enabled: body.enabled !== false };
}

let ruleCache = { at: 0, rules: [] };
export const forgetRules = () => { ruleCache = { at: 0, rules: [] }; };

export async function listRules() {
  return (await query(`select * from checker_rules order by created_at desc`)).map(ruleRow);
}

// Rules in use by the checker, cached for a minute so the checker does not query on every request.
export async function activeRules(now = Date.now()) {
  if (now - ruleCache.at < 60_000) return ruleCache.rules;
  const rules = (await query(`select * from checker_rules where enabled = true`)).map(ruleRow);
  ruleCache = { at: now, rules };
  return rules;
}

export async function createRule(clean) {
  const count = await query(`select count(*)::int as n from checker_rules`);
  if (count[0].n >= 500) throw new HttpError(400, 'The limit of 500 extra rules has been reached. Remove some before adding more.');
  const id = randomUUID();
  await query(`insert into checker_rules (id, phrase, label, weight, pattern_key, technique_ids, enabled) values ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
    [id, clean.phrase, clean.label, clean.weight, clean.pattern_key, JSON.stringify(clean.technique_ids), clean.enabled]);
  forgetRules();
  return id;
}

export async function setRuleEnabled(id, enabled) {
  if (!isUuid(id)) throw new HttpError(400, 'That rule ID is not valid.');
  const rows = await query(`update checker_rules set enabled = $2 where id = $1 returning *`, [id, Boolean(enabled)]);
  if (!rows.length) throw new HttpError(404, 'No rule has that ID.');
  forgetRules();
  return ruleRow(rows[0]);
}

export async function deleteRule(id) {
  if (!isUuid(id)) throw new HttpError(400, 'That rule ID is not valid.');
  const rows = await query(`delete from checker_rules where id = $1 returning id`, [id]);
  if (!rows.length) throw new HttpError(404, 'No rule has that ID.');
  forgetRules();
  return true;
}

// Adds one to today's counter and returns the new value. Used to cap AI calls per day.
export async function bump(name) {
  const rows = await query(
    `insert into usage_counters (day, name, count) values (current_date, $1, 1)
     on conflict (day, name) do update set count = usage_counters.count + 1 returning count`, [name]);
  return rows[0].count;
}
