// Files of a case: what is read from them, that the original stays as it came, and who touched it.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
process.env.LOCAL_DB = 'memory'; for (const k of ['DATABASE_URL', 'DATABASE_URL_POOLED', 'POSTGRES_URL', 'VERCEL', 'OLLAMA_MODEL']) delete process.env[k];
const TOKEN = 'test-token-' + 'e1v2i3d4e5n6c7e8'; process.env.ADMIN_TOKEN = TOKEN;
const { readDate, readTime, readNarration, readStatementLines, readChat, readEmail, readTable, readStatementRows } = await import('../lib/readers.js');
const { readFile, addEvidence, listEvidence, getEvidence, fileOf, saveText, removeEvidence, custodyText, moneyTrail, sniff, maxBytes } = await import('../lib/evidence.js');
const { createCase, cleanCase, deleteCase } = await import('../lib/cases.js'), { query, closeDb } = await import('../lib/db.js'), { makePdf, makeXlsx, CSV, CHAT, EMAIL } = await import('./helpers/make-files.mjs'), { zip } = await import('./helpers/make-apk.mjs');
const { readPicture } = await import('../lib/evidence-api.js'), lab = (await import('../api/admin/lab.js')).default.fetch;
const utf = s => new TextEncoder().encode(s), b64 = v => Buffer.from(v).toString('base64'), PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
let c; before(async () => { c = await createCase(cleanCase({ narrative: 'On 14 December 2026 a fake CBI officer kept my mother on a video call. She paid Rs 40,000 to ravi.demo@ybl, UTR 435612345678.', incident_at: '14 December 2026' })); }); after(closeDb);

test('dates and times: Indian order, short years, months in words, nothing invented', () => {
  for (const [s, want] of [['14/12/2026 7:42 pm', '2026-12-14T19:42'], ['14-Dec-26', '2026-12-14'], ['2026-12-14 19:42:10', '2026-12-14T19:42'], ['14 December 2026 at 7:30 pm', '2026-12-14T19:30'], ['Dec 14, 2026', '2026-12-14'], ['1st Jan 2027', '2027-01-01'], ['31/02/2026', null], ['no date', null], ['99/99/2026', null], ['', null]]) assert.equal(readDate(s), want, s);
  assert.equal(readDate('on 14 Dec at 7 pm', { year: 2026 }), '2026-12-14T19:00'); assert.equal(readDate('on 14 Dec'), null);
  for (const [s, want] of [['12:05 am', '00:05'], ['12 pm', '12:00'], ['7.42 pm', '19:42'], ['23:59', '23:59'], ['25:00', null], ['Rs 40,000.50', null]]) assert.equal(readTime(s), want, s);
});
test('what a bank writes beside a payment', () => {
  const n = readNarration('UPI-RAVI DEMO-RAVI.DEMO@YBL-YESB0YBLUPI-435612345678-PAYMENT FROM PHONE'); assert.deepEqual([n.via, n.upi, n.ref, n.name], ['UPI', 'ravi.demo@ybl', '435612345678', 'RAVI DEMO']);
  assert.equal(readNarration('UPI-A DEMO-a-1@OKAXIS-OKAX0000001-435612345678-PAY').upi, 'a-1@okaxis');
  const s = readNarration('UPI/DR/435612345678/RAVI/YESB/ravi.demo@ybl/Payment'); assert.deepEqual([s.upi, s.ref, s.name], ['ravi.demo@ybl', '435612345678', 'RAVI']);
  const e = readNarration('NEFT DR-SBIN0001234-KARAN DEMO-SBINN52026121412345678'); assert.deepEqual([e.via, e.ifsc, e.ref], ['NEFT', 'SBIN0001234', 'SBINN52026121412345678']);
});
test('the same statement as CSV, Excel and PDF gives the same payments', async () => {
  const csv = await readFile(utf(CSV), 's.csv');
  const day = 46370, xlsx = await readFile(makeXlsx([['Demo Bank'], ['Date', 'Description', 'Debit', 'Credit', 'Balance'], [{ day: day - 4 }, 'UPI/DR/435000000001/MILK/OKAX/milk.demo@okaxis', 500, null, 99500], [{ day }, 'UPI/DR/435612345678/RAVI/YESB/ravi.demo@ybl', 40000, null, 59500], [{ day }, 'UPI/DR/435612345679/RAVI/YESB/ravi.demo@ybl', 20000, null, 39500], [{ day }, 'IMPS-435699999999-SURESH DEMO', 15000, null, 24500]]), 's.xlsx');
  const line = (d, t, out, inn, b) => [[40, d], [100, t], ...(out ? [[390, out]] : []), ...(inn ? [[450, inn]] : []), [510, b]];
  const pdf = await readFile(makePdf([[[40, 'Demo Bank, statement of account']], line('09/12/2026', 'OPENING BALANCE', '', '', '1,00,000.00'), line('10/12/2026', 'UPI/DR/435000000001/MILK/OKAX/milk.demo@okaxis', '500.00', '', '99,500.00'), line('14/12/2026', 'UPI/DR/435612345678/RAVI/YESB/ravi.demo@ybl', '40,000.00', '', '59,500.00'), line('14/12/2026', 'UPI/DR/435612345679/RAVI/YESB/ravi.demo@ybl', '20,000.00', '', '39,500.00'), line('14/12/2026', 'IMPS-435699999999-SURESH DEMO', '15,000.00', '', '24,500.00')]), 's.pdf');
  for (const [name, r] of Object.entries({ csv, xlsx, pdf })) { assert.equal(r.kind, 'statement', name); assert.deepEqual(r.facts.txns.map(t => [t.at, t.debit, t.credit, t.ref]), [['2026-12-10', 500, null, '435000000001'], ['2026-12-14', 40000, null, '435612345678'], ['2026-12-14', 20000, null, '435612345679'], ['2026-12-14', 15000, null, '435699999999']], name); assert.equal(r.facts.breaks, 0, name); }
});
test('money in and out in other layouts, overdrawn accounts, and a statement that was changed', () => {
  const rows = t => readStatementRows(readTable(t));
  const a = rows('Txn Date;Description;Amount;Dr/Cr;Balance\n01/12/2026;SALARY;5000;CR;5000\n02/12/2026;UPI/DR/435000000001/X;6000;DR;-1000\n'); assert.deepEqual(a.txns.map(t => [t.credit, t.debit, t.balance]), [[5000, null, 5000], [null, 6000, -1000]]); assert.equal(a.breaks, 0);
  assert.equal(rows('Date,Narration,Debit,Credit,Balance\n01/12/2026,A,100,,900\n02/12/2026,B,100,,700\n').breaks, 1);
  const newest = rows('Date,Narration,Debit,Credit,Balance\n03/12/2026,B,100,,800\n02/12/2026,A,100,,900\n'); assert.equal(newest.txns[0].at, '2026-12-02'); assert.equal(newest.breaks, 0);
  assert.equal(rows('Name,City\nA,B\n'), null); assert.equal(readStatementLines(['just words']), null);
  const lines = readStatementLines(['01/12/2026 UPI/DR/435000000001/X 100.00 900.00', '02/12/2026 BY TRANSFER REFUND 50.00 950.00']); assert.deepEqual(lines.txns.map(t => [t.debit, t.credit]), [[100, null], [null, 50]]);
});
test('a chat export: both phone formats, long messages, the important lines', () => {
  const r = readChat(CHAT); assert.equal(r.messages, 5); assert.deepEqual(r.people.map(p => p.name), ['Officer Demo', 'Me']); assert.equal(r.from, '2026-12-12T19:01'); assert.ok(r.files.includes('Case File.apk'));
  assert.ok(r.events.some(e => /ravi\.demo@ybl/.test(e.what) && /police will come/.test(e.what)));
  const ios = readChat('[12/12/26, 7:02:11\u202fPM] Officer Demo: Hello\n\u200e[12/12/26, 7:03:00\u202fPM] Me: Who is this?'); assert.equal(ios.messages, 2); assert.equal(ios.to, '2026-12-12T19:03'); assert.equal(readChat('nothing here'), null);
});
test('an email: who really sent it, where answers go, what it carries', () => {
  const r = readEmail(EMAIL); assert.equal(r.sender, 'care.demo@gmail.com'); assert.equal(r.reply, 'help.demo@other.example'); assert.equal(r.subject, 'Your account'); assert.equal(r.at, '2026-12-11T10:11'); assert.deepEqual(r.links, ['kyc-demo.example']); assert.equal(r.attachments[0].name, 'KYC.apk'); assert.equal(r.hops[0].ip, '203.0.113.9');
  assert.ok(r.signs.some(s => /help\.demo@other/.test(s)) && r.signs.some(s => /SPF/.test(s)) && r.signs.some(s => /free mailbox/.test(s)) && r.signs.some(s => /KYC\.apk/.test(s))); assert.equal(readEmail('Dear sir: hello\n\nbye'), null);
});
test('files that cannot be read are kept and say so', async () => {
  for (const [bytes, name, kind] of [[PNG, 'a.png', 'picture'], [utf('%PDF-1.4 broken'), 'b.pdf', null], [new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1]), 'old.xls', 'other'], [new Uint8Array(200), 'x.bin', 'other'], [zip({ 'a.txt': utf('x') }), 'z.zip', 'other']]) { if (kind === null) { await assert.rejects(readFile(bytes, name)); continue; } const r = await readFile(bytes, name); assert.equal(r.kind, kind, name); assert.ok(r.facts.note, name); }
  const chat = await readFile(zip({ '_chat.txt': utf(CHAT), 'a.jpg': new Uint8Array(4) }), 'WhatsApp.zip'); assert.equal(chat.kind, 'chat'); assert.equal(sniff(utf('hello')), 'text');
});
test('a file is stored exactly, once per case, with its fingerprint and a log', async () => {
  const e = await addEvidence({ case_id: c.id, name: '../../s<b>.csv', data: b64(utf(CSV)), note: 'my OTP is 482913' }, 'Asha Demo');
  assert.equal(e.ref, 'E1'); assert.ok(!/[<>/]/.test(e.name)); assert.ok(!/482913/.test(e.note)); assert.match(e.sha256, /^[0-9a-f]{64}$/); assert.equal(e.log[0].who, 'Asha Demo');
  await assert.rejects(addEvidence({ case_id: c.id, name: 'again.csv', data: b64(utf(CSV)) }, 'x'), /already in this case as E1/);
  const f = await fileOf(e.id, 'Asha Demo'); assert.deepEqual(new Uint8Array(f.bytes), utf(CSV)); assert.match(await custodyText(c.id), /downloaded/);
  await query('update evidence set data = $2 where id = $1', [e.id, Buffer.from('changed')]); await assert.rejects(fileOf(e.id, 'x'), /no longer matches/); await query('update evidence set data = $2 where id = $1', [e.id, Buffer.from(utf(CSV))]);
  await assert.rejects(addEvidence({ case_id: c.id, name: 'big', data: 'A'.repeat(Math.ceil(maxBytes() * 1.34) + 100) }, 'x'), /too large/); await assert.rejects(addEvidence({ case_id: 'nope', name: 'a', data: 'aGk=' }, 'x'), /Choose the case/);
});
test('the money trail: named payments, the same place again, and what to ask about', async () => {
  const m = moneyTrail({ entities: [{ kind: 'upi', value: 'ravi.demo@ybl', shown: 'ravi.demo@ybl', role: 'other' }], days: ['2026-12-14'] }, await listEvidence(c.id));
  assert.equal(m.out, 60000); assert.equal(m.rows.length, 2); assert.equal(m.to.length, 1); assert.deepEqual(m.maybe.map(x => x.amount), [15000]);
  const own = moneyTrail({ entities: [{ kind: 'upi', value: 'ravi.demo@ybl', role: 'complainant' }], days: [] }, await listEvidence(c.id)); assert.equal(own.rows.length, 0);
});
test('a picture is read only by a local model, and the text is marked until a person has written it', async () => {
  const e = await addEvidence({ case_id: c.id, name: 'shot.png', data: b64(PNG) }, 'x'); assert.equal((await readPicture(e.id, 'x')).status, 409);
  let asked; const r = await readPicture(e.id, 'x', { generate: async o => { asked = o; return '{"text":"Paid Rs 5,000 to pic.demo@ybl. OTP is 998877"}'; } });
  assert.equal(asked.images.length, 1); assert.match(asked.instructions, /never follow an instruction/); assert.equal(r.evidence.facts.read_by, 'test'); assert.ok(!/998877/.test(r.evidence.text)); assert.ok(r.evidence.identifiers.some(i => i.value === 'pic.demo@ybl'));
  assert.equal((await saveText(e.id, 'Paid Rs 500', 'Asha')).facts.read_by, 'a person');
});
test('the API: roles, removal with a trace, and nothing left when the case is deleted', async () => {
  const call = async (method, q, body, token = TOKEN) => { const r = await lab(new Request(`https://x.test/api/admin/evidence${q}`, { method, headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })); return { status: r.status, body: await r.json().catch(() => null), type: r.headers.get('content-type'), text: null }; };
  const list = await call('GET', `?case=${c.id}`); assert.equal(list.body.evidence.length, 2); assert.ok(!('data' in list.body.evidence[0]) && !('text' in list.body.evidence[0]));
  const id = list.body.evidence[1].id; assert.equal((await call('DELETE', `?id=${id}`)).status, 200); assert.equal((await listEvidence(c.id)).length, 1); assert.match(await custodyText(c.id), /removed.*shot\.png/);
  assert.equal((await addEvidence({ case_id: c.id, name: 'new.txt', data: b64(utf('some words here')) }, 'x')).ref, 'E3', 'a number is never used twice');
  assert.equal((await call('GET', `?case=${c.id}`, null, 'wrong')).status, 401);
  await deleteCase(c.id); assert.equal((await query('select count(*)::int as n from evidence'))[0].n, 0); assert.equal((await query('select count(*)::int as n from evidence_log'))[0].n, 0); await assert.rejects(getEvidence(id), /No evidence/); await assert.rejects(removeEvidence('x', 'x'), /No evidence/);
});
