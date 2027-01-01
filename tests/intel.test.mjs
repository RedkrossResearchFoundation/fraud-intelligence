// The intelligence desk: whose identifier it is, linking, scoring, alerts, lists in and out, and the admin API, against an in-process Postgres.
process.env.LOCAL_DB = 'memory';
delete process.env.DATABASE_URL; delete process.env.DATABASE_URL_POOLED; delete process.env.POSTGRES_URL;
delete process.env.AI_GATEWAY_MODEL; delete process.env.OLLAMA_MODEL; delete process.env.AI_PROVIDER; delete process.env.INTEL_PUBLIC_MATCH;
const TOKEN = 'test-token-' + 'c4d5e6f7a8b9c0d1e2f3';   // a throwaway value for this test run only
process.env.ADMIN_TOKEN = TOKEN;

import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
const { extractEntities, guessRole, readIdentifiers } = await import('../lib/entities.js');
const { cluesFor, countryOf, isNeutral } = await import('../lib/clues.js');
const intelLib = await import('../lib/intel.js');
const { query, closeDb } = await import('../lib/db.js');
const { resetRateLimits } = await import('../lib/http.js');
const load = async f => (await import(`../api/${f}.js`)).default.fetch;
const [intel, cases, reports, adminReports, identify] = await Promise.all(['admin/intel', 'admin/cases', 'reports', 'admin/reports', 'identify'].map(load));

const send = async (fn, path, { method = 'GET', body, token = TOKEN, ip = '198.51.100.9' } = {}) => {
  const res = await fn(new Request('https://fraud.example.test' + path, { method, headers: { 'x-forwarded-for': ip, ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }));
  const raw = await res.text();
  let data = null; try { data = JSON.parse(raw); } catch { /* a file */ }
  return { status: res.status, data, raw, headers: res.headers };
};
const act = (action, rest = {}) => send(intel, '/api/admin/intel', { method: 'POST', body: { action, ...rest } });
const newCase = async (narrative, more = {}) => (await send(cases, '/api/admin/cases', { method: 'POST', body: { narrative, ...more } })).data.case;
beforeEach(() => resetRateLimits());
after(async () => { await closeDb(); });

test('the words around an identifier decide whose it is', () => {
  const role = (text, value) => guessRole(text, extractEntities(text).find(e => e.value === value));
  const both = [
    ['She shared the OTP and Rs 48,500 was debited from her account 123456789012. It went to the UPI ID fast.help@okaxis.', '123456789012', 'fast.help@okaxis'],
    ['I sent 50000 from my account 998877665544 to account 112233445566 IFSC HDFC0001234.', '998877665544', '112233445566'],
    ['My number 9876543210 got a call from 9123456780.', '+919876543210', '+919123456780'],
    ['Mere account 445566778899 se 20000 kat gaye aur 9000011122 par bheje gaye.', '445566778899', '+919000011122'],
    ['My SBI savings account no: 121212121212 was emptied and the money went to account 131313131313.', '121212121212', '131313131313'],
    ["Victim's number is 9000000009. Suspect number 9000000008.", '+919000000009', '+919000000008'],
    ['Paisa mere UPI asha@oksbi se cheat@ybl par gaya', 'asha@oksbi', 'cheat@ybl']
  ];
  for (const [text, own, other] of both) { assert.equal(role(text, own), 'complainant', text); assert.equal(role(text, other), 'other', text); }
  assert.equal(role('My mother got a phone call from +91 98765 43210 and she paid.', '+919876543210'), 'other');
  assert.equal(role('They sent a link and told my husband to call +91 98444 44444.', '+919844444444'), 'other');
  assert.equal(role('He used my name to open account 141414141414.', '141414141414'), 'other');
  assert.equal(role('The money moved from the mule account 171717171717 to another.', '171717171717'), 'other');
  const text = 'Someone called from 9876501234 many times.';
  assert.equal(guessRole(text, extractEntities(text)[0], { contact: '+91 98765 01234' }), 'complainant', 'the contact number on the case is the complainant\'s');
});

test('one identifier, a list or a whole message can be read', () => {
  const list = readIdentifiers('9876543210\n123456789012, evil-kyc.zip\nfast@okaxis; +44 7700 900123\nhello');
  assert.deepEqual(list.found.map(e => `${e.kind}:${e.value}`).sort(), ['account:123456789012', 'link:evil-kyc.zip', 'phone:+447700900123', 'phone:+919876543210', 'upi:fast@okaxis']);
  assert.deepEqual(list.unread, ['hello']);
});

test('clues are worked out without asking anyone', () => {
  assert.match(cluesFor('upi', 'x@okaxis').act, /Axis Bank/);
  assert.match(cluesFor('upi', 'refund.support@ybl').worry.label, /official-sounding/);
  assert.equal(countryOf('+447700900123').name, 'the United Kingdom');
  assert.match(cluesFor('phone', '+855123456789').facts[0], /Cambodia/);
  assert.equal(cluesFor('phone', '+919876543210').worry, null);
  assert.ok(cluesFor('link', 'sbi-kyc-update.xyz').worry.weight >= 4);
  assert.match(cluesFor('crypto', 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE').facts[0], /TRON/);
  for (const v of ['bit.ly', 'wa.me', 'cybercrime.gov.in', 'docs.google.com']) assert.ok(isNeutral('link', v), v);
  assert.ok(!isNeutral('link', 'sbi-kyc-update.xyz') && !isNeutral('upi', 'x@ybl'));
  for (const kind of ['phone', 'upi', 'account', 'link', 'crypto', 'email', 'handle', 'txn']) assert.ok(cluesFor(kind, kind === 'upi' ? 'a@b' : 'x').act, kind);
});

let one, two, three;
test('two complaints about the same payment ID are joined; the complainants\' own accounts are not', async () => {
  one = await newCase('A man said he was from customs and Rs 90,000 was debited from my account 555566667777. The money went to clear.customs@okaxis. He rang from +44 7700 900111.', { amount_lost: 90000, complainant: { name: 'Asha K', contact: '9812345678', place: 'Pune' } });
  two = await newCase('My father was told his parcel had drugs. He paid 2 lakh to clear.customs@okaxis from his account. The link was http://customs-clear.top/pay and bit.ly/abc123.', { amount_lost: 200000 });
  // The same own account as in the first case: a family member complaining twice must not make a "suspect" of it.
  three = await newCase('Rs 5,000 was debited from my account 555566667777 after a call about a KYC update, see bit.ly/abc123 for the message I got.');
  const marks = Object.fromEntries(one.marks.map(m => [m.value, m.role]));
  assert.equal(marks['555566667777'], 'complainant');
  assert.equal(marks['clear.customs@okaxis'], 'other');
  const seen = (await send(cases, `/api/admin/cases?id=${two.id}`)).data.case;
  assert.deepEqual(seen.links.map(l => l.ref), [one.ref]);
  assert.equal(seen.network.size, 2);
  const alone = (await send(cases, `/api/admin/cases?id=${three.id}`)).data.case;
  assert.deepEqual(alone.links, [], 'neither the complainant\'s account nor a link shortener joins two cases');
  assert.equal(alone.network, null);
});

test('a caseworker can correct whose an identifier is, and that choice survives a new write-up', async () => {
  assert.equal((await act('role', { case_id: three.id, kind: 'account', value: '555566667777', role: 'other' })).status, 200);
  assert.equal((await act('role', { case_id: three.id, kind: 'account', value: '1', role: 'other' })).status, 404);
  assert.equal((await act('role', { case_id: three.id, kind: 'account', value: '555566667777', role: 'guilty' })).status, 400);
  await send(cases, '/api/admin/cases', { method: 'PATCH', body: { id: three.id, narrative: 'Rs 5,000 was debited from my account 555566667777 after a call about a KYC update. Corrected version.' } });
  const c = (await send(cases, `/api/admin/cases?id=${three.id}`)).data.case;
  assert.deepEqual(c.marks.filter(m => m.kind === 'account').map(m => [m.role, m.by]), [['other', 'person']]);
  await act('role', { case_id: three.id, kind: 'account', value: '555566667777', role: 'complainant' });
});

test('public reports join in, but one sender cannot build a score by sending again and again', async () => {
  const report = ip => send(reports, '/api/reports', { method: 'POST', token: null, ip, body: { description: 'A caller said I must pay customs duty for a parcel at once.', channel: 'call', consent: true, indicators: { payment_ids: ['clear.customs@okaxis'], links: ['https://wa.me/447700900111'] } } });
  for (let i = 0; i < 3; i++) { resetRateLimits(); assert.equal((await report('203.0.113.7')).status, 201); }
  const before = (await act('lookup', { text: 'clear.customs@okaxis' })).data.results[0];
  assert.equal(before.reports, 3);
  assert.match(before.reasons.map(r => r.text).join(' '), /one public report/);
  resetRateLimits(); await report('203.0.113.8');
  const later = (await act('lookup', { text: 'clear.customs@okaxis' })).data.results[0];
  assert.match(later.reasons.map(r => r.text).join(' '), /2 different senders/);
  assert.ok(later.score > before.score);
  const net = (await send(intel, '/api/admin/intel')).data.networks[0];
  assert.equal(net.cases, 2); assert.equal(net.reports, 4); assert.equal(net.loss, 290000);
  // A rejected report drops out.
  const id = (await query(`select id from scam_reports order by created_at desc limit 1`))[0].id;
  await send(adminReports, '/api/admin/reports', { method: 'PATCH', body: { id, status: 'rejected' } });
  assert.equal((await act('lookup', { text: 'clear.customs@okaxis' })).data.results[0].reports, 3);
});

test('a look-up answers with reasons, clues and where to check, and says plainly when it knows nothing', async () => {
  const r = (await act('lookup', { text: 'He asked me to pay clear.customs@okaxis or call 9000000001, details at sbi-verify.top' })).data;
  assert.equal(r.results[0].value, 'clear.customs@okaxis');
  assert.equal(r.results[0].band, 'strong');
  assert.ok(r.results[0].seen_in.length >= 2 && r.results[0].beside.some(b => b.value === '+447700900111'));
  const phone = r.results.find(x => x.kind === 'phone');
  assert.equal(phone.band, 'none'); assert.equal(phone.score, 0);
  assert.match(r.note, /not proof/);
  assert.equal((await act('lookup', { text: '' })).status, 400);
  // The complainant's own account is not reported as seen.
  assert.equal((await act('lookup', { text: 'account 555566667777' })).data.results[0].band, 'none');
});

test('the watchlist: reasons are required, a cleared identifier stops joining cases', async () => {
  assert.equal((await act('save', { kind: 'upi', value: 'clear.customs@okaxis', status: 'confirmed', note: 'yes' })).status, 400);
  assert.equal((await act('save', { kind: 'upi', value: 'not a upi', status: 'watch' })).status, 400);
  assert.equal((await act('save', { kind: 'person', value: 'Someone', status: 'watch' })).status, 400, 'names of people are not kept');
  assert.equal((await act('save', { kind: 'upi', value: 'Clear.Customs@okaxis', status: 'confirmed', note: 'Named by two complainants with bank statements.', source_grade: 'b', info_grade: '2', tags: 'customs, parcel' })).status, 200);
  const card = (await act('lookup', { text: 'clear.customs@okaxis' })).data.results[0];
  assert.deepEqual([card.record.status, card.record.source_grade, card.record.info_grade, card.record.tags], ['confirmed', 'B', 2, ['customs', 'parcel']]);
  assert.equal((await act('list', { status: 'confirmed' })).data.total, 1);
  assert.equal((await act('list', { q: 'parcel' })).data.total, 1);
  await act('save', { kind: 'upi', value: 'clear.customs@okaxis', status: 'cleared', note: 'Turned out to be the genuine duty desk.' });
  assert.equal((await send(intel, '/api/admin/intel')).data.networks.length, 0);
  assert.equal((await act('lookup', { text: 'clear.customs@okaxis' })).data.results[0].band, 'cleared');
  await act('save', { kind: 'upi', value: 'clear.customs@okaxis', status: 'confirmed', note: 'Cleared by mistake. Two bank statements show it.' });
});

test('a network has a brief that names no complainant', async () => {
  const id = (await send(intel, '/api/admin/intel')).data.networks[0].id;
  const n = (await send(intel, `/api/admin/intel?view=network&id=${id}`)).data.network;
  assert.ok(n.brief.includes('clear.customs@okaxis') && n.brief.includes(one.ref) && n.brief.includes('Axis Bank'));
  for (const secret of ['Asha', '9812345678', '555566667777', 'He rang']) assert.ok(!JSON.stringify(n).includes(secret), secret);
  assert.equal((await send(intel, '/api/admin/intel?view=network&id=zzz')).status, 404);
});

test('alerts: a watched identifier that turns up again, a growing network, a repeat and a rise', async () => {
  await act('save', { kind: 'phone', value: '+447700900222', status: 'watch' });
  await newCase('A new caller from +44 7700 900222 asked for a fee to release a loan.');
  let o = (await send(intel, '/api/admin/intel')).data;
  const watch = o.alerts.find(a => a.type === 'watch' && a.mark.value === '+447700900222');
  assert.ok(watch);
  assert.ok(o.alerts.some(a => a.type === 'network'));
  await act('dismiss', { key: watch.key });
  o = (await send(intel, '/api/admin/intel')).data;
  assert.ok(!o.alerts.some(a => a.key === watch.key));
  // Rise and repeat, on made-up items, so that the dates are under control.
  const now = Date.parse('2026-12-26T00:00:00Z'), items = new Map(), at = d => new Date(now - d * 86400000).toISOString();
  for (const [i, d] of [1, 2, 3, 20].entries()) items.set(`i${i}`, { id: `i${i}`, type: 'case', ref: `C${i}`, at: at(d), pattern: 'loan-app', marks: [] });
  const m = { key: 'upi|a@b', kind: 'upi', value: 'a@b', cases: [items.get('i0'), items.get('i3')], reports: [], record: null };
  const found = intelLib.findAlerts({ items, marks: new Map([[m.key, m]]) }, [], new Set(), now);
  assert.deepEqual(found.map(a => a.type), ['repeat', 'rise']);
});

test('old sightings count for less', () => {
  const now = Date.parse('2026-12-26T00:00:00Z');
  const m = d => ({ key: 'phone|+911', kind: 'phone', value: '+919876543210', reports: [], record: null, cases: [{ id: 'a', at: new Date(now - d * 86400000).toISOString() }, { id: 'b', at: new Date(now - (d + 1) * 86400000).toISOString() }] });
  const s = d => intelLib.scoreOf(m(d), { now });
  assert.ok(s(5).score > s(200).score && s(200).score > s(400).score);
  assert.match(s(400).reasons.at(-1).text, /change hands/);
});

test('a list can be previewed, brought in and brought in again', async () => {
  const text = 'phone,note,tags\r\n"+44 7700 900333","Loan caller, two names",loan|caller\r\n9000000002,,\r\nhttps://wa.me/x,,\r\nnonsense,,\r\n"+44 7700 900333",again,';
  const dry = (await act('import', { source: 'Test cell', source_grade: 'B', text })).data;
  assert.deepEqual([dry.rows, dry.read, dry.new, dry.neutral, dry.committed], [5, 2, 2, 1, false]);
  assert.ok(dry.unread.includes('nonsense'));
  assert.equal((await act('lookup', { text: '+447700900333' })).data.results[0].band, 'none', 'a preview saves nothing');
  assert.equal((await act('import', { source: 'Test cell', source_grade: 'B', text, commit: true })).data.committed, true);
  await act('import', { source: 'Test cell', source_grade: 'B', text, commit: true });
  await act('import', { source: 'Second list', source_grade: 'C', text: '+447700900333', commit: true });
  const card = (await act('lookup', { text: '+447700900333' })).data.results[0];
  assert.deepEqual(card.record.sources.map(s => s.name).sort(), ['Second list', 'Test cell'], 'the same list counts once');
  assert.equal(card.record.note, 'again');
  assert.equal((await act('import', { source: '', text })).status, 400);
  assert.equal((await act('import', { source: 'Too long', text: 'x\n'.repeat(3000) })).status, 400);
  // A list never overrides what a reviewer decided.
  await act('import', { source: 'Test cell', source_grade: 'B', text: 'clear.customs@okaxis', commit: true });
  assert.equal((await act('lookup', { text: 'clear.customs@okaxis' })).data.results[0].record.status, 'confirmed');
});

test('a complainant\'s own account cannot become a suspect by look-up, by hand, by a list or by going out', async () => {
  const c = await newCase('I sent 40,000 from my account 556677889900 to the UPI ID own.guard@okaxis after a fake refund call.');
  const seen = (await act('lookup', { text: 'account 556677889900' })).data.results[0];
  assert.deepEqual([seen.own_in.map(x => x.ref), seen.cases, seen.score], [[c.ref], 0, 0]);
  const by = await act('save', { kind: 'account', value: '556677889900', status: 'watch' });
  assert.ok(by.status === 400 && by.data.error.includes(c.ref), by.data.error);
  const list = await act('import', { source: 'Test cell list', text: 'value,kind\n556677889900,account\nown.guard2@okaxis,upi', commit: true });
  assert.deepEqual([list.data.own, list.data.read, list.data.unread_count], [1, 1, 0]);
  // Listed first, named as a victim's own later: it stops going out.
  await act('save', { kind: 'account', value: '667788990011', status: 'confirmed', note: 'Named by a bank in writing' });
  assert.ok((await send(intel, '/api/admin/intel?view=export&format=csv&which=all')).raw.includes('667788990011'));
  const later = await newCase('Rs 9,000 was debited from my account 667788990011 by a fake electricity caller.');
  const out = (await send(intel, '/api/admin/intel?view=export&format=csv&which=all')).raw;
  assert.ok(!out.includes('667788990011') && !out.includes('556677889900') && out.includes('own.guard2@okaxis'));
  // The case page is where it is put right, and then the reviewer may list it.
  assert.equal((await act('role', { case_id: c.id, kind: 'account', value: '556677889900', role: 'other' })).status, 200);
  assert.equal((await act('save', { kind: 'account', value: '556677889900', status: 'watch' })).status, 200);
  for (const [kind, value] of [['account', '556677889900'], ['account', '667788990011'], ['upi', 'own.guard2@okaxis']]) await act('remove', { kind, value });
  for (const id of [c.id, later.id]) await send(cases, `/api/admin/cases?id=${id}`, { method: 'DELETE' });
});

test('what goes out: only the list, as CSV or STIX 2.1, safe to open in a spreadsheet', async () => {
  await act('save', { kind: 'email', value: 'claims@refund-desk.top', status: 'confirmed', note: '=HYPERLINK("http://x","y") seen in a report' });
  await act('save', { kind: 'link', value: "customs-clear.top", status: 'confirmed', note: 'Payment page used in the customs case.' });
  const csv = await send(intel, '/api/admin/intel?view=export&format=csv&which=confirmed');
  assert.equal(csv.status, 200); assert.match(csv.headers.get('content-disposition'), /\.csv"/);
  const rows = intelLib.parseCsv(csv.raw), head = rows[0];
  assert.deepEqual(rows.slice(1).map(r => r[0]).sort(), ['claims@refund-desk.top', 'clear.customs@okaxis', 'customs-clear.top']);
  assert.ok(rows.slice(1).every(r => !/^[=+@-]/.test(r[head.indexOf('note')])), 'a note cannot start a spreadsheet formula');
  assert.ok(!csv.raw.includes('555566667777') && !csv.raw.includes('9812345678'));
  const stix = (await send(intel, '/api/admin/intel?view=export&format=stix&which=all')).data;
  assert.equal(stix.type, 'bundle');
  const ind = stix.objects.filter(o => o.type === 'indicator');
  assert.ok(ind.length >= 5);
  for (const i of ind) {
    assert.match(i.id, /^indicator--[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.ok(i.pattern.startsWith('[') && i.pattern_type === 'stix' && i.valid_from < i.valid_until && i.confidence >= 0 && i.confidence <= 100);
  }
  assert.ok(ind.some(i => i.pattern === "[domain-name:value = 'customs-clear.top']"));
  const again = (await send(intel, '/api/admin/intel?view=export&format=stix&which=all')).data;
  assert.deepEqual(again.objects.map(o => o.id).sort(), stix.objects.map(o => o.id).sort(), 'the same identifier keeps the same ID');
  const actions = (await send(intel, '/api/admin/intel?view=log')).data.log.map(l => l.action);
  for (const a of ['export', 'import', 'save', 'role']) assert.ok(actions.includes(a), a);
});

test('the desk is closed to the public, and the public checker says nothing unless it is switched on', async () => {
  assert.equal((await send(intel, '/api/admin/intel', { token: null })).status, 401);
  assert.equal((await send(intel, '/api/admin/intel', { method: 'POST', token: 'wrong-token-wrong-token-wrong', body: { action: 'lookup', text: 'x@ybl' } })).status, 401);
  assert.equal((await act('drop')).status, 400);
  assert.equal((await send(intel, '/api/admin/intel', { method: 'DELETE' })).status, 405);
  const check = () => send(identify, '/api/identify', { method: 'POST', token: null, body: { text: 'Please pay the duty to clear.customs@okaxis today' } });
  assert.equal((await check()).data.known, undefined);
  process.env.INTEL_PUBLIC_MATCH = '1';
  const on = (await check()).data;
  delete process.env.INTEL_PUBLIC_MATCH;
  assert.deepEqual(on.known, [{ kind: 'payment ID', shown: 'clear.customs@okaxis' }]);
  assert.ok(!JSON.stringify(on.known).includes(one.ref));
});

test('removing a case or a report takes its identifiers with it', async () => {
  for (const c of [one, two]) await send(cases, `/api/admin/cases?id=${c.id}`, { method: 'DELETE' });
  for (const r of await query('select id from scam_reports')) await send(adminReports, `/api/admin/reports?id=${r.id}`, { method: 'DELETE' });
  assert.equal((await query('select count(*)::int as n from report_entities'))[0].n, 0);
  const card = (await act('lookup', { text: 'clear.customs@okaxis' })).data.results[0];
  assert.deepEqual([card.cases, card.reports], [0, 0]);
  assert.equal((await act('remove', { kind: 'upi', value: 'clear.customs@okaxis' })).status, 200);
  assert.equal((await act('remove', { kind: 'upi', value: 'clear.customs@okaxis' })).status, 404);
  assert.equal((await act('lookup', { text: 'clear.customs@okaxis' })).data.results[0].band, 'none');
});
