// The phone scan: reading the answers of a phone, what they mean, the cable, the saved record and the API. The phone is a stand-in.
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
process.env.LOCAL_DB = 'memory';
for (const k of ['DATABASE_URL', 'DATABASE_URL_POOLED', 'POSTGRES_URL', 'AI_GATEWAY_MODEL', 'AI_GATEWAY_API_KEY', 'AI_PROVIDER', 'VERCEL', 'OLLAMA_MODEL', 'CASE_AI_CLOUD']) delete process.env[k];
const TOKEN = 'test-token-' + 'p1h2o3n4e5s6c7a8n9'; process.env.ADMIN_TOKEN = TOKEN;

const { READS, readPhone, readPackages, judgePhone, cleanPhone } = await import('../public/phone-scan.js');
const { FINDINGS, PHONE_LEVELS, CHECKS, CHECK_ANSWERS } = await import('../public/phone-text.js');
const { cleanFacts } = await import('../public/apk.js');
const { listPhones, adbStatus, scanPhone, recordScan } = await import('../lib/adb.js');
const { saveScan, getScan, listScans, cleanConsent, fingerprint, canonical, deleteScan } = await import('../lib/scans.js');
const { createCase, cleanCase, getCase, deleteCase } = await import('../lib/cases.js');
const { closeDb, query } = await import('../lib/db.js');
const { resetRateLimits } = await import('../lib/http.js');
const { parse, siteAddress } = await import('../scripts/phone-scan.mjs');
const { answers, fakePhone, TODAY, SERIAL } = await import('./helpers/fake-phone.mjs');
const lab = (await import('../api/admin/lab.js')).default.fetch;
const CONSENT = { basis: 'owner', by: 'Helper One', owner: 'Test Owner', agreed: true, present: true, purpose: 'Money was taken after an app was installed' };
const look = (change, o = {}) => judgePhone(readPhone(answers(change), { now: TODAY, incident: '2026-12-15', ...o }), { now: TODAY });
const found = r => r.findings.map(f => f.id);
const call = async (method, query_, body, token = TOKEN) => { const res = await lab(new Request(`https://x.test/api/admin/lab${query_}`, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })); return { status: res.status, data: res.headers.get('content-type').includes('ndjson') ? (await res.text()).trim().split('\n').map(l => JSON.parse(l)) : await res.json() }; };
const folder = () => mkdtemp(path.join(os.tmpdir(), 'scan-'));
beforeEach(() => resetRateLimits());
after(closeDb);

test('only reading commands exist, and none of them touches private content', () => {
  for (const r of READS) {
    assert.doesNotMatch(r.cmd, /\b(?:rm|mv|cp|install|uninstall|clear|disable|put|delete|insert|write|reboot|input|am|svc|setprop|chmod|dd|sh)\b(?! package)/, r.cmd);
    assert.doesNotMatch(r.cmd, /[;&|>`$]/, r.cmd); assert.doesNotMatch(r.cmd, /content query|content:\/\/|sms\/|call_log|contacts|dumpsys (?:account|notification|activity|clipboard|telecom)|logcat/, r.cmd);
  }
  assert.ok(READS.find(r => r.id === 'forward').keep, 'only one line of that answer is kept');
});

test('the list of apps is read from old and new Android alike', () => {
  const m = readPackages(answers().packages);
  assert.equal(m.size, 7); const a = m.get('com.rto.challan.update');
  assert.equal(a.first, '2026-12-14 19:42:10', 'the install time per user'); assert.equal(a.system, false); assert.equal(a.installer, 'com.google.android.packageinstaller'); assert.ok(a.granted.includes('android.permission.READ_SMS')); assert.equal(a.target, 33);
  assert.equal(m.get('com.android.settings').system, true); assert.equal(m.get('com.whatsapp').installer, 'com.android.vending'); assert.equal(m.get('com.android.settings').installer, '');
  assert.equal(readPackages('').size, 0); assert.equal(readPackages('garbage\n  Package [not a name] (1):\n').size, 0);
});

test('a phone with a false challan app: the right things are found, honest apps are left alone', () => {
  const r = look(), app = r.apps.find(a => a.package === 'com.rto.challan.update');
  assert.equal(r.level, 3); for (const id of ['bad_app', 'forwarding', 'remote_app', 'protect_off', 'old_patch', 'apk_files', 'can_install']) assert.ok(found(r).includes(id), id);
  assert.equal(app.level, 3); assert.equal(app.near, true); assert.ok(app.reasons.some(x => x.id === 'recent'));
  assert.ok(!r.apps.some(a => ['com.whatsapp', 'com.truecaller', 'com.google.android.gms'].includes(a.package) && a.level > 1)); assert.ok(!found(r).includes('admin_on') && !found(r).includes('notif_on') && !found(r).includes('keyboard_app'), 'the phone\'s own parts are not findings');
  assert.equal(r.timeline[0].package, 'com.rto.challan.update');
  const levels = r.findings.map(f => f.level); assert.deepEqual(levels, [...levels].sort((a, b) => b - a));
});

test('each special setting is noticed, and only when an outside app holds it', () => {
  const evil = 'com.rto.challan.update';
  assert.ok(found(look({ access: `${evil}/.Service\n` })).includes('access_on')); assert.ok(found(look({ notif: `${evil}/.N:com.google.android.gms/.L\n` })).includes('notif_on')); assert.ok(found(look({ admins: `  Enabled Device Admins (User 0):\n    ${evil}/${evil}.Admin:\n      uid=1\n` })).includes('admin_on'));
  assert.ok(found(look({ sms_role: `${evil}\n` })).includes('sms_app')); assert.ok(found(look({ keyboard: `${evil}/.Ime\n` })).includes('keyboard_app')); assert.ok(found(look({ proxy: '10.0.0.5:8080\n' })).includes('proxy_on')); assert.ok(found(look({ vpn: `${evil}\n` })).includes('vpn_on'));
  assert.ok(found(look({ screen: `MEDIA PROJECTION MANAGER (dumpsys media_projection)\nMedia Projection: \n(${evil}, uid=10234): TYPE_SCREEN_CAPTURE\n` })).includes('screen_shared')); assert.ok(!found(look()).includes('screen_shared'));
  assert.ok(found(look({ root: '/system/xbin/su\n' })).includes('rooted')); assert.ok(found(look({ users: 'Users:\n UserInfo{0:Owner:c13} running\n UserInfo{95:Dual App:30} running\n' })).includes('other_users'));
  assert.ok(found(look({ clock: `${Math.round(TODAY / 1000) - 3600}\n` })).includes('clock_off')); assert.ok(!found(look()).includes('clock_off'));
  assert.ok(found(look({ props: answers().props.replace('[green]', '[orange]') })).includes('unlocked'));
  assert.ok(!found(look({ access: 'com.truecaller/.S\n' })).includes('access_on'), 'an app from the Play Store is not an alarm by itself');
});

test('a phone that does not answer is reported as not answering, never as clean', () => {
  const p = readPhone({ props: answers().props, packages: answers().packages }, { now: TODAY });
  assert.ok(p.unanswered.length > 10); assert.equal(p.protect, null); assert.equal(p.forwarding, null);
  const q = readPhone(answers({ installers: 'cmd: Can\'t find service: appops\n', sms_role: 'Unknown command\n' }), { now: TODAY }); assert.ok(q.unanswered.includes('installers')); assert.equal(q.sms, 'com.google.android.apps.messaging', 'the older way of asking fills in');
});

test('the cable: phones are listed without their full number, and each state has a clear message', async () => {
  const [p] = await listPhones(fakePhone().run); assert.equal(p.state, 'ready'); assert.equal(p.model, 'SM A145F'); assert.equal(p.ends, SERIAL.slice(-4)); assert.ok(!p.id.includes(SERIAL));
  assert.deepEqual(await adbStatus(fakePhone().run), { found: true, version: '36.0.0-13206524' }); assert.equal((await adbStatus(fakePhone({ missing: true }).run)).reason, 'missing');
  await assert.rejects(recordScan({ consent: CONSENT, run: fakePhone({ state: 'unauthorized' }).run }), /tap "Allow"/);
  await assert.rejects(recordScan({ id: 'nothere', consent: CONSENT, run: fakePhone().run }), /not connected/);
});

test('a scan asks only what is on the list, keeps every answer with its hash, and copies apps so that they cannot be opened by accident', async () => {
  const phone = fakePhone(), dir = await folder(), steps = [], { record } = await recordScan({ consent: CONSENT, incident: '2026-12-15', run: phone.run, folder: dir, now: () => TODAY, onStep: s => steps.push(s) });
  const known = new Set(READS.map(r => r.cmd));
  for (const a of phone.asked) if (a[2] === 'shell') assert.ok(known.has(a[3]) || /^pm path [\w.]+$/.test(a[3]) || /^stat -c %s '[^']+'$/.test(a[3]), a[3]); else assert.ok(['version', 'devices'].includes(a[0]) || a[2] === 'pull', a.join(' '));
  assert.equal(record.commands.length, READS.length); assert.ok(record.commands.every(c => c.ok && /^[0-9a-f]{64}$/.test(c.sha256)));
  const copied = await readdir(path.join(dir, 'apps')); assert.ok(copied.length >= 1 && copied.every(f => f.endsWith('.apk.evidence')));
  assert.ok(record.phone.apps.find(a => a.package === 'com.rto.challan.update').apk.label === 'RTO E-Challan'); assert.ok(!record.copied.some(c => c.package === 'com.whatsapp'), 'apps from the Play Store are not copied');
  const kept = await readFile(path.join(dir, 'answers', 'forward.txt'), 'utf8'); assert.equal(kept, 'mCallForwarding=true', 'the last caller\'s number is not kept'); assert.ok(!JSON.stringify(record).includes('9876500000')); assert.ok(!JSON.stringify(record).includes(SERIAL), 'the full serial number is not in the record');
  assert.ok(steps.length >= READS.length && steps.every(s => s.at < s.of)); assert.equal(record.files[0].facts.package, 'com.rto.challan.update');
});

test('a scan can be stopped', async () => {
  const stop = new AbortController(); stop.abort();
  await assert.rejects(scanPhone({ serial: SERIAL, dir: await folder(), run: fakePhone().run, signal: stop.signal }), /stopped/);
});

test('no scan without the owner\'s yes or an order', () => {
  for (const bad of [null, {}, { by: 'A B' }, { ...CONSENT, agreed: false }, { ...CONSENT, owner: '' }, { ...CONSENT, by: '' }, { basis: 'order', by: 'SI Test', order: '' }]) assert.throws(() => cleanConsent(bad));
  assert.equal(cleanConsent({ basis: 'order', by: 'SI Test', order: 'Seizure memo 12 of 14 Dec 2026' }).basis, 'order');
});

const sample = async (o = {}) => (await recordScan({ consent: CONSENT, incident: '2026-12-15', run: fakePhone(o).run, folder: await folder(), now: () => TODAY })).record;
test('a saved scan is judged here again: findings that come with it are ignored', async () => {
  const record = await sample(), scan = await saveScan({ ...record, result: { level: 0, findings: [] }, level: 0, phone: { ...record.phone, result: 'clean' } });
  assert.equal(scan.level, 3); assert.equal(scan.intact, true); assert.match(scan.ref, /^PS-20261220-[0-9A-F]{4}$/); assert.equal(scan.device, 'Samsung SM-A145F');
  assert.ok(scan.result.findings.some(f => f.id === 'bad_file')); assert.equal(scan.record.phone.apps.find(a => a.package === 'com.android.settings').requested, undefined, 'long lists of the phone\'s own apps are not kept');
  assert.match(scan.drafts.report, /RTO E-Challan/); assert.match(scan.drafts.report, /not run/); assert.match(scan.drafts.certificate, /section 63\(4\)/); assert.ok(scan.drafts.certificate.includes(scan.sha256)); assert.doesNotMatch(scan.drafts.report + scan.drafts.certificate, /[\u2013\u2014]|undefined|\[object/);
  const again = await saveScan(record); assert.equal(again.id, scan.id); assert.equal(again.already, true);
  await query(`update phone_scans set record = jsonb_set(record, '{phone,sms}', '"com.changed.later"') where id = $1`, [scan.id]); assert.equal((await getScan(scan.id)).intact, false, 'a later change shows');
  await deleteScan(scan.id);
});

test('the fingerprint does not depend on the order of the fields', () => {
  assert.equal(canonical({ b: 1, a: [{ d: null, c: 'x' }] }), canonical({ a: [{ c: 'x', d: null }], b: 1 })); assert.equal(fingerprint({ a: 1, b: undefined }), fingerprint({ a: 1 })); assert.notEqual(fingerprint({ a: 1 }), fingerprint({ a: '1' }));
});

test('a hostile scan file cannot break in', async () => {
  const record = await sample();
  await assert.rejects(saveScan({ format: 'x' }), /not a phone scan file/); await assert.rejects(saveScan({ ...record, phone: { apps: [] } }), /no list of apps/); await assert.rejects(saveScan({ ...record, consent: null }), /name of the person/);
  const p = cleanPhone({ ...record.phone, sms: 'x"; drop table', proxy: '<b>'.repeat(200), apps: [{ package: 'com.a.b', requested: ['<script>'], first: 'yesterday' }, { package: 'com.a.b' }, { package: '../../etc' }, null], users: [{}], files: [1, '/x<y>.apk'] }, cleanFacts);
  assert.equal(p.sms, ''); assert.ok(p.proxy.length <= 120 && !p.proxy.includes('<')); assert.equal(p.apps.length, 1); assert.ok(p.apps[0].requested.every(x => /^[\w.]+$/.test(x))); assert.equal(p.apps[0].first, ''); assert.doesNotThrow(() => judgePhone(p));
  const c = await saveScan({ ...record, started: 'nonsense', commands: [{ id: 'props', cmd: 'rm -rf /', ok: true }, { id: 'evil' }] }); assert.equal(c.record.commands.length, 1); assert.equal(c.record.commands[0].cmd, 'getprop'); await deleteScan(c.id);
});

test('two phones with the same bad app point at each other, and a scan belongs to its case', async () => {
  const made = await createCase(await cleanCase({ narrative: 'I installed a challan app from WhatsApp and Rs 40,000 left my account.', title: 'Challan app' }));
  const one = await saveScan(await sample(), { case_id: made.id }), two = await saveScan(await sample({ change: { props: answers().props.replace('SM-A145F', 'SM-M336B') } }));
  assert.equal(two.also.find(a => a.scan === one.id).same_file, true); assert.equal((await getCase(made.id)).scans[0].ref, one.ref); assert.equal(one.case.ref, made.ref);
  await assert.rejects(saveScan(await sample(), { case_id: '00000000-0000-4000-8000-000000000000' }), /No case/);
  await deleteCase(made.id); assert.equal((await getScan(one.id)).case_id, null, 'the scan outlives the case');
  assert.equal((await listScans()).total, 2); await deleteScan(one.id); await deleteScan(two.id);
});

test('the desk\'s API: token, saving, notes, and nothing that reads a phone on the hosting', async () => {
  assert.equal((await call('GET', '?view=scans', null, null)).status, 401); assert.equal((await call('POST', '', { action: 'save' }, 'wrong')).status, 401);
  const saved = await call('POST', '', { action: 'save', scan: await sample() }); assert.equal(saved.status, 201); const id = saved.data.scan.id;
  assert.equal((await call('GET', '?view=scans')).data.scans[0].id, id); assert.equal((await call('GET', `?view=scan&id=${id}`)).data.scan.level, 3);
  assert.equal((await call('POST', '', { action: 'update', id, note: 'Owner says a caller sent it.' })).data.scan.note, 'Owner says a caller sent it.');
  assert.equal((await call('POST', '', { action: 'check', id })).status, 409, 'no AI is set up'); assert.equal((await call('GET', '?view=scan&id=1')).status, 400); assert.equal((await call('POST', '', { action: 'nope' })).status, 400); assert.equal((await call('PUT', '')).status, 405);
  assert.equal((await call('POST', '', { action: 'scan', phone: 'x' })).status, 400, 'consent comes first');
  process.env.VERCEL = '1';
  try { assert.equal((await call('GET', '?view=phone')).data.here, false); for (const action of ['scan', 'test', 'pull']) assert.equal((await call('POST', '', { action, consent: CONSENT, model: 'x' })).status, 400, action); } finally { delete process.env.VERCEL; }
  assert.equal((await call('DELETE', `?id=${id}`)).data.deleted, true); assert.equal((await call('GET', `?view=scan&id=${id}`)).status, 404);
});

test('adb itself: an answer is taken as complete even when a helper it started keeps the pipe open', { skip: process.platform === 'win32' }, async () => {
  const { adb } = await import('../lib/adb.js'), { writeFile } = await import('node:fs/promises'), file = path.join(await folder(), 'adb');
  await writeFile(file, '#!/bin/sh\n(sleep 20) &\necho "List of devices attached"\n', { mode: 0o755 });
  const began = Date.now(), r = await adb(['devices'], { env: { ADB_PATH: file } }); assert.match(r.out.toString(), /List of devices/); assert.ok(Date.now() - began < 5000);
  await assert.rejects(adb(['x'], { env: { ADB_PATH: path.join(os.tmpdir(), 'nothing-here') } }), e => e.code === 'NO_ADB');
});

test('without adb the desk says so instead of failing', async () => {
  process.env.ADB_PATH = path.join(os.tmpdir(), 'no-adb-here');
  try { const r = await call('GET', '?view=phone'); assert.equal(r.data.here, true); assert.equal(r.data.adb.found, false); const s = await call('POST', '', { action: 'scan', consent: CONSENT }); assert.equal(s.data.at(-1).code, 'NO_ADB'); } finally { delete process.env.ADB_PATH; }
});

test('the check by hand and the findings have words in three languages', () => {
  const three = (v, name) => { assert.equal(v.length, 3, name); for (const t of v) assert.ok(t && !/[\u2013\u2014]/.test(t), name); assert.match(v[1], /[\u0900-\u097f]/, name); assert.doesNotMatch(v[2], /[\u0900-\u097f]/, name); };
  for (const [id, f] of Object.entries(FINDINGS)) { assert.ok([1, 2, 3].includes(f.level)); three(f.title, id); three(f.why, id); three(f.act, id); }
  for (const list of Object.values(CHECKS)) { assert.equal(new Set(list.map(c => c.key)).size, list.length); for (const c of list) { assert.ok([1, 2, 3].includes(c.weight)); three(c.ask, c.key); three(c.where, c.key); three(c.act, c.key); } }
  for (const [k, v] of Object.entries({ ...PHONE_LEVELS, ...CHECK_ANSWERS })) three(v, k);
});

test('the command line: a scan and the token never travel over an open connection', () => {
  assert.equal(siteAddress('https://desk.example.org/forensics'), 'https://desk.example.org'); assert.equal(siteAddress('desk.example.org'), 'https://desk.example.org'); assert.equal(siteAddress('http://localhost:3000'), 'http://localhost:3000');
  assert.throws(() => siteAddress('http://desk.example.org'), /https/); assert.throws(() => siteAddress('::'), /web address/);
  assert.deepEqual(parse(['--by', 'Asha', '--no-copy', '--send', 'x.org']), { copy: false, by: 'Asha', send: 'x.org' });
});
