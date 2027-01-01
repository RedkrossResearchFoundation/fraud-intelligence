// Reads files that people bring: bank statements (CSV, Excel, PDF), WhatsApp chat exports and saved emails. No AI and no network.
// Every reader says what it could not read, and never guesses a figure: an amount that is not in the file is left empty.
import { openZip } from '../public/apk.js';
import { extractEntities, redactCase } from './entities.js';
import { findLinks } from './signals.js';

// The zip reader wants the bytes in a buffer of their own.
export const unzip = bytes => openZip(new Uint8Array(bytes).buffer);
const utf8 = new TextDecoder('utf-8'), MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const two = n => String(n).padStart(2, '0');

// "14/12/2026 7:42 pm", "14-Dec-26", "2026-12-14 19:42:10" -> "2026-12-14T19:42". Indian order: the day comes first. Times are India time.
export function readDate(input, { year = null } = {}) {
  const s = String(input ?? '').trim(); let y, m, d;
  let r = /\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/.exec(s);
  if (r) [y, m, d] = [+r[1], +r[2], +r[3]];
  else if ((r = /\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/.exec(s))) [d, m, y] = [+r[1], +r[2], +r[3]];
  else if ((r = /\b(\d{1,2})(?:st|nd|rd|th)?[\s-]+([A-Za-z]{3})[a-z]*\.?,?[\s-]*(\d{4}|\d{2}(?!\s*[:.]\s*\d))?\b/.exec(s)) && MONTHS[r[2].toLowerCase()]) [d, m, y] = [+r[1], MONTHS[r[2].toLowerCase()], r[3] ? +r[3] : year];
  else if ((r = /\b([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?(?:\s+(\d{4}))?\b/.exec(s)) && MONTHS[r[1].toLowerCase()]) [m, d, y] = [MONTHS[r[1].toLowerCase()], +r[2], r[3] ? +r[3] : year];
  else return null;
  if (y === null || y === undefined) return null;
  if (y < 100) y += 2000;
  if (m > 12 && d <= 12) [m, d] = [d, m];
  if (!(y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate())) return null;
  const t = readTime(s.slice(r.index + r[0].length)) || readTime(s.slice(0, r.index));
  return `${y}-${two(m)}-${two(d)}${t ? `T${t}` : ''}`;
}
export function readTime(input) {
  const r = /(?<![\d:])(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?\s*([ap])\.?\s*m\b/i.exec(input) || /(?<![\d:.])(\d{1,2})\s*()([ap])\.?\s*m\b/i.exec(input) || /(?<![\d:.,])([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?(?![\d:])/.exec(input);
  if (!r) return null;
  let h = +r[1]; const min = r[2] ? +r[2] : 0, half = r[3]?.toLowerCase();
  if (half) { if (h < 1 || h > 12) return null; h = (h % 12) + (half === 'p' ? 12 : 0); }
  return h > 23 || min > 59 ? null : `${two(h)}:${two(min)}`;
}

const money = v => { const s = String(v ?? '').replace(/(?:₹|\brs\.?|\binr\b)/gi, '').replace(/[,\s]/g, ''); const m = /^\(?-?(\d+(?:\.\d{1,2})?)\)?(?:cr|dr)?\.?$/i.exec(s); return m ? Number(m[1]) : null; };
// A balance may be below zero: "-250.00", "(250.00)" or "250.00 Dr".
const level = v => { const n = money(v); return n !== null && (/^\s*[-(]/.test(String(v).replace(/(?:₹|\brs\.?|\binr\b)/gi, '')) || /dr\.?\s*$/i.test(String(v))) ? -n : n; };

// What the text of one bank entry says: how it went, to whom, and its reference.
const WAYS = [['UPI', /\bupi\b/i], ['IMPS', /\bimps\b/i], ['NEFT', /\bneft\b/i], ['RTGS', /\brtgs\b/i], ['Aadhaar withdrawal', /\baeps\b/i], ['Cash machine', /\b(?:atm|atw|nfs|cash wdl)\b/i], ['Card', /\b(?:pos|ecom|visa|mastercard|rupay|debit card)\b/i], ['Cheque', /\b(?:chq|cheque|clg)\b/i]];
const PLAIN = /^(?:upi|imps|neft|rtgs|dr|cr|p2[am]|p2p|to|by|from|transfer|trf|payment|paid|pay|via|mb|ib|inb|mob|net|bank(?:ing)?|na|null|ref|no|txn|collect|request|sent|using|for|and|the|online|fund|self|remarks?|other|phonepe|paytm|gpay|google|bharatpe|cred|amazon|yes|axis|icici|hdfc|sbi|kotak|pnb|idfc|state|india|of|ltd|limited|upiintent|oid\w*)$/i;
export function readNarration(text) {
  const s = String(text ?? ''), via = WAYS.find(([, re]) => re.test(s))?.[0] || '';
  let upi = /(?<![A-Za-z0-9._-])([A-Za-z0-9][A-Za-z0-9._-]{1,63}@[A-Za-z][A-Za-z0-9]{1,24})(?![A-Za-z0-9]*\.[A-Za-z])/.exec(s)?.[1].toLowerCase() || '', ifsc = /\b([A-Z]{4}0[A-Z0-9]{6})\b/.exec(s.toUpperCase())?.[1] || '';
  // Some banks join the parts with a hyphen (UPI-NAME-name@bank-IFSC-reference), so the name must not stick to the payment ID.
  if (/^\s*upi-/i.test(s) && upi.includes('-')) { const p = upi.split('-'), last = p.pop(); upi = /^\d{1,3}@/.test(last) && p.length ? `${p.pop()}-${last}` : last; }
  // In a PDF the text wraps in the middle of a payment ID or a number ("ravi.demo @ybl"). Between slashes the parts are whole again without the spaces.
  const parts = s.split('/').length > 3 ? s.replace(/\s+/g, '').split('/') : [], whole = parts.find(p => /^[a-z0-9][a-z0-9._-]{1,63}@[a-z][a-z0-9]{1,24}$/i.test(p)); if (whole) upi = whole.toLowerCase();
  const ref = parts.find(p => /^\d{12}$/.test(p)) || (/\b([A-Z]{4}[A-Z0-9]\d{16,17}|[A-Z]{4}[NRH]\d{10,14}|N\d{12,16})\b/.exec(s.toUpperCase()) || /(?<!\d)(\d{12})(?!\d)/.exec(s))?.[1] || '', account = /\b(?:a\/c|ac|acct|account)\s*(?:no\.?)?\s*[:-]?\s*([xX*]*\d{4,18})\b/i.exec(s)?.[1] || '';
  const name = s.replace(upi ? new RegExp(upi.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') : '\u0000', ' ').split(/[/|:_-]+|\s{2,}/).map(x => x.trim()).filter(x => /^[A-Za-z][A-Za-z .&']{2,40}$/.test(x) && !x.split(/\s+/).every(w => PLAIN.test(w)))[0]?.split(/\s+/).reduce((a, w) => (a.length || !PLAIN.test(w) ? [...a, w] : a), []).join(' ') || '';
  return { via, upi, ifsc, ref, account, name: name.replace(/\s+/g, ' ').slice(0, 40) };
}

const HEAD = {
  date: /^(?:(?:txn|tran(?:s(?:action)?)?|value|posting|post)\.?\s*)?date\b|^date\b|तारीख|दिनांक/i, text: /narration|description|particulars?|details|remarks|transaction(?!.*(?:date|amount|type|id))|विवरण/i,
  debit: /debit|withdraw|\bdr\b|paid out|money out|निकासी/i, credit: /credit|deposit|\bcr\b|paid in|money in|जमा/i, balance: /balance|शेष/i, ref: /ref|utr|chq|cheque|txn id|transaction id/i, amount: /^(?:txn |transaction )?amount\b|^amt\b|राशि/i, type: /^(?:dr\s*\/\s*cr|cr\s*\/\s*dr|type|txn type)\b/i
};
// rows: a table as lists of texts. Finds the heading row by itself, because statements start with the bank's address.
export function readStatementRows(rows) {
  let at = -1, col = {};
  for (let i = 0; i < Math.min(rows.length, 80); i++) {
    const c = {};
    for (const [n, cell] of rows[i].entries()) { const t = String(cell ?? '').trim(); if (!t || t.length > 40) continue; for (const k of ['balance', 'type', 'debit', 'credit', 'date', 'ref', 'amount', 'text']) if (c[k] === undefined && HEAD[k].test(t)) { c[k] = n; break; } }
    if (c.date !== undefined && (c.debit !== undefined || c.credit !== undefined || c.amount !== undefined) && (c.text !== undefined || c.ref !== undefined || c.balance !== undefined)) { at = i; col = c; break; }
  }
  if (at < 0) return null;
  const txns = []; let skipped = 0;
  for (const row of rows.slice(at + 1)) {
    const cell = k => (col[k] === undefined ? '' : String(row[col[k]] ?? '').trim()), date = readDate(cell('date')), text = cell('text');
    let debit = money(cell('debit')), credit = money(cell('credit'));
    if (col.amount !== undefined && debit === null && credit === null) { const a = money(cell('amount')), out = /dr|debit|^d$/i.test(cell('type')) || /^\(?-|dr\.?$/i.test(cell('amount')); if (a !== null) { if (out) debit = a; else if (/cr|credit|^c$/i.test(cell('type')) || /cr\.?$/i.test(cell('amount'))) credit = a; } }
    if (!date) { if (text && txns.length && !debit && !credit) { const t = txns[txns.length - 1]; t.text = `${t.text} ${text}`.slice(0, 300); } else if (row.some(x => String(x ?? '').trim())) skipped++; continue; }
    if (!debit && !credit) { skipped++; continue; }
    txns.push({ at: date, text: text.slice(0, 300), debit: debit || null, credit: credit || null, balance: level(cell('balance')), ref: cell('ref').slice(0, 40) });
  }
  return finish(txns, skipped);
}
function finish(txns, skipped) {
  for (const t of txns) { const n = readNarration(`${t.text} ${t.ref}`); Object.assign(t, { via: n.via, upi: n.upi, ifsc: n.ifsc, account: n.account, name: readNarration(t.text).name, ref: n.ref || (/\d{6,}/.test(t.ref) ? t.ref : '') }); }
  // A balance that does not follow from the one before it means that a line is missing, was misread, or was changed.
  let breaks = 0; const up = txns.length > 1 && txns[0].at > txns[txns.length - 1].at, inOrder = up ? [...txns].reverse() : txns;
  for (let i = 1; i < inOrder.length; i++) { const a = inOrder[i - 1].balance, b = inOrder[i].balance; if (a !== null && b !== null && Math.abs(a - (inOrder[i].debit || 0) + (inOrder[i].credit || 0) - b) > 0.02) breaks++; }
  return { txns: inOrder, skipped, breaks, checked: inOrder.filter(t => t.balance !== null).length > 1 };
}

// Lines of text from a PDF: "14/12/26 UPI/... 435612345678 40,000.00 12,345.67". Which side the amount is on comes from the balance.
export function readStatementLines(lines) {
  const raw = []; let skipped = 0, opening = null;
  for (const line of lines) {
    const s = line.replace(/\s+/g, ' ').trim(), d = /^(?:\d{1,5}\s+)?(\d{1,2}[-/. ](?:\d{1,2}|[A-Za-z]{3,9})[-/. ,]+\d{2,4}|\d{4}-\d{2}-\d{2})\b/.exec(s);
    if (!d || !readDate(d[1])) { if (raw.length && s && !/^(?:page|statement|opening|closing|total|balance)\b/i.test(s) && raw[raw.length - 1].text.length < 240 && !/\d[\d,]*\.\d{2}\s*(?:cr|dr)?$/i.test(s)) raw[raw.length - 1].text += ` ${s}`; continue; }
    const rest = s.slice(d.index + d[0].length).replace(/^\s*(?:\d{1,2}[-/. ](?:\d{1,2}|[A-Za-z]{3,9})[-/. ,]+\d{4})\b/, ''), nums = [...rest.matchAll(/(?<![\w./@-])(-?(?:\d{1,3}(?:,\d{2,3})*|\d+)\.\d{2})\s*(cr|dr)?\b/gi)];
    if (!nums.length) { skipped++; continue; }
    if (/\b(?:opening|closing) balance\b|\b[bc]\s*\/\s*f\b|brought forward|carried forward/i.test(rest)) { if (opening === null && !raw.length) opening = level(nums[nums.length - 1][0]); continue; }
    const last = nums.length > 1 ? nums[nums.length - 1] : null, amt = nums.length > 1 ? nums[nums.length - 2] : nums[0];
    raw.push({ at: readDate(`${d[1]} ${rest.slice(0, 12)}`) || readDate(d[1]), text: rest.slice(0, amt.index).trim().slice(0, 300), amount: money(amt[1]), side: (amt[2] || '').toLowerCase(), balance: last ? level(last[0]) : null, ref: '' });
  }
  if (raw.length < 2) return null;
  const down = raw[0].at > raw[raw.length - 1].at, order = down ? [...raw].reverse() : raw; let before = down ? null : opening, unsure = 0;
  const txns = order.map(r => {
    let out = r.side === 'dr' ? true : r.side === 'cr' ? false : null;
    if (before !== null && r.balance !== null) { if (Math.abs(before - r.amount - r.balance) < 0.02) out = true; else if (Math.abs(before + r.amount - r.balance) < 0.02) out = false; }
    if (out === null) { if (/\b(?:\/dr\/|to transfer|paid|sent|wdl|withdraw|purchase|debit)\b|\/dr\b/i.test(r.text)) out = true; else if (/\b(?:by transfer|received|deposit|salary|credit|refund)\b|\/cr\b/i.test(r.text)) out = false; else unsure++; }
    before = r.balance;
    return { at: r.at, text: r.text, debit: out === true ? r.amount : null, credit: out === false ? r.amount : null, unsure: out === null ? r.amount : undefined, balance: r.balance, ref: '' };
  });
  return { ...finish(txns, skipped), unsure };
}

export function readTable(text) {
  const s = String(text ?? '').replace(/^\ufeff/, ''), head = s.split(/\r?\n/).slice(0, 40).join('\n'), count = c => head.split(c).length, sep = count('\t') > count(',') ? '\t' : count(';') > count(',') * 1.5 ? ';' : count('|') > count(',') * 1.5 ? '|' : ',';
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i = 0; i < s.length && rows.length < 20000; i++) {
    const ch = s[i];
    if (quoted) { if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch; }
    else if (ch === '"' && !cell.trim()) { quoted = true; cell = ''; } else if (ch === sep) { row.push(cell); cell = ''; } else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else if (ch !== '\r') cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const untag = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, '\'').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(+n, 0x10ffff))).replace(/&amp;/g, '&');
// The first sheets of an Excel file as rows. Dates are kept in Excel as day numbers, so numbers under a date style are turned back.
export async function readXlsx(bytes) {
  const zip = unzip(bytes), get = async n => { const e = zip.entries.find(x => x.name === n); return e ? utf8.decode(await zip.read(e)) : ''; };
  const shared = [...(await get('xl/sharedStrings.xml')).matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map(m => untag([...m[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(t => t[1]).join('')));
  const styles = await get('xl/styles.xml'), custom = new Set([...styles.matchAll(/<numFmt\b[^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"/g)].filter(m => /[dy]/i.test(m[2].replace(/\[[^\]]*\]|"[^"]*"/g, ''))).map(m => +m[1])), xfs = [.../<cellXfs\b[\s\S]*?<\/cellXfs>/.exec(styles)?.[0].matchAll(/<xf\b[^>]*numFmtId="(\d+)"/g) || []].map(m => +m[1]), isDate = s => { const f = xfs[+s]; return (f >= 14 && f <= 22) || custom.has(f); };
  const sheets = [];
  for (const e of zip.entries.filter(x => /^xl\/worksheets\/sheet\d+\.xml$/.test(x.name)).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })).slice(0, 3)) {
    const xml = utf8.decode(await zip.read(e)), rows = [];
    for (const r of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const row = [];
      for (const c of r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = /\br="([A-Z]+)\d+"/.exec(c[1])?.[1], type = /\bt="(\w+)"/.exec(c[1])?.[1], style = /\bs="(\d+)"/.exec(c[1])?.[1], v = /<v>([\s\S]*?)<\/v>/.exec(c[2] || '')?.[1];
        const n = ref ? [...ref].reduce((x, ch) => x * 26 + ch.charCodeAt(0) - 64, 0) - 1 : row.length; if (n > 60) continue;
        row[n] = type === 's' ? shared[+v] ?? '' : type === 'inlineStr' ? untag([...(c[2] || '').matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(t => t[1]).join('')) : v !== undefined && isDate(style) && Number(v) > 20000 && Number(v) < 80000 ? new Date(Math.round((Number(v) - 25569) * 864e5)).toISOString().slice(0, 16).replace('T', ' ').replace(/ 00:00$/, '') : untag(v ?? '');
      }
      rows.push(Array.from(row, x => x ?? '')); if (rows.length >= 20000) break;
    }
    sheets.push(rows);
  }
  if (!sheets.length) throw new Error('This is not an Excel workbook.');
  return sheets;
}

// Text of a PDF, line by line, read by position. password: for statements that the bank has locked. It is used once and not kept.
export async function readPdf(bytes, password = '') {
  const { getDocumentProxy } = await import('unpdf');
  let doc;
  try { doc = await getDocumentProxy(new Uint8Array(bytes), { ...(password ? { password } : {}), isEvalSupported: false }); }
  catch (err) { if (/password/i.test(`${err?.name} ${err?.message}`)) throw Object.assign(new Error(password ? 'That password did not open the PDF.' : 'This PDF is locked. Type its password; banks usually say in the email what it is.'), { code: 'PASSWORD' }); throw new Error('This PDF could not be read.'); }
  const out = []; let pictures = 0;
  for (let n = 1; n <= Math.min(doc.numPages, 60); n++) {
    const items = (await (await doc.getPage(n)).getTextContent()).items.filter(i => i.str && i.str.trim()), lines = new Map();
    if (!items.length) pictures++;
    for (const i of items) { const y = i.transform[5], key = [...lines.keys()].find(k => Math.abs(k - y) < 3) ?? y; if (!lines.has(key)) lines.set(key, []); lines.get(key).push({ x: i.transform[4], w: i.width || 0, s: i.str }); }
    for (const [, parts] of [...lines].sort((a, b) => b[0] - a[0])) { parts.sort((a, b) => a.x - b.x); let s = '', end = null; for (const p of parts) { s += (end !== null && p.x - end > 1 ? (p.x - end > 12 ? '  ' : ' ') : '') + p.s; end = p.x + p.w; } out.push(s.trim()); }
  }
  return { lines: out, pages: doc.numPages, pictures };
}

// ---- WhatsApp chat export ("Export chat", without media) ----
const LINE = /^\u200e?\[?(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}),?\s+(\d{1,2}[:.]\d{2}(?:[:.]\d{2})?\s*(?:[ap]\.?\s?m\.?)?)\]?\s*(?:[-–]\s*)?(.*)$/i;
export function readChat(text) {
  const msgs = [], src = String(text ?? '').replace(/[\u200e\u200f\u202a-\u202e]/g, '').replace(/\u202f|\u00a0/g, ' ');
  for (const line of src.split(/\r?\n/).slice(0, 60000)) {
    const m = LINE.exec(line);
    if (m) { const w = /^([^:]{1,60}):\s([\s\S]*)$/.exec(m[3]); msgs.push({ at: readDate(`${m[1]} ${m[2]}`), who: w ? w[1].trim() : '', text: w ? w[2] : m[3] }); }
    else if (msgs.length && line.trim()) msgs[msgs.length - 1].text += `\n${line}`;
  }
  const real = msgs.filter(m => m.at);
  if (real.length < 2) return null;
  const count = new Map(); for (const m of real) if (m.who) count.set(m.who, (count.get(m.who) || 0) + 1);
  const events = [], push = (m, what) => { if (events.length < 60) events.push({ at: m.at, what: `${m.who || 'The app'}: ${what}` }); }, short = s => redactCase(s.replace(/\s+/g, ' ').trim()).slice(0, 180);
  push(real[0], `first message. ${short(real[0].text)}`);
  for (const m of real.slice(1)) {
    const found = extractEntities(m.text), app = /[\w .()-]+\.(?:apk|xapk)\b/i.exec(m.text);
    if (app) push(m, `an app file was sent: ${app[0].trim().slice(0, 80)}`);
    else if (found.some(e => ['upi', 'account', 'crypto', 'txn'].includes(e.kind))) push(m, short(m.text));
    else if (/\b(?:arrest|warrant|police|cbi|customs|narcotics|court|fir|expire|blocked|last chance|within \d+ (?:min|hour)|urgent|do not tell|don'?t tell|video call)\b/i.test(m.text) && m.text.length < 600) push(m, short(m.text));
  }
  return { people: [...count].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([name, n]) => ({ name: name.slice(0, 60), n })), messages: real.length, from: real[0].at, to: real[real.length - 1].at, events, files: [...new Set(real.flatMap(m => [...m.text.matchAll(/[\w .()-]+\.(?:apk|xapk|pdf|exe|zip)\b/gi)].map(x => x[0].trim().slice(0, 80))))].slice(0, 20) };
}

// ---- A saved email (.eml) ----
const words = s => String(s ?? '').replace(/=\?([\w-]+)\?([bq])\?([^?]*)\?=(?:\s+(?==\?))?/gi, (_, cs, enc, t) => { try { return new TextDecoder(cs).decode(enc.toLowerCase() === 'b' ? Buffer.from(t, 'base64') : Buffer.from(t.replace(/_/g, ' ').replace(/=([0-9a-f]{2})/gi, (x, h) => String.fromCharCode(parseInt(h, 16))), 'latin1')); } catch { return t; } });
const address = s => { const m = /<([^<>\s]+@[^<>\s]+)>/.exec(s) || /([^\s<>"',;]+@[^\s<>"',;]+)/.exec(s); return m ? m[1].toLowerCase() : ''; }, domain = a => a.split('@')[1] || '';
export function readEmail(text) {
  const src = String(text ?? '').replace(/\r\n/g, '\n'), cut = src.indexOf('\n\n'), head = (cut < 0 ? src : src.slice(0, cut)).replace(/\n[ \t]+/g, ' '), body = cut < 0 ? '' : src.slice(cut + 2), h = new Map();
  for (const line of head.split('\n')) { const m = /^([A-Za-z][\w-]*):\s?(.*)$/.exec(line); if (m) { const k = m[1].toLowerCase(); h.set(k, [...(h.get(k) || []), m[2]]); } }
  if (!h.has('from') || (!h.has('received') && !h.has('subject') && !h.has('date'))) return null;
  const one = k => words(h.get(k)?.[0] || '').trim(), from = one('from'), sender = address(from), reply = address(one('reply-to')), bounce = address(one('return-path')), auth = (h.get('authentication-results') || []).join(' ').toLowerCase(), verdict = k => new RegExp(`\\b${k}=(\\w+)`).exec(auth)?.[1] || null;
  const parts = []; const walk = (hd, b, depth) => {
    const type = /content-type:\s*([\w/+.-]+)/i.exec(hd)?.[1].toLowerCase() || 'text/plain', mark = /boundary="?([^"\s;]+)"?/i.exec(hd)?.[1];
    if (type.startsWith('multipart/') && mark && depth < 5) { for (const p of b.split(`--${mark}`).slice(1)) { if (p.startsWith('--')) break; const q = p.replace(/^\n/, ''), c = q.indexOf('\n\n'); if (c >= 0) walk(q.slice(0, c).replace(/\n[ \t]+/g, ' '), q.slice(c + 2), depth + 1); } return; }
    const enc = /content-transfer-encoding:\s*([\w-]+)/i.exec(hd)?.[1].toLowerCase(), name = words(/(?:file)?name\*?="?([^";\n]+)"?/i.exec(hd)?.[1] || ''), raw = enc === 'base64' ? Buffer.from(b.replace(/\s/g, ''), 'base64') : enc === 'quoted-printable' ? Buffer.from(b.replace(/=\n/g, '').replace(/=([0-9a-f]{2})/gi, (x, v) => String.fromCharCode(parseInt(v, 16))), 'latin1') : Buffer.from(b);
    parts.push({ type, name, size: raw.length, text: !name && type.startsWith('text/') ? raw.toString('utf8') : '' });
  };
  walk(head, body, 0);
  const html = parts.filter(p => p.type === 'text/html').map(p => p.text).join('\n'), plain = parts.filter(p => p.type === 'text/plain').map(p => p.text).join('\n') || html.replace(/<(?:style|script)[\s\S]*?<\/(?:style|script)>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ');
  const links = [...new Set(findLinks(`${plain} ${[...html.matchAll(/href="([^"]+)"/gi)].map(m => m[1]).join(' ')}`.toLowerCase()).map(l => l.host.replace(/^www\./, '')))].slice(0, 20), attachments = parts.filter(p => p.name).map(p => ({ name: p.name.slice(0, 120), size: p.size })), shown = from.replace(/<[^>]*>/, '').replace(/"/g, '').trim();
  const signs = [], sign = (yes, t) => { if (yes) signs.push(t); };
  sign(reply && domain(reply) !== domain(sender), `Answers go to another address: ${reply}`); sign(bounce && domain(bounce) && !domain(bounce).endsWith(domain(sender).split('.').slice(-2).join('.')), `It was sent through another domain: ${domain(bounce)}`);
  for (const [k, n] of [['spf', 'SPF'], ['dkim', 'DKIM'], ['dmarc', 'DMARC']]) sign(verdict(k) && !['pass', 'none', 'bestguesspass'].includes(verdict(k)), `The ${n} check of the receiving server says "${verdict(k)}"`);
  sign(address(shown) && address(shown) !== sender, 'The name shown is another email address'); sign(/\b(?:bank|police|court|cbi|income ?tax|rbi|sbi|hdfc|icici|customer care|support)\b/i.test(shown) && /(?:gmail|yahoo|outlook|hotmail|proton\w*)\./.test(`${domain(sender)}.`), `It calls itself "${shown.slice(0, 60)}" but comes from a free mailbox`); sign(attachments.some(a => /\.(?:apk|exe|js|scr|html?|zip|iso)$/i.test(a.name)), `It carries a risky file: ${attachments.filter(a => /\.(?:apk|exe|js|scr|html?|zip|iso)$/i.test(a.name)).map(a => a.name).join(', ')}`);
  const hops = (h.get('received') || []).map(r => ({ from: /\bfrom\s+([\w.-]+)/i.exec(r)?.[1] || '', ip: /\[(?:IPv6:)?([\da-f.:]{7,45})\]/i.exec(r)?.[1] || '', at: readDate(r.split(';').pop()) })).slice(0, 12);
  return { from: from.slice(0, 160), sender, reply, subject: one('subject').slice(0, 200), at: readDate(one('date')), sent: one('date').slice(0, 60), auth: { spf: verdict('spf'), dkim: verdict('dkim'), dmarc: verdict('dmarc') }, hops, links, attachments, signs, text: plain.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 20000) };
}
