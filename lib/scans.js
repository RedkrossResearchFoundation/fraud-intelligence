// The forensics desk's storage: phone scans, however they arrive (from the cable on this computer, or as a file from another one).
// The findings are always worked out here again from the facts; findings that come with a scan are ignored.
import { createHash, randomUUID } from 'node:crypto';
import { query, dbConfigured } from './db.js';
import { HttpError } from './http.js';
import { cleanFacts } from '../public/apk.js';
import { cleanPhone, judgePhone, packPhone, READS } from '../public/phone-scan.js';
import { judgeApp, RULES_VERSION, APP_LEVELS, FAMILIES } from '../public/phone-rules.js';
import { FINDINGS, PHONE_LEVELS } from '../public/phone-text.js';
import { SPY_LIST_DATE } from '../public/spyapps.js';

export const SCAN_FORMAT = 'fraud-intelligence-phone-scan/1';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const iso = v => (v instanceof Date ? v.toISOString() : v), s = (x, n) => (typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : ''), list = x => (Array.isArray(x) ? x : []), hash = x => (typeof x === 'string' && /^[0-9a-f]{64}$/i.test(x) ? x.toLowerCase() : null), whole = x => (Number.isFinite(x) && x >= 0 ? Math.floor(x) : 0), date = x => { const t = Date.parse(x); return Number.isFinite(t) ? new Date(t).toISOString() : null; };

// The same content always gives the same text, whatever order a database hands it back in. The fingerprint is taken from this text.
export const canonical = v => (v === null || typeof v !== 'object' ? JSON.stringify(v ?? null) : Array.isArray(v) ? `[${v.map(canonical).join(',')}]` : `{${Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`);
export const fingerprint = record => createHash('sha256').update(canonical(record)).digest('hex');

// Who agreed, or on what order. Without one of the two there is no scan.
export function cleanConsent(v) {
  const c = { basis: v?.basis === 'order' ? 'order' : 'owner', by: s(v?.by, 80), owner: s(v?.owner, 80), order: s(v?.order, 160), purpose: s(v?.purpose, 200), present: v?.present === true, agreed: v?.agreed === true };
  if (c.by.length < 2) throw new HttpError(400, 'Write the name of the person who does the scan.');
  if (c.basis === 'owner' && !(c.agreed && c.owner.length >= 2)) throw new HttpError(400, 'The owner of the phone has to agree. Write their name and tick the box.');
  if (c.basis === 'order' && c.order.length < 4) throw new HttpError(400, 'Write the number and date of the seizure memo or court order.');
  return c;
}

export function cleanRecord(v) {
  if (v?.format !== SCAN_FORMAT) throw new HttpError(400, 'This is not a phone scan file made by this tool.');
  const phone = cleanPhone(v.phone, cleanFacts);
  if (!phone || !phone.apps.length) throw new HttpError(400, 'The scan file holds no list of apps.');
  const cmds = new Map(READS.map(r => [r.id, r]));
  return {
    format: SCAN_FORMAT, tool: s(v.tool, 60), adb: s(v.adb, 40), started: date(v.started), ended: date(v.ended), consent: cleanConsent(v.consent), serial_hash: hash(v.serial_hash), serial_end: s(v.serial_end, 4), phone: packPhone(phone),
    commands: list(v.commands).filter(c => cmds.has(c?.id)).slice(0, 40).map(c => ({ id: c.id, cmd: cmds.get(c.id).cmd, at: date(c.at), bytes: whole(c.bytes), sha256: hash(c.sha256), ok: c.ok === true })),
    copied: list(v.copied).slice(0, 60).map(c => ({ package: s(c?.package, 200) || null, path: s(c?.path, 300) || null, sha256: hash(c?.sha256), size: whole(c?.size), kept: s(c?.kept, 60) || null, read: c?.read === true, error: s(c?.error, 160) || null })),
    files: list(v.files).slice(0, 12).map(f => ({ path: s(f?.path, 300), facts: cleanFacts(f?.facts) })).filter(f => f.facts), rules: RULES_VERSION, spy_list: SPY_LIST_DATE
  };
}

export function judgeRecord(record) {
  const now = Date.parse(record.ended || record.started) || Date.now(), result = judgePhone(record.phone, { now });
  const files = record.files.map(f => { const j = judgeApp(f.facts); return { path: f.path, name: f.path.split('/').pop(), label: f.facts.label, package: f.facts.package, sha256: f.facts.file.sha256, level: j.level, family: j.family, reasons: j.reasons }; });
  const bad = files.filter(f => f.level >= 2);
  if (bad.length) { result.findings.push({ id: 'bad_file', level: FINDINGS.bad_file.level, detail: bad.map(f => f.name).join(', ').slice(0, 300), apps: [] }); result.findings.sort((a, b) => b.level - a.level); result.level = result.findings[0].level; }
  return { ...result, files, rules: RULES_VERSION };
}

const shape = r => ({ id: r.id, ref: r.ref, created_at: iso(r.created_at), case_id: r.case_id || null, device: r.device, level: r.level, note: r.note || '' });
const need = id => { if (!UUID.test(String(id || ''))) throw new HttpError(400, 'That is not a scan ID.'); };

export async function saveScan(input, { case_id = null } = {}) {
  const record = cleanRecord(input), sha256 = fingerprint(record);
  if (case_id) { if (!UUID.test(case_id) || !(await query('select id from cases where id = $1', [case_id])).length) throw new HttpError(400, 'No case has that ID.'); }
  const old = await query('select id from phone_scans where sha256 = $1', [sha256]);
  if (old.length) return { ...(await getScan(old[0].id)), already: true };
  const result = judgeRecord(record), id = randomUUID(), d = record.phone.device, device = [d.maker, d.model].filter(Boolean).join(' ') || 'Android phone';
  const ref = `PS-${(record.started || new Date().toISOString()).slice(0, 10).replace(/-/g, '')}-${id.slice(0, 4).toUpperCase()}`;
  await query('insert into phone_scans (id, ref, case_id, device, level, record, result, sha256) values ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8)', [id, ref, case_id, device, result.level, JSON.stringify(record), JSON.stringify(result), sha256]);
  const rows = [...result.apps.filter(a => a.level >= 2 && !a.trusted).map(a => [a.package, a.sha256 || '', a.label, a.level]), ...result.files.filter(f => f.level >= 2).map(f => [f.package, f.sha256 || '', f.label, f.level])];
  for (const [pkg, sum, label, level] of rows) if (pkg) await query('insert into scan_apps (scan_id, package, sha256, label, level) values ($1, $2, $3, $4, $5) on conflict do nothing', [id, pkg, sum, label || '', level]);
  return getScan(id);
}

// The same bad app on another phone, by package name or by file. A package name alone can be chosen by anyone, so the page says which it was.
async function alsoSeen(id) {
  const rows = await query(`select mine.package, mine.sha256 = o.sha256 and o.sha256 <> '' as same_file, p.id, p.ref, p.created_at from scan_apps mine join scan_apps o on (o.package = mine.package or (o.sha256 = mine.sha256 and o.sha256 <> '')) and o.scan_id <> mine.scan_id join phone_scans p on p.id = o.scan_id where mine.scan_id = $1 order by p.created_at desc limit 60`, [id]);
  const out = new Map();
  for (const r of rows) { const k = `${r.package}|${r.id}`; if (!out.has(k) || r.same_file) out.set(k, { package: r.package, scan: r.id, ref: r.ref, same_file: r.same_file === true }); }
  return [...out.values()];
}

export async function getScan(id) {
  need(id);
  const rows = await query('select * from phone_scans where id = $1', [id]);
  if (!rows.length) throw new HttpError(404, 'No phone scan has that ID.');
  const r = rows[0], c = r.case_id ? (await query('select id, ref, title from cases where id = $1', [r.case_id]))[0] || null : null, now = fingerprint(r.record);
  const scan = { ...shape(r), record: r.record, result: r.result, sha256: r.sha256, intact: now === r.sha256, ai_notes: r.ai_notes, case: c, also: await alsoSeen(id) };
  return { ...scan, drafts: { report: draftReport(scan), certificate: draftCertificate(scan) } };
}
export async function listScans({ limit = 30, offset = 0 } = {}) {
  const rows = await query('select id, ref, created_at, case_id, device, level, note, ai_notes is not null as ai from phone_scans order by created_at desc limit $1 offset $2', [limit, offset]);
  return { scans: rows.map(r => ({ ...shape(r), ai: r.ai === true })), total: Number((await query('select count(*)::int as n from phone_scans'))[0].n) };
}
export async function scansOfCase(case_id) {
  if (!dbConfigured()) return [];
  return (await query('select id, ref, created_at, case_id, device, level, note from phone_scans where case_id = $1 order by created_at desc limit 20', [case_id])).map(shape);
}
export async function updateScan(id, { case_id, note }) {
  need(id);
  if (case_id !== undefined) {
    if (case_id && (!UUID.test(case_id) || !(await query('select id from cases where id = $1', [case_id])).length)) throw new HttpError(400, 'No case has that ID.');
    if (!(await query('update phone_scans set case_id = $2 where id = $1 returning id', [id, case_id || null])).length) throw new HttpError(404, 'No phone scan has that ID.');
  }
  if (note !== undefined) await query('update phone_scans set note = $2 where id = $1', [id, s(note, 2000)]);
  return getScan(id);
}
export async function deleteScan(id) {
  need(id);
  if (!(await query('delete from phone_scans where id = $1 returning id', [id])).length) throw new HttpError(404, 'No phone scan has that ID.');
  await query('delete from scan_apps where scan_id = $1', [id]);
}
export async function saveAiNotes(id, notes) { need(id); await query('update phone_scans set ai_notes = $2::jsonb where id = $1', [id, JSON.stringify(notes)]); return notes; }

// ---- Drafts for the case file. The person who scanned reads them, corrects them and signs. ----
const india = t => (t ? `${new Date(t).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'medium' })} IST` : '[time]');
const basisLine = c => (c.basis === 'order' ? `Under this order or memo: ${c.order}` : `The owner, ${c.owner}, agreed to the scan${c.present ? ' and was present' : ''}.`);

export function draftReport(scan) {
  const r = scan.record, j = scan.result, d = r.phone.device, L = [];
  L.push('Phone check report (draft)', `Reference: ${scan.ref}`, `Case: ${scan.case ? `${scan.case.ref}, ${scan.case.title}` : '[not linked]'}`, '', 'Phone', `Make and model: ${scan.device}`, `Android ${d.android || '[version]'}, security update ${d.patch || '[date]'}`, `Serial number ends with: ${r.serial_end || '[write the full number and both IMEI numbers here by hand]'}`, `Day of the fraud, as told: ${r.phone.incident || '[date]'}`, '');
  L.push('How it was done', `Checked by: ${r.consent.by}`, basisLine(r.consent), `Purpose: ${r.consent.purpose || '[purpose]'}`, `Started ${india(r.started)}, finished ${india(r.ended)}`, `The phone was read over a USB cable with Google's adb${r.adb ? ` ${r.adb}` : ''}. Nothing was installed, changed or removed. Messages, photos, contacts, call lists and passwords were not read.`, `Questions put to the phone: ${r.commands.length}, answered: ${r.commands.filter(c => c.ok).length}. Apps copied for checking: ${r.copied.filter(c => c.sha256).length}.`, '');
  L.push('Result', `Whole phone: ${PHONE_LEVELS[j.level][0]}`, `Apps on the phone: ${j.counts.all}, of which ${j.counts.outside} did not come with it and ${j.counts.not_play} are not from the Play Store.`, '');
  L.push('What was found'); if (!j.findings.length) L.push('No warning signs. This is not proof that the phone is safe.');
  for (const [i, f] of j.findings.entries()) L.push(`${i + 1}. ${FINDINGS[f.id].title[0]}${f.detail ? ` (${f.detail})` : ''}. ${FINDINGS[f.id].why[0]}`);
  const bad = j.apps.filter(a => a.level >= 2);
  if (bad.length) { L.push('', 'Apps that need a look'); for (const a of bad) L.push(`${a.label || a.package} (${a.package})`, `  ${APP_LEVELS[a.level][0]}. ${FAMILIES[a.family][0]}.`, `  First installed: ${a.first || 'not known'} (phone time). Installed by: ${a.installer || 'not recorded'}.`, `  SHA-256 of the file: ${a.sha256 || 'not copied'}`); }
  L.push('', 'Limits of this check', 'It reads what the phone reports about itself. A rooted phone can lie. Apps were read, not run, so the report says what they can do, not what they did. The rules can be wrong in both directions.', r.phone.unanswered.length ? `Not answered by this phone: ${r.phone.unanswered.map(id => READS.find(x => x.id === id)?.what).filter((x, i, all) => all.indexOf(x) === i).join('; ')}.` : 'All questions were answered.', '', `Fingerprint of the scan record (SHA-256): ${scan.sha256}`);
  return L.join('\n');
}

// Section 63(4) of the Bharatiya Sakshya Adhiniyam, 2023 asks for a certificate in two parts with a hash of the record. This is only a filled-in helper.
export function draftCertificate(scan) {
  const r = scan.record, files = [`Scan record ${scan.ref}: ${scan.sha256}`, ...r.commands.filter(c => c.sha256).map(c => `Answer "${c.id}": ${c.sha256}`), ...r.copied.filter(c => c.sha256).map(c => `App file ${c.package || (c.path || '').split('/').pop()}: ${c.sha256}`)];
  return ['Helper for the certificate under section 63(4)(c), Bharatiya Sakshya Adhiniyam, 2023', 'Copy these facts into the official form in the Schedule to the Act. Do not sign this page in its place. Ask a lawyer or the investigating officer to check it.', '',
    'Part A, filled by the person in charge of the device or the scan', `Name: ${r.consent.by}`, 'Father\'s or spouse\'s name, address, post: [write]', `Device the record came from: mobile phone, ${scan.device}, colour [write], serial number ending ${r.serial_end || '[write]'}, IMEI [write both]`, `Device the record was made on: computer [make, model, serial number], using adb ${r.adb || '[version]'} and ${r.tool || 'this tool'}`, 'The computer was working properly at the time: [confirm, or say what was wrong and why it did not matter]', `Made on: ${india(r.started)} to ${india(r.ended)}`, 'Hash algorithm: SHA-256', '',
    'Part B, filled by an expert', 'Name, post and address of the expert: [write]', 'The expert takes the hash values again from the kept files and writes them here: [write]', '', `Hash report (SHA-256), ${files.length} items`, ...files].join('\n');
}
