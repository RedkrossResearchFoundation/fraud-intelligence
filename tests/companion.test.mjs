// The companion on /talk: one question at a time, danger first, nothing stored without a yes.
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
process.env.LOCAL_DB = 'memory'; for (const k of ['DATABASE_URL', 'DATABASE_URL_POOLED', 'POSTGRES_URL', 'VERCEL', 'OLLAMA_MODEL', 'HANDOVER']) delete process.env[k];
const TOKEN = 'test-token-' + 't1a2l3k4c5o6m7p8'; process.env.ADMIN_TOKEN = TOKEN;
const { talk, cleanState, fillScript } = await import('../lib/companion.js'), { TALK, CALL_LIST, PAGE, DESK_STATUS } = await import('../public/talk-text.js'), { closeDb, query } = await import('../lib/db.js'), { resetRateLimits } = await import('../lib/http.js'), { listCases, getCase, updateCase } = await import('../lib/cases.js'), { getBrief } = await import('../lib/brief.js');
const help = (await import('../api/help.js')).default.fetch; beforeEach(resetRateLimits); after(closeDb);
const post = async (body, ip = '10.0.0.1') => { const r = await help(new Request('https://x.test/api/help', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip }, body: JSON.stringify(body) })); return { status: r.status, body: await r.json() }; };
const chat = lang => { let state = null; return input => { const r = talk(state, input, { lang }); state = r.state; return r; }; };

test('all words exist in three languages, in the right letters, without hard punctuation or shouting', () => {
  const each = [...Object.entries(TALK), ...Object.entries(PAGE), ...Object.entries(DESK_STATUS), ...CALL_LIST]; assert.ok(each.length > 60);
  for (const [k, v] of each) { assert.equal(v.length, 3, k); assert.match(v[1], /[\u0900-\u097f]/, k); for (const t of [v[0], v[2]]) assert.doesNotMatch(t, /[\u0900-\u097f]/, k); for (const t of v) { assert.ok(t.trim(), k); assert.doesNotMatch(t, /[\u2013\u2014]/, k); } }
});
test('money gone an hour ago: 1930 comes before every other question, and the call is ready to read out', () => {
  const t = chat('hing'); assert.equal(t({ kind: 'start' }).ask.key, 'story');
  let r = t({ kind: 'text', value: 'Abhi ek ghanta pehle call aaya ki bijli kat jayegi, app install karwaya aur 25000 rupaye chale gaye' }); assert.equal(r.ask.key, 'situation'); assert.match(r.ask.text, /galti nahi/);
  r = t({ kind: 'pick', key: 'situation', value: 'yes' }); assert.equal(r.ask.key, 'callNow'); assert.equal(r.dial, '1930'); r = t({ kind: 'pick', key: 'callNow', value: 'prepare' });
  const asked = []; for (const v of ['SBI', '435800000001', 'bill.demo@ybl', 'shaam 6 baje']) { asked.push(r.ask.key); r = t({ kind: 'text', key: r.ask.key, value: v }); } assert.deepEqual(asked, ['bank', 'utr', 'to', 'time']);
  for (const w of ['Rs 25,000', '435800000001', 'SBI', 'bill.demo@ybl', 'shaam 6 baje']) assert.ok(r.script.includes(w), w); assert.doesNotMatch(r.script, /\[/); assert.equal(r.list.length, 5);
  r = t({ kind: 'pick', key: 'goOn', value: 'done' }); for (let i = 0; i < 6 && !r.plan; i++) r = t(r.ask.many ? { kind: 'pick', key: r.ask.key, value: [] } : { kind: 'skip', key: r.ask.key }); assert.ok(r.plan.steps.now.length); assert.equal(r.ask.key, 'free');
});
test('it asks one thing at a time and never the same thing twice', () => {
  for (const lang of ['en', 'hi', 'hing']) { const t = chat(lang), seen = []; let r = t({ kind: 'start' }); r = t({ kind: 'pick', key: 'situation', value: 'invest' }); for (let i = 0; i < 15 && !r.plan; i++) { assert.ok(!seen.includes(r.ask.key), `${lang} ${r.ask.key}`); seen.push(r.ask.key); r = t(r.ask.key === 'money' ? { kind: 'pick', key: 'money', value: 'yes' } : r.ask.key === 'when' ? { kind: 'pick', key: 'when', value: 'old' } : r.ask.many ? { kind: 'pick', key: r.ask.key, value: [] } : { kind: 'skip', key: r.ask.key }); } assert.ok(r.plan, lang); assert.ok(!seen.includes('callNow'), 'an old payment does not stop the talk'); }
});
test('someone who feels hopeless gets the fixed words at any point, before anything else, and may stop', () => {
  for (const words of ['I want to die, all my money is gone', 'mujhe jeene ka mann nahi hai', 'मैं मरना चाहता हूँ']) { const t = chat('en'); t({ kind: 'start' }); t({ kind: 'pick', key: 'situation', value: 'loan' }); const r = t({ kind: 'text', value: words }); assert.equal(r.care, true, words); assert.match(r.say.at(-1).text, /14416/); assert.equal(r.say.at(-1).tone, 'care'); assert.equal(r.plan, undefined); assert.equal(t({ kind: 'pick', key: 'care', value: 'stop' }).plan, undefined); assert.equal(t({ kind: 'pick', key: 'care', value: 'go' }).care, undefined); }
  const t = chat('en'); t({ kind: 'pick', key: 'situation', value: 'stalk' }); const seen = []; let r = t({ kind: 'start' }); for (let i = 0; i < 8 && r.ask.key !== 'now'; i++) r = t(r.ask.many ? { kind: 'pick', key: r.ask.key, value: [] } : { kind: 'skip', key: r.ask.key }); r = t({ kind: 'pick', key: 'now', value: ['danger'] }); assert.equal(r.dial, '112'); assert.match(r.say[0].text, /112/); seen.push(r);
});
test('a question goes to the explainer, more story goes to the story, secrets are taken out', () => {
  const t = chat('en'); t({ kind: 'pick', key: 'situation', value: 'kyc' }); assert.equal(t({ kind: 'text', value: 'Will I get my money back?' }).question, 'Will I get my money back?'); assert.equal(t({ kind: 'text', value: 'क्या पुलिस मुझे पकड़ेगी' }).about, 'kyc');
  const r = t({ kind: 'text', value: 'I told him my otp 482913 and card number 4111 1111 1111 1111' }); assert.doesNotMatch(r.state.text, /482913|4111/); assert.ok(r.state.answers.shared.includes('otp'));
});
test('whatever the page sends is cleaned first', () => {
  for (const bad of [null, 5, 'x', [], { situation: '__proto__', asked: ['x', 'money'], answers: { money: 'maybe', shared: ['otp', 'evil'] }, call: { bank: { a: 1 } }, text: 7, guess: 'x' }]) { const s = cleanState(bad); assert.equal(s.situation, null); assert.equal(s.text, ''); assert.equal(s.answers.money, null); assert.equal(s.call.bank, ''); } assert.deepEqual(cleanState({ asked: ['x', 'money'] }).asked, ['money']);
  assert.equal(fillScript('At [time]. Number [number]. Bank [bank name].', { time: '$& 6 pm', utr: '', bank: 'SBI' }), 'At $& 6 pm. Number [number]. Bank SBI.');
});
test('talking stores nothing; handing over needs a yes, opens a case and gives a code that is kept only as a fingerprint', async () => {
  const start = await post({ action: 'talk', state: null, input: { kind: 'start' }, lang: 'hi' }); assert.equal(start.status, 200); assert.equal(start.body.desk, true); const state = { text: 'Someone from the bank called and Rs 12,000 went to demo.shop@ybl', situation: 'kyc', sure: true, answers: { money: 'yes', when: 'today', amount: 12000, now: ['low'] } }; await post({ action: 'talk', state, input: { kind: 'start' } }); assert.equal((await listCases()).total, 0);
  assert.equal((await post({ action: 'handover', state })).status, 400); assert.equal((await post({ action: 'handover', state: {}, consent: true })).status, 400);
  const r = await post({ action: 'handover', state, consent: true, name: 'Demo <b>', contact: '90000 00001', lang: 'hi' }); assert.equal(r.status, 201); assert.match(r.body.code, /^[2-9A-Z]{4}-[2-9A-Z]{4}-[2-9A-Z]{4}$/); assert.ok(!JSON.stringify(await query('select * from handovers')).includes(r.body.code.replace(/-/g, '')));
  const id = (await listCases()).cases[0].id, c = await getCase(id); assert.equal(c.amount_lost, 12000); assert.equal(c.case_type, 'payment-fraud'); assert.ok(c.incident_at); assert.ok(c.handover); assert.match(c.notes[0].text, /^IMPORTANT: this person said that they feel hopeless/); assert.ok(c.entities.some(e => e.value === 'demo.shop@ybl')); assert.match((await getBrief({ fresh: true })).lines[0], /Talk to them first/);
  await updateCase(id, { desk_message: 'Please call your bank. Your otp 445566 is never needed.' }); const f = await post({ action: 'follow', code: r.body.code.toLowerCase().replace(/-/g, ' '), lang: 'en' }); assert.match(f.body.message, /call your bank/); assert.doesNotMatch(f.body.message, /445566/); assert.match(f.body.status, /with the desk/);
  const back = await post({ action: 'takeback', code: r.body.code }); assert.equal(back.body.deleted, false); assert.equal((await post({ action: 'follow', code: r.body.code })).status, 404); assert.match((await getCase(id)).notes.at(-1).text, /took back their permission/); assert.ok(Object.values((await getCase(id)).complainant).every(v => !v));
  const two = await post({ action: 'handover', state, consent: true }, '10.0.0.2'); assert.equal((await post({ action: 'takeback', code: two.body.code }, '10.0.0.2')).body.deleted, true); assert.equal((await listCases()).total, 1);
});
test('codes cannot be guessed at speed, and one address cannot flood the desk', async () => {
  let last; for (let i = 0; i < 14; i++) last = await post({ action: 'follow', code: 'AAAA-BBBB-CCC2' }, '10.0.0.9'); assert.equal(last.status, 429);
  const state = { text: 'A man took Rs 500 from me by a fake link', situation: 'link', sure: true }; for (let i = 0; i < 4; i++) last = await post({ action: 'handover', state, consent: true }, '10.0.0.8'); assert.equal(last.status, 429);
  process.env.HANDOVER = 'off'; assert.equal((await post({ action: 'handover', state, consent: true }, '10.0.0.7')).status, 503); delete process.env.HANDOVER;
});
