// The intelligence desk: joins up what the case desk and the public reports already hold.
//   collect  identifiers from cases, reports and lists that reviewers bring in
//   link     two cases that name the same number, payment ID, account, link, email, wallet, handle or transaction
//   score    how often an identifier has turned up, with the reasons in words
//   warn     when one turns up again, a network grows or a scam rises
//   share    a brief to print, a CSV and a STIX 2.1 file
//
// What it does not do: it does not look up people, it does not ask any outside service, and it does not prove anything.
// A match means "named before in a complaint here". The complainant's own numbers are never linked, scored or shared.
import { createHash, randomUUID } from 'node:crypto';
import { query } from './db.js';
import { HttpError, currentPerson } from './http.js';
import { extractEntities, readIdentifiers, guessRole, redactCase, ROLES, LINK_KINDS } from './entities.js';
import { cluesFor, isNeutral } from './clues.js';
import { patternByKey, solvesOf, briefSolve } from './matrix.js';

export const INTEL_STATUSES = ['watch', 'confirmed', 'cleared'];
export const SOURCE_GRADES = { A: 'Always reliable', B: 'Usually reliable', C: 'Fairly reliable', D: 'Often not reliable', E: 'Not reliable', F: 'Cannot be judged' };
export const INFO_GRADES = { 1: 'Confirmed by others', 2: 'Probably true', 3: 'Possibly true', 4: 'Doubtful', 5: 'Improbable', 6: 'Cannot be judged' };
export const KIND_NAMES = { phone: 'phone number', upi: 'payment ID', account: 'bank account', link: 'link', email: 'email address', crypto: 'crypto wallet', handle: 'chat handle', txn: 'transaction reference' };
const DAY = 86_400_000;
const NOT_PROOF = 'A match means the identifier was named before in a complaint or list held here. It is not proof against anyone. Numbers are reassigned, accounts are rented or stolen, and complainants make mistakes.';

const iso = v => (v instanceof Date ? v.toISOString() : v ? new Date(v).toISOString() : null);
const line = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const keyOf = (kind, value) => `${kind}|${value}`;
const hash = (text, n = 12) => createHash('sha256').update(text).digest('hex').slice(0, n);
const isUuid = v => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const nameOfPattern = key => patternByKey.get(key)?.name || key;

export async function log(action, detail = {}) {
  await query(`insert into intel_log (id, action, detail) values ($1, $2, $3::jsonb)`, [randomUUID(), action, JSON.stringify({ ...detail, ...(currentPerson() ? { by: currentPerson().name } : {}) })]);
}

// ---- Keeping up with cases and reports ----
// Identifiers a member of the public typed into the report form, plus any named in the description.
export function reportIdentifiers(r) {
  const i = r.indicators || {};
  const typed = [...(i.phones || []), ...(i.payment_ids || []), ...(i.links || [])].join('\n');
  const all = [...readIdentifiers(typed).found, ...extractEntities(r.description || '')], seen = new Set();
  return all.filter(e => LINK_KINDS.includes(e.kind) && !seen.has(keyOf(e.kind, e.value)) && seen.add(keyOf(e.kind, e.value)));
}

// Reads anything not read yet: reports as they arrive, and cases saved before roles existed.
export async function catchUp(limit = 500) {
  const reports = await query(`select id, description, indicators from scam_reports where entities_read = false order by created_at limit $1`, [limit]);
  for (const r of reports) {
    for (const e of reportIdentifiers(r)) await query(`insert into report_entities (report_id, kind, value) values ($1, $2, $3) on conflict do nothing`, [r.id, e.kind, e.value]);
    await query(`update scam_reports set entities_read = true where id = $1`, [r.id]);
  }
  const cases = await query(`select id, narrative, entities, complainant from cases where roles_read = false order by created_at limit $1`, [limit]);
  for (const c of cases) await readRoles(c.id, c.narrative, c.entities || [], c.complainant || {});
  return { reports: reports.length, cases: cases.length };
}

// Works out whose each identifier is. Anything a person has set stays as they set it.
export async function readRoles(caseId, narrative, entities, complainant) {
  for (const e of entities) {
    if (!LINK_KINDS.includes(e.kind)) continue;
    const role = isNeutral(e.kind, e.value) ? 'ignore' : guessRole(narrative, e, complainant);
    await query(`update case_entities set role = $4 where case_id = $1 and kind = $2 and value = $3 and role_by = 'auto'`, [caseId, e.kind, e.value, role]);
  }
  await query(`update cases set roles_read = true where id = $1`, [caseId]);
}

export async function setRole(caseId, kind, value, role) {
  if (!isUuid(caseId)) throw new HttpError(400, 'That case ID is not valid.');
  if (!ROLES.includes(role)) throw new HttpError(400, `Role must be one of: ${ROLES.join(', ')}.`);
  const rows = await query(`update case_entities set role = $4, role_by = 'person' where case_id = $1 and kind = $2 and value = $3 returning case_id`, [caseId, kind, value, role]);
  if (!rows.length) throw new HttpError(404, 'That identifier is not in this case.');
  await log('role', { case_id: caseId, kind, role });
}

// ---- Everything in memory ----
// items: cases and reports. marks: identifiers, each with the items that name it.
export async function loadBook() {
  await catchUp();
  const items = new Map(), marks = new Map();
  const mark = (kind, value) => {
    const k = keyOf(kind, value);
    if (!marks.has(k)) marks.set(k, { key: k, kind, value, cases: [], reports: [], record: null });
    return marks.get(k);
  };
  const cases = await query(
    `select c.id, c.ref, c.title, c.status, c.created_at, c.amount_lost, c.case_type, c.analysis->>'top_pattern' as pattern, c.complainant->>'place' as place,
            e.kind, e.value from cases c left join case_entities e on e.case_id = c.id and e.role = 'other' order by c.created_at limit 60000`);
  for (const r of cases) {
    if (!items.has(r.id)) items.set(r.id, { id: r.id, type: 'case', ref: r.ref, title: r.title, status: r.status, at: iso(r.created_at), amount: r.amount_lost === null ? null : Number(r.amount_lost), pattern: r.pattern, place: r.place || null, marks: [] });
    if (r.kind) { const m = mark(r.kind, r.value); m.cases.push(items.get(r.id)); items.get(r.id).marks.push(m); }
  }
  const reports = await query(
    `select r.id, r.created_at, r.status, r.channel, r.loss_band, r.state, r.analysis->>'top_pattern' as pattern, r.ip_hash, e.kind, e.value
       from scam_reports r left join report_entities e on e.report_id = r.id where r.status <> 'rejected' order by r.created_at limit 60000`);
  for (const r of reports) {
    if (!items.has(r.id)) items.set(r.id, { id: r.id, type: 'report', ref: `R-${r.id.slice(0, 8)}`, title: 'Public report', status: r.status, at: iso(r.created_at), amount: null, loss_band: r.loss_band, pattern: r.pattern, place: r.state, from: r.ip_hash || r.id, marks: [] });
    if (r.kind && !isNeutral(r.kind, r.value)) { const m = mark(r.kind, r.value); m.reports.push(items.get(r.id)); items.get(r.id).marks.push(m); }
  }
  for (const r of await query(`select * from indicators limit 60000`)) mark(r.kind, r.value).record = recordRow(r);
  return { items, marks };
}
// How often each identifier is named here, and the identifiers of each case and report. For the daily brief.
export async function readKnown() {
  const book = await loadBook();
  return { counts: new Map([...book.marks.values()].map(m => [m.key, itemsOf(m).length + (m.record && m.record.status !== 'cleared' ? 1 : 0)])), of: id => (book.items.get(id)?.marks || []).map(m => ({ kind: m.kind, value: m.value })) };
}
const recordRow = r => ({
  id: r.id, status: r.status, source_grade: r.source_grade, info_grade: r.info_grade, note: r.note, tags: r.tags || [], sources: r.sources || [],
  created_at: iso(r.created_at), updated_at: iso(r.updated_at)
});

// Identifiers a complainant gave as their own, and that no case names on the other side. A victim's account must never end up on a list of suspects.
// If one case says "mine" and another says "his" (a rented account, for instance), it is left to the reviewer.
async function ownOnly(only) {
  const rows = await query(
    `select e.kind, e.value, c.id, c.ref from case_entities e join cases c on c.id = e.case_id
      where e.role = 'complainant' and not exists (select 1 from case_entities o where o.kind = e.kind and o.value = e.value and o.role = 'other')
        and ($1::text is null or (e.kind = $1 and e.value = $2)) order by c.created_at desc limit 60000`, [only?.kind || null, only?.value || null]);
  const by = new Map();
  for (const r of rows) { const k = keyOf(r.kind, r.value); if (!by.has(k)) by.set(k, []); by.get(k).push({ id: r.id, ref: r.ref }); }
  return by;
}

const itemsOf = m => [...m.cases, ...m.reports];
// Several reports sent from one address on one day count once, so nobody can build a score by sending the same report again and again.
const voices = m => new Set(m.reports.map(r => r.from)).size;
const span = m => { const at = itemsOf(m).map(i => i.at).concat(m.record ? m.record.sources.map(s => s.at) : []).filter(Boolean).sort(); return { first: at[0] || null, last: at.at(-1) || null }; };

// ---- Score ----
// 0 to 100, always with its reasons. The bands are named for what they are: how much is known, not how guilty someone is.
export const BANDS = { strong: 'Seen often', some: 'Seen before', weak: 'Little known', none: 'Not seen here', cleared: 'Cleared' };
export function scoreOf(m, { networkSize = 0, now = Date.now() } = {}) {
  const reasons = [], add = (points, text) => { if (points) reasons.push({ points, text }); };
  const c = m.cases.length, r = voices(m), rec = m.record;
  if (rec?.status === 'cleared') return { score: 0, band: 'cleared', reasons: [{ points: 0, text: `A reviewer cleared this${rec.note ? `: ${rec.note}` : '.'}` }] };
  if (c) add(c === 1 ? 30 : c === 2 ? 50 : 65, `Named in ${c} case${c === 1 ? '' : 's'} on this desk.`);
  if (r) add(r === 1 ? 10 : r === 2 ? 20 : 30, `Named in ${r === 1 ? 'one public report' : `public reports from ${r} different senders`}. Reports from the public are not checked.`);
  if (rec?.status === 'confirmed') add(30, `A reviewer confirmed it${rec.note ? `: ${rec.note}` : '.'}`);
  const lists = new Map((rec?.sources || []).map(s => [s.name, s]));
  for (const s of [...lists.values()].slice(0, 3)) add({ A: 25, B: 20, C: 12 }[s.grade] || 5, `On the list "${s.name}"${s.grade ? ` (source grade ${s.grade}: ${SOURCE_GRADES[s.grade].toLowerCase()})` : ''}.`);
  if (networkSize >= 3) add(10, `Part of a network of ${networkSize} linked cases and reports.`);
  const clue = cluesFor(m.kind, m.value);
  if (clue.worry) add(Math.min(20, clue.worry.weight * 2), clue.worry.label);
  const last = span(m).last;
  if (last && reasons.length) {
    const age = (now - Date.parse(last)) / DAY;
    if (age > 365) add(-30, 'Last seen more than a year ago. Numbers and accounts change hands.');
    else if (age > 180) add(-15, 'Last seen more than six months ago. Numbers and accounts change hands.');
  }
  const seen = c + r + lists.size > 0 || rec;
  const score = Math.max(0, Math.min(100, reasons.reduce((n, x) => n + x.points, 0)));
  return { score, band: !seen ? 'none' : score >= 70 ? 'strong' : score >= 40 ? 'some' : 'weak', reasons };
}

// ---- Networks ----
// Cases and reports joined by a shared identifier. A cleared identifier and a large public service never join two cases.
export function findNetworks({ items, marks }) {
  const parent = new Map([...items.keys()].map(k => [k, k]));
  const root = k => { while (parent.get(k) !== k) { parent.set(k, parent.get(parent.get(k))); k = parent.get(k); } return k; };
  const joins = [...marks.values()].filter(m => itemsOf(m).length >= 2 && m.record?.status !== 'cleared' && !isNeutral(m.kind, m.value));
  for (const m of joins) { const [a, ...rest] = itemsOf(m); for (const b of rest) parent.set(root(b.id), root(a.id)); }
  const groups = new Map();
  for (const m of joins) { const g = root(itemsOf(m)[0].id); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(m); }
  const out = [];
  for (const shared of groups.values()) {
    const members = [...new Set(shared.flatMap(itemsOf))].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : 1));
    shared.sort((a, b) => itemsOf(b).length - itemsOf(a).length || (a.key < b.key ? -1 : 1));
    const patterns = new Map();
    for (const i of members) if (i.pattern) patterns.set(i.pattern, (patterns.get(i.pattern) || 0) + 1);
    const cases = members.filter(i => i.type === 'case');
    out.push({
      id: hash(members[0].id), size: members.length, members, shared, cases: cases.length, reports: members.length - cases.length,
      loss: cases.reduce((n, i) => n + (i.amount || 0), 0), first: members[0].at, last: members.at(-1).at,
      places: [...new Set(members.map(i => i.place).filter(Boolean))].slice(0, 8),
      patterns: [...patterns].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([key, count]) => ({ key, name: nameOfPattern(key), count }))
    });
  }
  return out.sort((a, b) => b.size - a.size || (a.last < b.last ? 1 : -1));
}
const networkOf = networks => { const by = new Map(); for (const n of networks) for (const i of n.members) by.set(i.id, n); return by; };
const networkForMark = (m, by) => { for (const i of itemsOf(m)) if (by.has(i.id)) return by.get(i.id); return null; };

const shortItem = i => ({ id: i.id, type: i.type, ref: i.ref, title: i.title, at: i.at, status: i.status, amount: i.amount, pattern: i.pattern ? nameOfPattern(i.pattern) : null, place: i.place });
const shortNetwork = n => ({
  id: n.id, size: n.size, cases: n.cases, reports: n.reports, loss: n.loss, first: n.first, last: n.last, places: n.places, patterns: n.patterns,
  hubs: n.shared.slice(0, 3).map(m => ({ kind: m.kind, value: m.value, count: itemsOf(m).length }))
});

export function markCard(m, by, now = Date.now()) {
  const net = networkForMark(m, by), s = scoreOf(m, { networkSize: net?.size || 0, now }), clue = cluesFor(m.kind, m.value);
  return { kind: m.kind, kind_name: KIND_NAMES[m.kind] || m.kind, value: m.value, ...s, band_name: BANDS[s.band], cases: m.cases.length, reports: m.reports.length, ...span(m), record: m.record, network: net ? { id: net.id, size: net.size } : null, facts: clue.facts, act: clue.act, checks: clue.checks };
}

// ---- Look up ----
export async function lookup(text) {
  const raw = typeof text === 'string' ? text.trim() : '';
  if (raw.length < 4) throw new HttpError(400, 'Type or paste a phone number, payment ID, account, link, email, wallet or a whole message.');
  const { found, unread } = readIdentifiers(raw);
  const book = await loadBook(), by = networkOf(findNetworks(book)), own = await ownOnly();
  const results = found.slice(0, 60).map(e => {
    const m = book.marks.get(keyOf(e.kind, e.value)) || { key: keyOf(e.kind, e.value), kind: e.kind, value: e.value, cases: [], reports: [], record: null };
    const beside = new Map();
    for (const i of itemsOf(m)) for (const o of i.marks) if (o !== m) beside.set(o.key, { kind: o.kind, value: o.value, count: (beside.get(o.key)?.count || 0) + 1 });
    return { ...markCard(m, by), neutral: isNeutral(e.kind, e.value), own_in: (own.get(m.key) || []).slice(0, 5), seen_in: itemsOf(m).sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 30).map(shortItem), beside: [...beside.values()].sort((a, b) => b.count - a.count).slice(0, 12) };
  });
  results.sort((a, b) => b.score - a.score);
  return { results, unread, note: NOT_PROOF };
}

// ---- The list of identifiers ----
export async function listMarks({ kind, status, q, repeat, limit = 50, offset = 0 } = {}) {
  const book = await loadBook(), by = networkOf(findNetworks(book)), needle = line(q, 80).toLowerCase();
  let rows = [...book.marks.values()].filter(m => m.kind !== 'txn' || itemsOf(m).length > 1).filter(m => !isNeutral(m.kind, m.value));
  if (LINK_KINDS.includes(kind)) rows = rows.filter(m => m.kind === kind);
  if (INTEL_STATUSES.includes(status)) rows = rows.filter(m => m.record?.status === status);
  else if (status === 'none') rows = rows.filter(m => !m.record);
  if (repeat) rows = rows.filter(m => itemsOf(m).length > 1);
  if (needle) rows = rows.filter(m => m.value.toLowerCase().includes(needle) || (m.record?.tags || []).some(t => t.includes(needle)) || (m.record?.note || '').toLowerCase().includes(needle));
  const cards = rows.map(m => { const c = markCard(m, by); delete c.facts; delete c.checks; delete c.act; return c; })
    .sort((a, b) => b.score - a.score || (a.last < b.last ? 1 : -1));
  return { total: cards.length, marks: cards.slice(offset, offset + limit) };
}

// ---- One network ----
export async function getNetwork(id) {
  const book = await loadBook(), networks = findNetworks(book), n = networks.find(x => x.id === id);
  if (!n) throw new HttpError(404, 'That network is not here any more. It may have grown or been split. Open the list again.');
  const by = networkOf(networks);
  return {
    ...shortNetwork(n), members: n.members.map(shortItem),
    shared: n.shared.map(m => ({ ...markCard(m, by), in: itemsOf(m).map(i => i.id) })),
    solving: [...new Map(n.patterns.filter(p => patternByKey.has(p.key)).flatMap(p => solvesOf(patternByKey.get(p.key))).map(s => [s.id, briefSolve(s)])).values()].slice(0, 3),
    wide: n.shared.filter(m => itemsOf(m).length >= 12).map(m => ({ kind: m.kind, value: m.value, count: itemsOf(m).length })),
    brief: briefText(n), note: NOT_PROOF
  };
}

const day = v => (v ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : 'not known');
const money = n => `Rs ${Number(n).toLocaleString('en-IN')}`;
// A plain-text brief to hand to a bank, a cyber cell or a colleague. It holds no complainant's name, number or story.
export function briefText(n) {
  const acts = new Map();
  for (const m of n.shared) { const a = cluesFor(m.kind, m.value).act; if (a) acts.set(a, [...(acts.get(a) || []), m.value]); }
  return [
    `NETWORK BRIEF ${n.id}`, `Prepared ${day(new Date())} from ${n.cases} case${n.cases === 1 ? '' : 's'} and ${n.reports} public report${n.reports === 1 ? '' : 's'}.`,
    'Working paper. It shows what complaints have in common. It is not proof against any person.', '',
    `First seen ${day(n.first)}, last seen ${day(n.last)}.${n.loss ? ` Loss stated in the cases: ${money(n.loss)}.` : ''}${n.places.length ? ` Places named: ${n.places.join('; ')}.` : ''}`,
    n.patterns.length ? `Looks like: ${n.patterns.map(p => `${p.name} (${p.count})`).join(', ')}.` : 'No attack pattern was matched.', '',
    'IDENTIFIERS THAT JOIN THE CASES',
    ...n.shared.map((m, i) => { const s = span(m); return `${i + 1}. ${m.value} (${KIND_NAMES[m.kind]}): named in ${itemsOf(m).length}, first ${day(s.first)}, last ${day(s.last)}`; }), '',
    'CASES AND REPORTS', ...n.members.map(i => `- ${i.ref}, ${day(i.at)}${i.amount ? `, ${money(i.amount)}` : ''}${i.pattern ? `, ${nameOfPattern(i.pattern)}` : ''}`), '',
    'WHO CAN ACT', ...[...acts].map(([who, what]) => `- ${who}: ${what.join(', ')}`), '',
    'NEXT', '- Give the police and the banks all the case references together, so that they are worked as one matter.',
    '- Ask each complainant for the 1930 or cybercrime.gov.in acknowledgement number and add it to the case.',
    '- Check that no joining identifier is a shared service, such as a payment gateway or a genuine helpline.'
  ].join('\n');
}

// ---- Alerts ----
export function findAlerts(book, networks, dismissed = new Set(), now = Date.now()) {
  const out = [], since = days => new Date(now - days * DAY).toISOString(), inNetwork = new Set();
  for (const m of book.marks.values()) {
    if (!m.record || m.record.status === 'cleared') continue;
    const hit = itemsOf(m).filter(i => i.at > m.record.created_at && i.at >= since(30)).sort((a, b) => (a.at < b.at ? 1 : -1))[0];
    if (hit) out.push({ key: `watch|${m.key}|${hit.id}`, type: 'watch', at: hit.at, title: `${m.value} has turned up again`, text: `This ${KIND_NAMES[m.kind]} is on your watchlist and is named in ${hit.ref}.`, mark: { kind: m.kind, value: m.value }, item: shortItem(hit) });
  }
  for (const n of networks) {
    if (n.size < 3 || n.last < since(14)) continue;
    for (const m of n.shared) inNetwork.add(m.key);
    out.push({ key: `network|${n.id}|${n.size}`, type: 'network', at: n.last, size: n.size, title: `${n.patterns[0] ? n.patterns[0].name : 'A network'}: ${n.size} cases and reports now joined`, text: `${n.shared[0].value} is at its centre.${n.loss ? ` Loss stated so far: ₹${n.loss.toLocaleString('en-IN')}.` : ''}`, network: n.id });
  }
  for (const m of book.marks.values()) {
    const all = itemsOf(m);
    if (all.length < 2 || inNetwork.has(m.key) || m.record?.status === 'cleared' || isNeutral(m.kind, m.value)) continue;
    const last = span(m).last;
    if (last >= since(14)) out.push({ key: `repeat|${m.key}|${all.length}`, type: 'repeat', at: last, title: `${m.value} is named in ${all.length} places`, text: `The same ${KIND_NAMES[m.kind]} appears in ${all.map(i => i.ref).slice(0, 4).join(', ')}.`, mark: { kind: m.kind, value: m.value } });
  }
  const week = new Map(), month = new Map();
  for (const i of book.items.values()) if (i.pattern) { if (i.at >= since(7)) week.set(i.pattern, (week.get(i.pattern) || 0) + 1); else if (i.at >= since(35)) month.set(i.pattern, (month.get(i.pattern) || 0) + 1); }
  for (const [p, n] of week) {
    const usual = (month.get(p) || 0) / 4;
    if (n >= 3 && n >= usual * 2) out.push({ key: `rise|${p}|${new Date(now).toISOString().slice(0, 10)}`, type: 'rise', at: new Date(now).toISOString(), title: `${nameOfPattern(p)} is rising`, text: `${n} in the last 7 days. ${usual ? `The four weeks before had about ${usual.toFixed(1)} a week.` : 'There were none in the four weeks before.'}`, pattern: p });
  }
  const rank = { watch: 0, network: 1, repeat: 2, rise: 3 };
  return out.filter(a => !dismissed.has(a.key)).sort((a, b) => rank[a.type] - rank[b.type] || (b.size || 0) - (a.size || 0) || (a.at < b.at ? 1 : -1));
}

export function findTrends(book, now = Date.now()) {
  const weeks = Array.from({ length: 12 }, (_, k) => ({ from: new Date(now - (12 - k) * 7 * DAY).toISOString(), cases: 0, reports: 0 }));
  const recent = new Map(), before = new Map(), bump = (map, k) => map.set(k, (map.get(k) || 0) + 1);
  for (const i of book.items.values()) {
    const age = (now - Date.parse(i.at)) / DAY;
    if (age < 84) weeks[Math.max(0, Math.min(11, 11 - Math.floor(age / 7)))][i.type === 'case' ? 'cases' : 'reports'] += 1;
    if (i.pattern && age < 28) bump(recent, i.pattern); else if (i.pattern && age < 56) bump(before, i.pattern);
  }
  return { weeks, patterns: [...recent].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([key, count]) => ({ key, name: nameOfPattern(key), count, before: before.get(key) || 0 })) };
}

export async function overview() {
  const book = await loadBook(), networks = findNetworks(book);
  const dismissed = new Set((await query(`select key from intel_dismissed`)).map(r => r.key));
  const alerts = findAlerts(book, networks, dismissed), marks = [...book.marks.values()].filter(m => !isNeutral(m.kind, m.value));
  const items = [...book.items.values()];
  return {
    counts: {
      cases: items.filter(i => i.type === 'case').length, reports: items.filter(i => i.type === 'report').length, identifiers: marks.length, repeated: marks.filter(m => itemsOf(m).length > 1).length,
      networks: networks.length, watch: marks.filter(m => m.record?.status === 'watch').length, confirmed: marks.filter(m => m.record?.status === 'confirmed').length
    },
    alerts: alerts.slice(0, 30), more_alerts: Math.max(0, alerts.length - 30), networks: networks.slice(0, 50).map(shortNetwork), trends: findTrends(book), note: NOT_PROOF
  };
}

export async function dismiss(key) {
  const k = line(key, 400);
  if (!k) throw new HttpError(400, 'Which alert?');
  await query(`insert into intel_dismissed (key) values ($1) on conflict do nothing`, [k]);
}

// ---- What reviewers decide ----
function cleanGrades(body) {
  const s = line(body.source_grade, 1).toUpperCase(), i = Number.parseInt(body.info_grade, 10);
  if (s && !SOURCE_GRADES[s]) throw new HttpError(400, 'The source grade is a letter from A to F.');
  if (body.info_grade && !INFO_GRADES[i]) throw new HttpError(400, 'The information grade is a number from 1 to 6.');
  return { source_grade: s || null, info_grade: INFO_GRADES[i] ? i : null };
}
const cleanTags = v => [...new Set((Array.isArray(v) ? v : String(v || '').split(',')).map(t => line(String(t), 30).toLowerCase()).filter(Boolean))].slice(0, 8);
function oneMark(kind, value) {
  if (!LINK_KINDS.includes(kind)) throw new HttpError(400, 'That kind of identifier is not kept here.');
  const v = line(value, 200), read = readIdentifiers(kind === 'account' ? `account ${v}` : kind === 'txn' ? `transaction id ${v}` : v).found.find(e => e.kind === kind);
  if (!read) throw new HttpError(400, `That does not look like a ${KIND_NAMES[kind]}.`);
  return { kind, value: read.value };
}

export async function saveMark(body) {
  const { kind, value } = oneMark(body.kind, body.value);
  if (!INTEL_STATUSES.includes(body.status)) throw new HttpError(400, `Status must be one of: ${INTEL_STATUSES.join(', ')}.`);
  if (body.status !== 'cleared') {
    const mine = (await ownOnly({ kind, value })).get(keyOf(kind, value));
    if (mine) throw new HttpError(400, `A complainant gave this as their own in ${mine[0].ref}. If that is wrong, change it on the case page first.`);
  }
  const note = redactCase(line(body.note, 500)), grades = cleanGrades(body);
  if (body.status !== 'watch' && note.length < 10) throw new HttpError(400, `Say why in at least 10 characters. A later reader must be able to see what "${body.status}" rests on.`);
  await query(
    `insert into indicators (id, kind, value, status, source_grade, info_grade, note, tags) values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
     on conflict (kind, value) do update set status = excluded.status, source_grade = excluded.source_grade, info_grade = excluded.info_grade, note = excluded.note, tags = excluded.tags, updated_at = now()`,
    [randomUUID(), kind, value, body.status, grades.source_grade, grades.info_grade, note || null, JSON.stringify(cleanTags(body.tags))]);
  await log('save', { kind, value, status: body.status });
  return { kind, value };
}

export async function removeMark(body) {
  const { kind, value } = oneMark(body.kind, body.value);
  const rows = await query(`delete from indicators where kind = $1 and value = $2 returning id`, [kind, value]);
  if (!rows.length) throw new HttpError(404, 'That identifier is not on the watchlist.');
  await log('remove', { kind, value });
}

// ---- Bringing a list in ----
export function parseCsv(text) {
  const rows = []; let row = [], cell = '', quoted = false;
  const src = String(text ?? '').replace(/^\ufeff/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) { if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch; }
    else if (ch === '"') quoted = true;
    else if (ch === ',' || ch === '\t' || ch === ';') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && src[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map(r => r.map(c => c.trim())).filter(r => r.some(Boolean));
}

export async function importList(body) {
  const source = line(body.source, 60);
  if (source.length < 3) throw new HttpError(400, 'Name the source of the list, for example "State cyber cell, December 2026".');
  const { source_grade } = cleanGrades(body);
  const rows = parseCsv(body.text);
  if (!rows.length) throw new HttpError(400, 'The list is empty.');
  if (rows.length > 2001) throw new HttpError(400, 'Bring in at most 2,000 rows at a time.');
  const head = rows[0].map(c => c.toLowerCase()), at = names => head.findIndex(c => names.includes(c));
  const hasHead = at(['value', 'identifier', 'indicator', 'number', 'upi', 'phone', 'mobile', 'account', 'domain', 'url']) !== -1;
  const col = { value: hasHead ? at(['value', 'identifier', 'indicator', 'number', 'upi', 'phone', 'mobile', 'account', 'domain', 'url']) : 0, note: hasHead ? at(['note', 'notes', 'comment', 'remarks']) : -1, kind: hasHead ? at(['kind', 'type']) : -1, tags: hasHead ? at(['tags', 'tag', 'category']) : -1 };
  const found = new Map(), unread = [], mine = await ownOnly(), own = new Set(); let neutral = 0;
  for (const r of hasHead ? rows.slice(1) : rows) {
    const raw = (r[col.value] || '').replace(/^'/, ''), hint = col.kind >= 0 ? (r[col.kind] || '').toLowerCase() : '';
    const read = readIdentifiers(/account/.test(hint) ? `account ${raw}` : raw).found.filter(e => LINK_KINDS.includes(e.kind));
    const e = read.find(x => x.kind === hint) || read[0];
    if (!e) { if (unread.length < 10) unread.push(raw.slice(0, 80) || '(empty)'); continue; }
    if (isNeutral(e.kind, e.value)) { neutral++; continue; }
    if (mine.has(keyOf(e.kind, e.value))) { own.add(keyOf(e.kind, e.value)); continue; }
    found.set(keyOf(e.kind, e.value), { ...e, note: col.note >= 0 ? redactCase(line(r[col.note], 300)) : '', tags: col.tags >= 0 ? cleanTags((r[col.tags] || '').split(/[|/]/)) : [] });
  }
  const total = (hasHead ? rows.length - 1 : rows.length), kinds = {};
  for (const e of found.values()) kinds[e.kind] = (kinds[e.kind] || 0) + 1;
  const known = new Set((await query(`select kind, value from indicators`)).map(r => keyOf(r.kind, r.value)));
  const isNew = [...found.keys()].filter(k => !known.has(k)).length;
  const result = { rows: total, read: found.size, new: isNew, already: found.size - isNew, neutral, own: own.size, kinds, unread_count: Math.max(0, total - neutral - own.size - found.size), unread, committed: false };
  if (body.commit !== true) return result;
  const stamp = { name: source, grade: source_grade, at: new Date().toISOString() };
  for (const e of found.values()) {
    await query(
      `insert into indicators (id, kind, value, status, source_grade, note, tags, sources) values ($1, $2, $3, 'watch', $4, $5, $6::jsonb, $7::jsonb)
       on conflict (kind, value) do update set updated_at = now(),
         sources = (select coalesce(jsonb_agg(s), '[]'::jsonb) from jsonb_array_elements(indicators.sources) s where s->>'name' <> $8) || $7::jsonb`,
      [randomUUID(), e.kind, e.value, source_grade, e.note || null, JSON.stringify(e.tags), JSON.stringify([stamp]), source]);
  }
  await log('import', { source, read: found.size, new: isNew });
  return { ...result, committed: true };
}

// ---- Sending a list out ----
const uuid5 = name => { const h = createHash('sha1').update(Buffer.from('6ba7b8119dad11d180b400c04fd430c8', 'hex')).update(name).digest(); h[6] = (h[6] & 0x0f) | 0x50; h[8] = (h[8] & 0x3f) | 0x80; const x = h.toString('hex').slice(0, 32); return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`; };
const NAMESPACE = 'https://redkross.org.in/fraud-intelligence/';
// Only what a reviewer has put on the list goes out: never a bare mention in one complaint, never a cleared one, and never a complainant's own.
async function outgoing(which) {
  const book = await loadBook(), by = networkOf(findNetworks(book)), own = await ownOnly();
  return [...book.marks.values()].filter(m => m.record && !own.has(m.key) && (which === 'confirmed' ? m.record.status === 'confirmed' : m.record.status !== 'cleared') && m.kind !== 'txn')
    .map(m => ({ m, card: markCard(m, by) })).sort((a, b) => b.card.score - a.card.score);
}
const csvCell = v => { let t = v === null || v === undefined ? '' : String(v); if (/^[=+\-@\t]/.test(t) && !/^\+\d+$/.test(t) && !/^@[a-z0-9_.]+$/i.test(t)) t = `'${t}`; return /[",\n;]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };

export async function exportCsv(which = 'all') {
  const rows = await outgoing(which);
  await log('export', { format: 'csv', which, rows: rows.length });
  const head = ['value', 'kind', 'status', 'score', 'source_grade', 'info_grade', 'cases', 'reports', 'first_seen', 'last_seen', 'who_can_act', 'tags', 'note'];
  return [head.join(','), ...rows.map(({ m, card }) => [m.value, m.kind, m.record.status, card.score, m.record.source_grade, m.record.info_grade, card.cases, card.reports, card.first, card.last, card.act, m.record.tags.join('|'), m.record.note].map(csvCell).join(','))].join('\r\n') + '\r\n';
}

const quote = v => `'${v.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
// STIX has its own objects for domains and email addresses. Phone numbers, payment IDs, accounts, wallets and chat handles have none,
// so they go out as user accounts with the kind in account_type, which any STIX reader can take in.
const patternFor = (kind, value) => kind === 'link' ? `[${/^\d{1,3}(\.\d{1,3}){3}$/.test(value) ? 'ipv4-addr' : 'domain-name'}:value = ${quote(value)}]` : kind === 'email' ? `[email-addr:value = ${quote(value)}]`
  : `[user-account:account_type = ${quote({ phone: 'phone', upi: 'upi', account: 'bank-account', crypto: 'crypto-wallet', handle: 'chat-handle' }[kind])} AND user-account:account_login = ${quote(value)}]`;
export async function exportStix(which = 'confirmed') {
  const rows = await outgoing(which);
  await log('export', { format: 'stix', which, rows: rows.length });
  const made = '2026-12-26T00:00:00.000Z', me = `identity--${uuid5(`${NAMESPACE}identity`)}`, amber = 'marking-definition--f88d31f6-486f-44da-b317-01333bde0b82';
  const objects = [
    { type: 'marking-definition', spec_version: '2.1', id: amber, created: '2017-01-20T00:00:00.000Z', definition_type: 'tlp', name: 'TLP:AMBER', definition: { tlp: 'amber' } },
    { type: 'identity', spec_version: '2.1', id: me, created: made, modified: made, name: 'RedKross Research Foundation', identity_class: 'organization' },
    ...rows.map(({ m, card }) => {
      const created = m.record.created_at, from = card.first && card.first < created ? card.first : created, until = new Date(Date.parse(card.last && card.last > created ? card.last : created) + 180 * DAY).toISOString();
      return {
        type: 'indicator', spec_version: '2.1', id: `indicator--${uuid5(NAMESPACE + m.key)}`, created_by_ref: me, created, modified: m.record.updated_at || created,
        name: `${card.kind_name[0].toUpperCase()}${card.kind_name.slice(1)} named in fraud complaints`, description: `Named in ${card.cases} case(s) and ${card.reports} public report(s). ${NOT_PROOF}`,
        indicator_types: [m.record.status === 'confirmed' ? 'malicious-activity' : 'anomalous-activity'], pattern: patternFor(m.kind, m.value), pattern_type: 'stix', valid_from: from, valid_until: until,
        confidence: card.score, labels: [m.record.status, ...m.record.tags], object_marking_refs: [amber]
      };
    })
  ];
  return { type: 'bundle', id: `bundle--${randomUUID()}`, objects };
}

export const recentLog = async () => (await query(`select at, action, detail from intel_log order by at desc limit 50`)).map(r => ({ at: iso(r.at), action: r.action, detail: r.detail }));

// ---- For the case page and the public checker ----
export async function networkForCase(caseId) {
  const book = await loadBook(), n = networkOf(findNetworks(book)).get(caseId);
  return n ? { id: n.id, size: n.size } : null;
}
// Off unless INTEL_PUBLIC_MATCH=1. It tells a visitor only that an identifier in their message was confirmed by a reviewer: no counts, no cases, no names.
export const publicMatchOn = (env = process.env) => env.INTEL_PUBLIC_MATCH === '1';
export async function publicMatch(text) {
  const { found } = readIdentifiers(text);
  if (!found.length) return [];
  const rows = await query(`select kind, value from indicators where status = 'confirmed'`), set = new Set(rows.map(r => keyOf(r.kind, r.value)));
  for (const k of (await ownOnly()).keys()) set.delete(k);
  return found.filter(e => set.has(keyOf(e.kind, e.value))).slice(0, 5).map(e => ({ kind: KIND_NAMES[e.kind], shown: e.shown }));
}
