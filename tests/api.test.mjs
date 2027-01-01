// Calls the API functions directly, the way the hosting does, against an in-process Postgres.
process.env.LOCAL_DB = 'memory';
delete process.env.DATABASE_URL; delete process.env.DATABASE_URL_POOLED; delete process.env.POSTGRES_URL;
delete process.env.AI_GATEWAY_MODEL;
const TOKEN = 'test-token-' + 'a1b2c3d4e5f6a7b8c9d0';   // a throwaway value for this test run only
process.env.ADMIN_TOKEN = TOKEN;

import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
const { resetRateLimits } = await import('../lib/http.js');
const { closeDb } = await import('../lib/db.js');
const { forgetRules } = await import('../lib/store.js');
const load = async name => (await import(`../api/${name}.js`)).default.fetch;
const [health, search, technique, patterns, identify, reports, adminReports, adminRules] =
  await Promise.all(['health', 'search', 'technique', 'patterns', 'identify', 'reports', 'admin/reports', 'admin/reports'].map(load));

const BASE = 'https://fraud.example.test';
let ipCounter = 10;
const req = (path, { method = 'GET', body, headers = {}, token, ip } = {}) => new Request(BASE + path, {
  method,
  headers: {
    'x-forwarded-for': ip || `198.51.100.${ipCounter}`,
    ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers
  },
  body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body))
});
const call = async (fn, path, options) => { const res = await fn(req(path, options)); return { status: res.status, headers: res.headers, data: await res.json() }; };

beforeEach(() => { resetRateLimits(); ipCounter += 1; });
after(async () => { await closeDb(); });

const GOOD_REPORT = {
  description: 'A caller said he was from the bank fraud team and asked me to install AnyDesk and share the OTP. My card 4111 1111 1111 1111 was used.',
  channel: 'call', loss_band: 'under_10k', state: 'Maharashtra', consent: true, indicators: { phones: '+91 90000 00000, +91 90000 00001', links: 'http://example-bad.xyz/a' }
};

test('health reports what is switched on', async () => {
  const r = await call(health, '/api/health');
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.features, { database: true, admin: true, ai: false });
  assert.equal(r.data.counts.techniques, 838);
});

test('meta lists tactics, crimes and patterns', async () => {
  const r = await call(health, '/api/health?view=meta');
  assert.deepEqual((await call(health, '/api/meta')).data, r.data, 'the public address answers the same');
  assert.equal(r.data.tactics.length, 20);
  assert.equal(r.data.patterns.length, 112);
  assert.equal(r.headers.get('access-control-allow-origin'), '*');
});

test('search ranks by words and applies filters', async () => {
  const words = await call(search, '/api/search?q=otp%20batao&limit=5');
  assert.equal(words.data.results[0].id, 'T0801');
  const filtered = await call(search, '/api/search?tactic=TA08&crime=ID&limit=100');
  assert.ok(filtered.data.total > 0);
  assert.ok(filtered.data.results.every(t => t.tactic === 'TA08' && t.crimes.includes('ID')));
  const all = await call(search, '/api/search?limit=100&offset=800');
  assert.equal(all.data.total, 838);
  const fresh = await call(search, '/api/search?scope=new&limit=100');
  assert.equal(fresh.data.total, 307);
  assert.ok(fresh.data.results.every(t => t.is_new));
  const mapped = await call(search, '/api/search?mitre=T1566&limit=100');
  assert.ok(mapped.data.results.some(t => t.id === 'T0302') && mapped.data.results.some(t => t.id === 'T0353'));
  assert.ok((await call(search, '/api/search?mitre=AML.T0051')).data.results.some(t => t.id === 'T1711'));
  assert.equal((await call(search, '/api/search?mitre=hello')).status, 400);
  assert.equal(all.data.results.length, 38);
  const ww = await call(search, '/api/search?scope=worldwide&ai=1');
  assert.ok(ww.data.results.every(t => t.worldwide && t.ai));
  assert.equal((await call(search, '/api/search?tactic=TA99')).status, 400);
  assert.equal((await call(search, '/api/search?crime=ZZ')).status, 400);
  assert.equal((await call(search, '/api/search', { method: 'POST', body: {} })).status, 405);
});

test('technique and pattern lookups', async () => {
  const t = await call(technique, '/api/technique?id=t0401');
  assert.equal(t.data.name, 'Digital arrest script');
  assert.ok(t.data.patterns.some(p => p.key === 'digital-arrest'));
  assert.ok(t.data.variants.length > 0);
  assert.equal((await call(technique, '/api/technique?id=T9999')).status, 404);
  assert.equal((await call(technique, '/api/technique?id=../etc')).status, 400);
  const p = await call(patterns, '/api/patterns?key=digital-arrest');
  assert.equal(p.data.steps.length, 20);
  assert.equal((await call(patterns, '/api/patterns')).data.total, 112);
  assert.equal((await call(patterns, '/api/patterns?key=nope')).status, 404);
});

test('identify checks its input and answers', async () => {
  assert.equal((await call(identify, '/api/identify')).status, 405);
  assert.equal((await call(identify, '/api/identify', { method: 'POST', body: { text: 'hi' } })).status, 400);
  assert.equal((await call(identify, '/api/identify', { method: 'POST', body: '{not json' })).status, 400);
  assert.equal((await call(identify, '/api/identify', { method: 'POST', body: '"text"', headers: { 'content-type': 'text/plain' } })).status, 415);
  assert.equal((await call(identify, '/api/identify', { method: 'POST', body: { text: 'x'.repeat(30000) } })).status, 413);
  assert.equal((await call(identify, '/api/identify', { method: 'POST', body: { text: 'please share the otp now' }, headers: { origin: 'https://other.example' } })).status, 403);
  const ok = await call(identify, '/api/identify', { method: 'POST', body: { text: 'Bank se call aaya, bola card block ho jayega, OTP batao.' }, headers: { origin: BASE } });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.risk.level, 'high');
  assert.deepEqual(ok.data.ai, { used: false, reason: 'not_configured' });
  assert.equal(ok.headers.get('cache-control'), 'no-store');
});

test('identify is rate limited per address', async () => {
  const ip = '203.0.113.77';
  let last;
  for (let i = 0; i < 21; i++) last = await call(identify, '/api/identify', { method: 'POST', body: { text: 'please share the otp now' }, ip });
  assert.equal(last.status, 429);
  assert.ok(Number(last.headers.get('retry-after')) > 0);
});

test('a report is checked, cleaned and stored; admin can read, update and delete it', async () => {
  assert.equal((await call(reports, '/api/reports', { method: 'POST', body: { ...GOOD_REPORT, consent: false } })).status, 400);
  assert.equal((await call(reports, '/api/reports', { method: 'POST', body: { ...GOOD_REPORT, description: 'too short' } })).status, 400);
  assert.equal((await call(reports, '/api/reports', { method: 'POST', body: { ...GOOD_REPORT, contact_email: 'not-an-email' } })).status, 400);
  assert.equal((await call(reports, '/api/reports', { method: 'POST', body: GOOD_REPORT, headers: { origin: 'https://other.example' } })).status, 403);

  const trap = await call(reports, '/api/reports', { method: 'POST', body: { ...GOOD_REPORT, website: 'http://spam.example' } });
  assert.equal(trap.status, 201);

  const made = await call(reports, '/api/reports', { method: 'POST', body: GOOD_REPORT });
  assert.equal(made.status, 201);
  assert.match(made.data.id, /^[0-9a-f-]{36}$/);
  assert.equal(made.data.check.risk.level, 'high');

  assert.equal((await call(adminReports, '/api/admin/reports')).status, 401);
  assert.equal((await call(adminReports, '/api/admin/reports', { token: 'wrong-token-wrong-token-wrong' })).status, 401);

  const listed = await call(adminReports, '/api/admin/reports', { token: TOKEN });
  assert.equal(listed.data.total, 1, 'the trapped submission was not stored');
  const stored = listed.data.reports[0];
  assert.ok(!stored.description.includes('4111'), 'card number removed');
  assert.deepEqual(stored.indicators.phones, ['+91 90000 00000', '+91 90000 00001']);
  assert.equal(stored.analysis.top_pattern, 'care-kyc');
  assert.equal(stored.status, 'new');
  assert.ok(!('ip_hash' in stored));

  const updated = await call(adminReports, '/api/admin/reports', { method: 'PATCH', token: TOKEN, body: { id: stored.id, status: 'useful', admin_note: 'New wording for T0601.' } });
  assert.equal(updated.data.report.status, 'useful');
  assert.equal((await call(adminReports, '/api/admin/reports', { method: 'PATCH', token: TOKEN, body: { id: stored.id, status: 'banana' } })).status, 400);
  assert.equal((await call(adminReports, '/api/admin/reports', { method: 'PATCH', token: TOKEN, body: { id: "1'; drop table scam_reports;--", status: 'new' } })).status, 400);
  assert.equal((await call(adminReports, '/api/admin/reports?status=new', { token: TOKEN })).data.total, 0);

  const sum = await call(adminReports, '/api/admin/reports?view=summary', { token: TOKEN });
  assert.equal(sum.data.total, 1);
  assert.equal(sum.data.by_status.useful, 1);
  assert.equal(sum.data.by_pattern[0].key, 'care-kyc');

  assert.equal((await call(adminReports, `/api/admin/reports?id=${stored.id}`, { method: 'DELETE', token: TOKEN })).data.deleted, true);
  assert.equal((await call(adminReports, `/api/admin/reports?id=${stored.id}`, { method: 'DELETE', token: TOKEN })).status, 404);
  assert.equal((await call(adminReports, '/api/admin/reports', { token: TOKEN })).data.total, 0);
});

test('no more than five reports an hour from one address', async () => {
  const ip = '203.0.113.88';
  const codes = [];
  for (let i = 0; i < 6; i++) { resetRateLimits(); codes.push((await call(reports, '/api/reports', { method: 'POST', body: GOOD_REPORT, ip })).status); }
  assert.deepEqual(codes, [201, 201, 201, 201, 201, 429]);
});

test('extra rules: admin adds one and the public checker uses it', async () => {
  const text = 'Claim your metro card recharge bonus today by sending your details.';
  const before = await call(identify, '/api/identify', { method: 'POST', body: { text } });
  assert.equal(before.data.risk.level, 'none');

  assert.equal((await call(adminRules, '/api/admin/rules', { method: 'POST', body: { phrase: 'x' } })).status, 401);
  assert.equal((await call(adminRules, '/api/admin/rules', { method: 'POST', token: TOKEN, body: { phrase: 'abc', label: 'too short phrase', weight: 5 } })).status, 400);
  assert.equal((await call(adminRules, '/api/admin/rules', { method: 'POST', token: TOKEN, body: { phrase: 'metro card', label: 'A long enough warning.', weight: 5, technique_ids: 'T9999' } })).status, 400);
  assert.equal((await call(adminRules, '/api/admin/rules', { method: 'POST', token: TOKEN, body: { phrase: 'metro card', label: 'A long enough warning.', weight: 5, pattern_key: 'nope' } })).status, 400);

  const made = await call(adminRules, '/api/admin/rules', { method: 'POST', token: TOKEN, body: { phrase: 'Metro card recharge bonus', label: 'A fake metro card bonus is doing the rounds.', weight: 9, pattern_key: 'advance-fee', technique_ids: 'T0320, t0433' } });
  assert.equal(made.status, 201);
  const rules = await call(adminRules, '/api/admin/rules', { token: TOKEN });
  assert.deepEqual(rules.data.rules[0].technique_ids, ['T0320', 'T0433']);

  const afterAdd = await call(identify, '/api/identify', { method: 'POST', body: { text } });
  assert.equal(afterAdd.data.risk.level, 'high');
  assert.ok(afterAdd.data.red_flags[0].id.startsWith('custom-'));

  await call(adminRules, '/api/admin/rules', { method: 'PATCH', token: TOKEN, body: { id: made.data.id, enabled: false } });
  assert.equal((await call(identify, '/api/identify', { method: 'POST', body: { text } })).data.risk.level, 'none');
  assert.equal((await call(adminRules, `/api/admin/rules?id=${made.data.id}`, { method: 'DELETE', token: TOKEN })).data.deleted, true);
  forgetRules();
});

test('ten wrong admin tokens lock that address out, even for the right token', async () => {
  const ip = '203.0.113.99';
  for (let i = 0; i < 10; i++) assert.equal((await call(adminReports, '/api/admin/reports?view=summary', { token: `guess-${i}-xxxxxxxxxxxxxxxxxxxx`, ip })).status, 401);
  assert.equal((await call(adminReports, '/api/admin/reports?view=summary', { token: TOKEN, ip })).status, 429);
  assert.equal((await call(adminReports, '/api/admin/reports?view=summary', { token: TOKEN, ip: '203.0.113.100' })).status, 200);
});

test('the admin area is off when no token is configured', async () => {
  process.env.ADMIN_TOKEN = 'short';
  assert.equal((await call(adminReports, '/api/admin/reports?view=summary', { token: 'short' })).status, 503);
  process.env.ADMIN_TOKEN = TOKEN;
});
