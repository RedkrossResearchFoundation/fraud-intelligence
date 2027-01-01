// Files that belong to a case: a bank statement, a chat export, an email, a screenshot, anything else.
// The file is kept exactly as it came, with its SHA-256 fingerprint and a log of who added, opened or downloaded it.
// What was read from it is kept beside it. Nothing here goes to an AI, except a picture that a person asks to have read,
// and that only on a model that runs on this computer.
import { createHash, randomUUID } from 'node:crypto';
import { query } from './db.js';
import { HttpError } from './http.js';
import { extractEntities, redactCase, LINK_KINDS } from './entities.js';
import { unzip, readTable, readStatementRows, readStatementLines, readXlsx, readPdf, readChat, readEmail } from './readers.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const iso = v => (v instanceof Date ? v.toISOString() : v || null), utf8 = new TextDecoder('utf-8');
export const KINDS = { statement: 'Bank statement', chat: 'Chat export', email: 'Email', picture: 'Picture', text: 'Text', other: 'Other file' };
// The hosting takes requests of 4.5 MB, and a file grows by a third on the way.
export const maxBytes = () => (process.env.VERCEL ? 3 : 10) * 1024 * 1024;
const need = id => { if (!UUID.test(String(id || ''))) throw new HttpError(404, 'No evidence has that ID.'); return id; };
const rupees = n => `Rs ${Number(n).toLocaleString('en-IN')}`;

const starts = (b, ...sig) => sig.every((x, i) => b[i] === x);
export function sniff(bytes, name = '') {
  if (starts(bytes, 0x25, 0x50, 0x44, 0x46)) return 'pdf';
  if (starts(bytes, 0x89, 0x50, 0x4e, 0x47)) return 'image/png';
  if (starts(bytes, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (starts(bytes, 0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45) return 'image/webp';
  if (starts(bytes, 0x50, 0x4b, 3, 4)) { try { const names = unzip(bytes).entries.map(e => e.name); return names.includes('AndroidManifest.xml') ? 'apk' : names.includes('xl/workbook.xml') ? 'xlsx' : names.some(n => /\.txt$/i.test(n) && /chat/i.test(n)) ? 'chatzip' : 'zip'; } catch { return 'zip'; } }
  if (starts(bytes, 0xd0, 0xcf, 0x11, 0xe0)) return 'oldoffice';
  const head = bytes.subarray(0, 4000); let odd = 0;
  for (const b of head) if (b === 0 || (b < 9) || (b > 13 && b < 32 && b !== 27)) odd++;
  return odd > head.length * 0.02 ? 'binary' : /\.eml$/i.test(name) ? 'eml' : 'text';
}

const statement = (s, how) => (s && s.txns.length ? { kind: 'statement', text: '', facts: { type: 'statement', how, txns: s.txns.slice(0, 3000), more: Math.max(0, s.txns.length - 3000), skipped: s.skipped, breaks: s.breaks, checked: s.checked, unsure: s.unsure || 0, from: s.txns[0].at.slice(0, 10), to: s.txns[s.txns.length - 1].at.slice(0, 10) } } : null);
const chat = (c, text) => ({ kind: 'chat', text: redactCase(text).slice(0, 60000), facts: { type: 'chat', ...c } });
// Reads one file. Returns {kind, text, facts}. facts.note says in plain words what could not be read.
export async function readFile(bytes, name, { password = '' } = {}) {
  const what = sniff(bytes, name), other = (note, kind = 'other', more = {}) => ({ kind, text: '', facts: { type: kind, note, ...more } });
  if (what === 'pdf') {
    const pdf = await readPdf(bytes, password), found = statement(readStatementLines(pdf.lines), 'pdf'), text = redactCase(pdf.lines.join('\n')).slice(0, 40000);
    if (found) return { ...found, facts: { ...found.facts, pages: pdf.pages, note: pdf.pictures ? `${pdf.pictures} of ${pdf.pages} pages are pictures and were not read.` : '' } };
    return text.trim().length > 40 ? { kind: 'text', text, facts: { type: 'text', pages: pdf.pages, note: 'No list of payments was found in this PDF. Its text is kept.' } } : other('This PDF holds only pictures. Add screenshots of the pages to have them read, or a CSV or Excel statement.');
  }
  if (what === 'xlsx') { for (const rows of await readXlsx(bytes)) { const s = statement(readStatementRows(rows), 'xlsx'); if (s) return s; } return other('No list of payments was found in this Excel file.'); }
  if (what === 'chatzip') { const zip = unzip(bytes), e = zip.entries.find(x => /\.txt$/i.test(x.name) && /chat/i.test(x.name)), text = utf8.decode(await zip.read(e)), c = readChat(text); return c ? chat({ ...c, in_zip: zip.entries.length }, text) : other('The chat inside this file could not be read.'); }
  if (what.startsWith('image/')) return other('No one has read this picture yet.', 'picture', { mime: what });
  if (what === 'apk') return other('This is an Android app. It is kept as evidence. To see what it can do, open it on the forensics desk.');
  if (what === 'oldoffice') return other('This is an old Office file (.xls or .doc). Save it as .xlsx or .csv and add it again to have it read.');
  if (what === 'text' || what === 'eml') {
    const text = bytes[0] === 0xff && bytes[1] === 0xfe ? new TextDecoder('utf-16le').decode(bytes) : utf8.decode(bytes), mail = readEmail(text);
    if (mail) { const { text: body, ...facts } = mail; return { kind: 'email', text: redactCase(body), facts: { type: 'email', ...facts } }; }
    const c = readChat(text); if (c) return chat(c, text);
    const s = statement(readStatementRows(readTable(text)), 'table'); if (s) return s;
    return { kind: 'text', text: redactCase(text).slice(0, 60000), facts: { type: 'text', note: '' } };
  }
  return other('This kind of file is kept, but it cannot be read here.');
}

// Identifiers and payment references named in a piece of evidence.
export function identifiersOf(e) {
  const out = new Map(), add = (kind, value, shown) => { if (value && out.size < 200) out.set(`${kind}|${value}`, { kind, value, shown: shown || value }); };
  if (e.facts?.type === 'statement') for (const t of e.facts.txns) { if (!t.debit) continue; add('upi', t.upi); add('ifsc', t.ifsc); if (/^\d{9,18}$/.test(t.account)) add('account', t.account); if (/^[A-Z0-9]{8,22}$/i.test(t.ref)) add('txn', t.ref.toUpperCase()); }
  else for (const x of extractEntities(e.text)) if (LINK_KINDS.includes(x.kind) || x.kind === 'ifsc') add(x.kind, x.value, x.shown);
  if (e.facts?.type === 'email') { add('email', e.facts.sender); add('email', e.facts.reply); for (const l of e.facts.links) add('link', l); }
  return [...out.values()];
}

const custody = (e, action, who, detail = null) => query('insert into evidence_log (id, evidence_id, case_id, who, action, detail) values ($1, $2, $3, $4, $5, $6)', [randomUUID(), e.id, e.case_id, who || null, action, detail]);
const shape = r => ({ id: r.id, case_id: r.case_id, ref: r.ref, created_at: iso(r.created_at), added_by: r.added_by, name: r.name, kind: r.kind, kind_name: KINDS[r.kind] || KINDS.other, size: r.size, sha256: r.sha256, facts: r.facts || {}, text: r.text || '', note: r.note });
const COLUMNS = 'id, case_id, ref, created_at, added_by, name, kind, size, sha256, facts, text, note';

export async function addEvidence({ case_id, name, data, password, note }, who) {
  if (!UUID.test(String(case_id || '')) || !(await query('select id from cases where id = $1', [case_id])).length) throw new HttpError(404, 'Choose the case this file belongs to.');
  if (typeof data !== 'string' || !/^[A-Za-z0-9+/=\s]+$/.test(data)) throw new HttpError(400, 'The file did not arrive.');
  const bytes = Buffer.from(data, 'base64'), title = String(name || 'file').replace(/[\u0000-\u001f<>]/g, ' ').split(/[\\/]/).pop().trim().slice(0, 160) || 'file';
  if (!bytes.length) throw new HttpError(400, 'This file is empty.');
  if (bytes.length > maxBytes()) throw new HttpError(413, `This file is too large. The limit here is ${maxBytes() / 1048576} MB.`);
  const sha = createHash('sha256').update(bytes).digest('hex'), same = await query('select e.ref, e.case_id, c.ref as case_ref from evidence e join cases c on c.id = e.case_id where e.sha256 = $1 limit 10', [sha]);
  const here = same.find(s => s.case_id === case_id); if (here) throw new HttpError(409, `This exact file is already in this case as ${here.ref}.`);
  let read;
  try { read = await readFile(new Uint8Array(bytes), title, { password: String(password || '') }); }
  catch (err) { if (err.code === 'PASSWORD') throw Object.assign(new HttpError(422, err.message), { code: 'PASSWORD' }); read = { kind: 'other', text: '', facts: { type: 'other', note: `It could not be read: ${String(err.message).slice(0, 160)}` } }; }
  if (same.length) read.facts.also = [...new Set(same.map(s => s.case_ref))].slice(0, 5);
  const count = (await query('select count(*)::int as n from evidence_log where case_id = $1 and action = \'added\'', [case_id]))[0].n;
  if (count >= 200) throw new HttpError(400, 'This case already has 200 files.');
  const id = randomUUID(), ref = `E${count + 1}`;
  await query('insert into evidence (id, case_id, ref, added_by, name, kind, size, sha256, data, text, facts, note) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12)', [id, case_id, ref, who || null, title, read.kind, bytes.length, sha, bytes, read.text.replace(/\u0000/g, ''), JSON.stringify(read.facts).replace(/\\u0000/g, ''), redactCase(String(note || '').trim().slice(0, 500)) || null]);
  await custody({ id, case_id }, 'added', who, `${title}, ${bytes.length} bytes, SHA-256 ${sha}`);
  return getEvidence(id);
}
export async function listEvidence(case_id) {
  if (!UUID.test(String(case_id || ''))) return [];
  return (await query(`select ${COLUMNS} from evidence where case_id = $1 order by created_at`, [case_id])).map(shape);
}
export const evidenceLog = async id => (await query('select at, who, action, detail from evidence_log where evidence_id = $1 order by at', [need(id)])).map(r => ({ ...r, at: iso(r.at) }));
export async function getEvidence(id, who = null) {
  const r = (await query(`select ${COLUMNS} from evidence where id = $1`, [need(id)]))[0];
  if (!r) throw new HttpError(404, 'No evidence has that ID.');
  if (who) await custody(r, 'opened', who);
  return { ...shape(r), identifiers: identifiersOf(shape(r)), log: await evidenceLog(id) };
}
export async function fileOf(id, who, why = 'downloaded') {
  const r = (await query('select id, case_id, name, data, sha256, facts from evidence where id = $1', [need(id)]))[0];
  if (!r) throw new HttpError(404, 'No evidence has that ID.');
  const bytes = Buffer.from(r.data), intact = createHash('sha256').update(bytes).digest('hex') === r.sha256;
  await custody(r, why, who, intact ? 'The fingerprint matches the one taken when the file was added.' : 'WARNING: the fingerprint does not match.');
  if (!intact) throw new HttpError(409, 'The stored file no longer matches its fingerprint, so it is not handed out. Tell the person who runs this site.');
  return { name: r.name, bytes, mime: r.facts?.mime || 'application/octet-stream' };
}
// What a person typed or corrected, for example the text of a screenshot. The file itself is never changed.
export async function saveText(id, text, who, by = 'a person') {
  const e = await getEvidence(id), clean = redactCase(String(text || '').trim().slice(0, 20000));
  if (clean.length < 2) throw new HttpError(400, 'Write what the file says.');
  await query('update evidence set text = $2, facts = facts || $3::jsonb where id = $1', [id, clean, JSON.stringify({ read_by: by, note: by === 'a person' ? '' : 'Read by AI. Compare it with the picture before you rely on it.' })]);
  await custody(e, by === 'a person' ? 'text written' : 'read by AI', who, by === 'a person' ? null : by);
  return getEvidence(id);
}
export async function removeEvidence(id, who) {
  const e = await getEvidence(id);
  await query('delete from evidence where id = $1', [id]);
  await custody(e, 'removed', who, `${e.ref} ${e.name}, SHA-256 ${e.sha256}`);
}
export const custodyOfCase = async case_id => (await query('select l.at, l.who, l.action, l.detail, e.ref, e.name from evidence_log l left join evidence e on e.id = l.evidence_id where l.case_id = $1 order by l.at desc limit 200', [need(case_id)])).map(r => ({ ...r, at: iso(r.at) }));
export async function custodyText(case_id) {
  const rows = (await custodyOfCase(case_id)).reverse();
  return ['EVIDENCE LOG', `Printed ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} (India time)`, '', ...rows.map(r => `${new Date(r.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} | ${r.ref || '-'} | ${r.action} | ${r.who || 'not known'}${r.detail ? ` | ${r.detail}` : ''}`), '', 'SHA-256 is a fingerprint of the file. If one byte changes, the fingerprint changes.'].join('\n');
}

// ---- The money: which payments in the statements belong to this case ----
// A payment counts when the statement names the other side's payment ID, account or reference, or when amount and day both match the story.
export function moneyTrail(c, evidence) {
  const others = (c.entities || []).filter(e => e.role !== 'complainant' && e.role !== 'ignore'), has = (kind, v) => v && others.some(e => e.kind === kind && e.value.toLowerCase() === String(v).toLowerCase());
  const amounts = new Set(others.filter(e => e.kind === 'amount').map(e => Number(e.value))), days = new Set((c.days || []).filter(Boolean)), rows = [], maybe = [];
  for (const e of evidence.filter(x => x.facts?.type === 'statement')) {
    const seen = new Map();
    for (const t of e.facts.txns) {
      if (!t.debit) { if (t.credit && (has('upi', t.upi) || has('txn', t.ref))) rows.push({ ...pick(t), side: 'in', amount: t.credit, evidence: e.ref, why: 'money came back from, or was paid in by, an identifier in the case' }); continue; }
      const to = t.upi || t.account || t.name || '', first = to && !seen.has(to); if (to) seen.set(to, (seen.get(to) || 0) + 1);
      const why = has('upi', t.upi) ? 'its payment ID is named in the case' : has('txn', t.ref) ? 'its reference is named in the case' : has('account', t.account) ? 'its account is named in the case' : amounts.has(t.debit) && days.has(t.at.slice(0, 10)) ? 'the same amount on the same day as in the story' : '';
      const row = { ...pick(t), side: 'out', amount: t.debit, evidence: e.ref, first: Boolean(first) };
      if (why) rows.push({ ...row, why }); else if (first && t.debit >= 1000) maybe.push(row);
    }
    // Other payments to the same place, or to a new payee on the same day as a payment that counts.
    const known = rows.filter(r => r.evidence === e.ref && r.side === 'out'), places = new Set(known.flatMap(r => [r.upi, r.account]).filter(Boolean)), on = new Set(known.map(r => r.at.slice(0, 10)));
    for (let i = maybe.length - 1; i >= 0; i--) { const m = maybe[i]; if (m.evidence !== e.ref) continue; if (places.has(m.upi) || places.has(m.account)) { rows.push({ ...m, why: 'paid to the same place' }); maybe.splice(i, 1); } else if (!on.has(m.at.slice(0, 10)) && !(days.has(m.at.slice(0, 10)))) maybe.splice(i, 1); }
  }
  rows.sort((a, b) => (a.at < b.at ? -1 : 1)); maybe.sort((a, b) => (a.at < b.at ? -1 : 1));
  const sum = side => rows.filter(r => r.side === side).reduce((n, r) => n + r.amount, 0), to = new Map();
  for (const r of rows.filter(x => x.side === 'out')) { const k = r.upi || r.account || r.name || 'not named in the statement', t = to.get(k) || { to: k, name: r.name, n: 0, amount: 0 }; t.n++; t.amount += r.amount; to.set(k, t); }
  return { rows: rows.slice(0, 200), maybe: maybe.slice(0, 20), out: Math.round(sum('out') * 100) / 100, back: Math.round(sum('in') * 100) / 100, to: [...to.values()].sort((a, b) => b.amount - a.amount), statements: evidence.filter(x => x.facts?.type === 'statement').length };
}
const pick = t => ({ at: t.at, via: t.via, upi: t.upi, account: t.account, ifsc: t.ifsc, name: t.name, ref: t.ref, text: t.text });
export const paymentLine = r => `${rupees(r.amount)} ${r.side === 'in' ? 'came in from' : 'went to'} ${r.upi || r.account || r.name || 'a payee the statement does not name'}${r.via ? ` by ${r.via}` : ''}${r.ref ? `, reference ${r.ref}` : ''}`;
