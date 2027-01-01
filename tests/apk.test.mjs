// Reading app files, and what the rules make of them. The files are made up by tests/helpers/make-apk.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
const { readApk, cleanFacts, ApkError } = await import('../public/apk.js');
const { judgeApp, appSteps, APP_STEPS, REASONS, FAMILIES, APP_LEVELS, spyApp, REMOTE_APPS } = await import('../public/phone-rules.js');
const { SPY_APPS } = await import('../public/spyapps.js');
const { makeApk, zip } = await import('./helpers/make-apk.mjs');
const read = (o, name = 'app.apk') => readApk(makeApk(o), { name });
const ids = j => j.reasons.map(r => r.id);

test('an app file is read without running it: name, rights, parts, fingerprint', async () => {
  const file = makeApk({ pkg: 'com.example.notes', label: 'Notes', version: '2.4', target: 34, permissions: ['INTERNET', 'READ_SMS'], services: [['com.example.S', 'BIND_ACCESSIBILITY_SERVICE', 'android.accessibilityservice.AccessibilityService']], receivers: [['com.example.R', null, 'android.provider.Telephony.SMS_RECEIVED', 999]], texts: ['https://api.telegram.org/bot'] });
  const f = await readApk(file, { name: 'Notes.apk' });
  assert.equal(f.package, 'com.example.notes'); assert.equal(f.label, 'Notes'); assert.equal(f.version, '2.4'); assert.equal(f.target_sdk, 34); assert.equal(f.launcher, true);
  assert.deepEqual(f.permissions, ['android.permission.INTERNET', 'android.permission.READ_SMS']);
  assert.equal(f.services[0].permission, 'android.permission.BIND_ACCESSIBILITY_SERVICE'); assert.equal(f.receivers[0].priority, 999);
  assert.ok(f.mentions.includes('telegram-bot'));
  assert.equal(f.file.sha256, createHash('sha256').update(file).digest('hex')); assert.equal(f.file.name, 'Notes.apk');
});

test('files that are not apps are refused with a plain reason', async () => {
  for (const bad of [Buffer.from('%PDF-1.7 hello'), Buffer.alloc(0), zip({ 'photo.jpg': 'x' }), Buffer.alloc(4000, 0x50)]) await assert.rejects(readApk(bad, { name: 'x' }), e => e instanceof ApkError && e.message.length > 15);
});

test('the usual fraud apps are recognised for the right reason', async () => {
  const challan = judgeApp(await read({ label: 'RTO E-Challan', icon: false, permissions: ['READ_SMS', 'RECEIVE_SMS', 'SEND_SMS', 'CALL_PHONE', 'INTERNET'], texts: ['https://api.telegram.org/bot'] }, 'RTO Challan.apk'));
  assert.equal(challan.level, 3); assert.equal(challan.family, 'otp_stealer'); for (const id of ['sms', 'no_icon', 'chat_drop', 'official']) assert.ok(ids(challan).includes(id), id);
  const card = judgeApp(await read({ label: 'Wedding Invitation', permissions: ['REQUEST_INSTALL_PACKAGES'], files: { 'assets/update.apk': makeApk({ pkg: 'com.example.second', files: { 'assets/page.txt': 'x'.repeat(3000) } }) } }, 'Shaadi Card.apk'));
  assert.equal(card.level, 3); assert.equal(card.family, 'dropper');
  const bank = judgeApp(await read({ label: 'KYC Update', permissions: ['SYSTEM_ALERT_WINDOW', 'RECEIVE_SMS'], services: [['com.example.S', 'BIND_ACCESSIBILITY_SERVICE', 'android.accessibilityservice.AccessibilityService']] }));
  assert.equal(bank.level, 3); assert.equal(bank.family, 'bank_trojan');
  const divert = judgeApp(await read({ label: 'Delivery', permissions: ['CALL_PHONE'], texts: ['*21*'] }));
  assert.equal(divert.level, 3); assert.ok(divert.fits.includes('call_diverter'));
  assert.ok(ids(judgeApp(await read({}, 'electricity bill.pdf.apk'))).includes('false_ending'));
});

test('honest apps are not called dangerous', async () => {
  assert.equal(judgeApp(await read({ label: 'Calculator' }, 'calc.apk')).level, 0);
  const sms = await read({ label: 'Simple SMS', permissions: ['READ_SMS', 'RECEIVE_SMS', 'SEND_SMS', 'READ_CONTACTS'] }, 'sms-messenger.apk');
  assert.equal(judgeApp(sms).level, 2, 'an open-source SMS app installed as a file is worth a question, not an alarm');
  assert.ok(judgeApp(sms, { phone: true, installer: 'com.android.vending' }).level <= 1);
  assert.ok(judgeApp(sms, { phone: true, system: true }).level <= 1);
  const bank = await read({ label: 'SBI YONO', permissions: ['READ_SMS', 'CAMERA'] });
  assert.ok(judgeApp(bank, { phone: true, installer: 'com.android.vending' }).level <= 1, 'the real bank app from the Play Store');
  assert.ok(judgeApp(bank).level >= 2, 'the same name as a loose file');
});

test('known spy apps and screen-control apps are named wherever they came from', () => {
  const facts = p => ({ package: p, label: '', permissions: [], services: [], receivers: [], mentions: [], activities: 1, launcher: true });
  const spy = SPY_APPS.find(r => r[1] === 'spy' && r[2]), pkg = spy[2].split(' ')[0];
  assert.ok(SPY_APPS.length > 100); assert.equal(spyApp(pkg)[0], spy[0]);
  const j = judgeApp(facts(pkg), { phone: true, installer: 'com.android.vending' });
  assert.equal(j.level, 3); assert.equal(j.family, 'stalkerware'); assert.equal(appSteps(j, true)[0], 'spy_care', 'safety comes before removing it');
  for (const p of Object.keys(REMOTE_APPS)) { const r = judgeApp(facts(p), { phone: true, installer: 'com.android.vending' }); assert.equal(r.level, 2); assert.equal(r.family, 'remote_control'); }
});

test('every reason, kind, level and step has words in three languages', () => {
  const three = (v, name) => { assert.equal(v.length, 3, name); for (const t of v) assert.ok(t && !/[\u2013\u2014]/.test(t), name); assert.match(v[1], /[\u0900-\u097f]/, name); assert.doesNotMatch(v[2], /[\u0900-\u097f]/, name); };
  for (const [id, r] of Object.entries(REASONS)) { assert.ok(r[0] > 0); three(r[1], id); three(r[2], id); }
  for (const [k, v] of Object.entries({ ...FAMILIES, ...APP_LEVELS, ...APP_STEPS })) three(v, k);
  for (const level of [0, 1, 2, 3]) for (const family of Object.keys(FAMILIES)) for (const on of [true, false]) for (const s of appSteps({ level, family }, on)) assert.ok(APP_STEPS[s], s);
});

test('facts that arrive from outside are cut to size and cannot carry markup', () => {
  const f = cleanFacts({ package: 'com.a.b', label: `<img src=x onerror=1>${'A'.repeat(500)}`, permissions: ['android.permission.READ_SMS', 'bad\nline', 7, ...Array(900).fill('android.permission.INTERNET')], services: 'no', hosts: [{ host: 'evil"><script>' }, { host: 'example.com', plain: true }], addresses: ['1.2.3.4', 'x'], mentions: ['telegram-bot', 'made-up'], hidden: [{ name: '../../x', what: 'nonsense' }], signing: { certs: [{ sha1: 'zz' }] } });
  assert.ok(f.label.length <= 120 && !/[<>]/.test(f.label)); assert.ok(f.permissions.length <= 400); assert.deepEqual(f.services, []); assert.deepEqual(f.hosts, [{ host: 'example.com', plain: true }]); assert.deepEqual(f.addresses, ['1.2.3.4']); assert.deepEqual(f.mentions, ['telegram-bot']); assert.equal(f.hidden[0].what, 'unreadable'); assert.deepEqual(f.signing.certs, []);
  assert.equal(cleanFacts(null), null); assert.doesNotThrow(() => judgeApp(cleanFacts({})));
});
