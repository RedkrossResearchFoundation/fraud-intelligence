// The fraud assessment behind the help page: the same answers always give the same advice, in three languages.
process.env.LOCAL_DB = 'memory';
delete process.env.DATABASE_URL; delete process.env.DATABASE_URL_POOLED; delete process.env.POSTGRES_URL;
delete process.env.AI_GATEWAY_MODEL; delete process.env.OLLAMA_MODEL;
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const { LANGS, GROUPS, SITUATIONS, QUESTIONS, UI } = await import('../public/help-text.js');
const S = await import('../lib/help-steps.js');
const F = await import('../lib/help-faq.js');
const { assess, readStory, inCrisis, bankRules, situationOfPattern } = await import('../lib/assess.js');
const { patternByKey, matrix } = await import('../lib/matrix.js');
const { CASE_TYPES } = await import('../lib/playbooks.js');
const { resetRateLimits } = await import('../lib/http.js');
const { closeDb } = await import('../lib/db.js');
const help = (await import('../api/help.js')).default.fetch;
beforeEach(resetRateLimits);
after(closeDb);

const NOW = Date.parse('2026-12-26T10:00:00+05:30');
const keys = r => r.steps.now.map(s => s.key), all = r => [...r.steps.now, ...r.steps.next].map(s => s.key), risk = r => Object.fromEntries(r.exposure.map(e => [e.key, e.level]));
const post = (body, headers = {}) => help(new Request('https://fraud.example.test/api/help', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.9', ...headers }, body: JSON.stringify(body) }));

test('every text is there in English, Hindi and Hinglish, in the house style', () => {
  const texts = [];
  const add = (v, at) => texts.push([at, v]);
  for (const g of GROUPS) add(g.name, g.key);
  for (const s of SITUATIONS) { for (const k of ['name', 'title', 'what', 'truth', 'next']) add(s[k], `${s.key}.${k}`); add(F.LIKE[s.key], `like.${s.key}`); }
  for (const [k, q] of Object.entries(QUESTIONS)) { add(q.ask, k); for (const [v, name] of q.options) add(name, `${k}.${v}`); }
  for (const [k, v] of Object.entries(UI)) add(v, `ui.${k}`);
  for (const [k, v] of Object.entries(S.STEPS)) { add(v.text, `step.${k}`); if (v.more) add(v.more, `step.${k}.more`); }
  for (const [name, set] of Object.entries({ WAYS: S.WAYS, LEVELS: S.LEVELS, EXPOSED: S.EXPOSED, WHY: S.WHY, DONT: S.DONT, KEEP: S.KEEP, STAGES: F.STAGES, RISK: F.RISK, SUGGEST: F.SUGGEST })) for (const [k, v] of Object.entries(set)) add(v, `${name}.${k}`);
  for (const [k, v] of Object.entries(S.RULES)) add(v.text, `rule.${k}`);
  for (const f of F.FAQ) add(f.text, `faq.${f.key}`);
  for (const [k, v] of Object.entries(F.PAGES)) add(v[3], `page.${k}`);
  for (const [k, v] of Object.entries({ do: F.RISK_DO, gone: F.GONE, care: F.CARE })) add(v, k);
  for (const [at, v] of texts) {
    assert.ok(Array.isArray(v) && v.length === LANGS.length && v.every(x => typeof x === 'string' && x.trim()), at);
    assert.match(v[1], /[\u0900-\u097f]/, `${at} is not in Hindi`);
    assert.doesNotMatch(v[0] + v[2], /[\u0900-\u097f]/, at);
    assert.ok(v.every(x => !/[–—]/.test(x)), `${at} has a long dash`);
  }
  assert.ok(texts.length > 300);
});

test('the situations point at real patterns, case types and stages, and every pattern finds a situation', () => {
  for (const s of SITUATIONS) { assert.ok(CASE_TYPES[s.type], s.key); for (const p of s.patterns) assert.ok(patternByKey.has(p), `${s.key}: ${p}`); }
  assert.deepEqual(Object.keys(F.STAGES).sort(), matrix.tactics.map(t => t.id).sort());
  const known = new Set(SITUATIONS.map(s => s.key));
  for (const p of matrix.patterns) assert.ok(known.has(situationOfPattern(p.key)), p.key);
  assert.equal(situationOfPattern('digital-arrest'), 'officer'); assert.equal(situationOfPattern('nothing-like-this'), 'other');
});

test('only checked helplines and official sites are given out', () => {
  const calls = new Set(Object.values(S.STEPS).map(s => s.call).filter(Boolean));
  for (const c of calls) assert.ok(['1930', '112', '1098', '181', '14416', '1947'].includes(c), c);
  for (const s of Object.values(S.STEPS)) if (s.url) assert.match(new URL(s.url).hostname, /\.gov\.in$|^(sachet\.rbi|www\.cert-in)\.org\.in$|^stopncii\.org$|^takeitdown\.ncmec\.org$/);
});

test('money gone within the hour: 1930 first, then the bank', () => {
  const r = assess({ situation: 'debit', answers: { money: 'yes', when: 'hour', paid: ['upi'], amount: '45,000' } }, { now: NOW });
  assert.deepEqual(keys(r).slice(0, 2), ['c1930', 'bank']);
  assert.equal(r.urgency.key, 'now'); assert.equal(risk(r).money, 3); assert.equal(r.answers.amount, 45000);
  assert.ok(r.steps.now[1].text.includes('block UPI'));
  assert.ok(r.script.includes('Rs 45,000') && r.script.includes('[number]') && r.script.includes('in the last hour'));
});

test('what was already done is not asked for again', () => {
  const r = assess({ situation: 'debit', answers: { money: 'yes', when: 'today', done: ['c1930', 'bank'] } }, { now: NOW });
  assert.ok(!all(r).includes('c1930') && !all(r).includes('bank'));
  assert.deepEqual(r.steps.done.map(s => s.key), ['c1930', 'bank']);
});

test('an app or a code: cut them off before anything else, even when no money has gone', () => {
  const a = assess({ situation: 'link', answers: { money: 'no', shared: ['app'] } }, { now: NOW });
  assert.deepEqual(keys(a), ['offline', 'bankSafe', 'pins']); assert.equal(risk(a).phone, 3); assert.equal(risk(a).bank, 3); assert.equal(a.urgency.key, 'now'); assert.equal(a.script, null);
  const l = assess({ situation: 'link', answers: { money: 'no' } }, { now: NOW });
  assert.equal(keys(l)[0], 'linkcheck'); assert.equal(risk(l).phone, 1);
});

test('threats: danger comes before money, minors are sent to a grown-up and to the right service', () => {
  const r = assess({ situation: 'officer', answers: { money: 'yes', when: 'today', now: ['danger', 'calling'] } }, { now: NOW });
  assert.deepEqual(keys(r), ['danger', 'cut', 'c1930']); assert.equal(risk(r).safety, 3);
  const adult = assess({ situation: 'photo', answers: {} }, { now: NOW }), child = assess({ situation: 'photo', answers: { now: ['minor'] } }, { now: NOW });
  assert.ok(all(adult).includes('ncii') && !all(adult).includes('takedown'));
  assert.equal(keys(child)[0], 'minor'); assert.ok(all(child).includes('takedown') && !all(child).includes('ncii'));
  assert.ok(adult.dont.some(d => /Do not pay/.test(d)));
  assert.equal(adult.links.study, null, 'no case is shown beside a sensitive kind of trouble');
});

test('someone who may hurt themselves is told where to talk first, with no forms to fill', () => {
  for (const t of ['I want to end my life', 'mujhe jeena nahi hai', 'main mar jaunga', 'आत्महत्या कर लूँगा', 'जीना नहीं चाहता', 'thinking of suicide']) assert.ok(inCrisis(t), t);
  for (const t of ['sim band ho gaya', 'they said they will kill the deal', 'call marna tha', 'my life savings are gone', 'मेरा खाता बंद है']) assert.ok(!inCrisis(t), t);
  const r = assess({ situation: 'invest', text: 'sab paisa gaya, ab jeena nahi chahta', answers: {} }, { now: NOW, lang: 'hing' });
  assert.equal(keys(r)[0], 'support'); assert.equal(r.urgency.key, 'care'); assert.equal(r.script, null); assert.deepEqual(r.letters, {}); assert.ok(r.care.includes('14416'));
  assert.equal(assess({ situation: 'kyc', answers: { now: ['low'] } }).urgency.key, 'care');
});

test('a frozen account gets the letter about the hold, not a fraud complaint', () => {
  const r = assess({ situation: 'frozen', answers: { shared: ['lent'] } }, { now: NOW, lang: 'hi' });
  assert.deepEqual([...keys(r)].sort(), ['bankSafe', 'holdAsk', 'holdProof']);
  assert.ok(all(r).includes('holdAsk') && all(r).includes('lawyer') && !all(r).includes('portal'));
  assert.ok(r.letters.bank.en.includes('Limit the hold') && r.letters.bank.hi.includes('रोक सिर्फ़ विवादित रकम'));
  assert.ok(r.dont.some(d => d.includes('एजेंट')));
});

test('the bank rule follows the date of the payment', () => {
  const at = d => Date.parse(`${d}T12:00:00+05:30`);
  assert.deepEqual(bankRules('today', at('2026-12-31')), ['old']);
  assert.deepEqual(bankRules('today', at('2027-01-01')), ['new']);
  assert.deepEqual(bankRules('d3', at('2027-01-01')), ['old']);
  assert.deepEqual(bankRules('d3', at('2027-01-03')), ['old', 'new']);
  assert.deepEqual(bankRules('d5', at('2027-01-03')), ['old']);
  assert.deepEqual(bankRules('d5', at('2027-01-20')), ['new']);
  assert.deepEqual(bankRules('old', at('2027-01-20')), ['old', 'new']);
  assert.deepEqual(bankRules(null, at('2028-01-20')), ['new']);
  assert.equal(bankRules('today', Date.parse('2026-12-31T19:00:00Z'))[0], 'new', 'midnight is counted in India');
  assert.deepEqual(assess({ situation: 'invest', answers: { money: 'yes', paid: ['crypto'] } }, { now: NOW }).rules, [], 'bank rules are not shown for crypto');
});

test('the letters say honestly who made the payment', () => {
  const own = assess({ situation: 'invest', answers: { money: 'yes', amount: 500000 } }, { now: NOW }), theirs = assess({ situation: 'debit', answers: { money: 'yes', shared: ['otp'] } }, { now: NOW });
  assert.ok(own.self_paid && own.letters.bank.en.includes('I was deceived into sending Rs 5,00,000') && !own.letters.bank.en.includes('did not authorise'));
  assert.ok(!theirs.self_paid && theirs.letters.bank.en.includes('did not authorise') && theirs.letters.bank.en.includes('deceived into sharing an OTP'));
  assert.ok(theirs.letters.bank.hi.includes('धोखे से ओटीपी'));
  const told = assess({ situation: 'kyc', text: 'He took Rs 9000 to fraudster@okaxis, UTR 407712345678. My card 4111 1111 1111 1111 cvv 123', answers: { money: 'yes' } }, { now: NOW });
  assert.ok(told.letters.complaint.en.includes('fraudster@okaxis') && told.letters.complaint.hi.includes('407712345678'));
  assert.ok(!JSON.stringify(told.letters).includes('4111 1111'), 'a card number never reaches the letters');
});

test('a story in any of the three languages is read for the kind of trouble and the answers it holds', () => {
  const read = t => { const r = readStory(t); return { first: r.situations[0], ...r.answers, amount: r.amount }; };
  assert.deepEqual(read('mere account se 45000 rupaye kat gaye abhi abhi, maine OTP bata diya tha'), { first: 'debit', money: 'yes', when: 'hour', shared: ['otp'], amount: 45000 });
  assert.deepEqual(read('मेरे खाते से 20000 रुपये कट गए आज'), { first: 'debit', money: 'yes', when: 'today', amount: 20000 });
  assert.equal(read('CBI officer ne video call par bola digital arrest, 3 lakh transfer kar diye kal').amount, 300000);
  const no = read('KYC update ke liye call aaya, anydesk install kiya, paise nahi gaye, OTP nahi diya');
  assert.equal(no.first, 'kyc'); assert.equal(no.money, undefined); assert.deepEqual(no.shared, ['app']);
  for (const [t, k] of [['मेरा व्हाट्सएप हैक हो गया है', 'hacked'], ['loan app wale photo viral karne ki dhamki de rahe hain', 'loan'], ['account freeze ho gaya hai', 'frozen'], ['trading app se withdraw nahi ho raha', 'invest'], ['sim band ho gaya aur network nahi aa raha', 'sim'], ['someone is threatening to send my private photos to my family', 'photo'], ['olx par QR code scan kiya aur paise chale gaye', 'qr'], ['telegram task ke liye deposit maanga', 'job']]) assert.equal(read(t).first, k, t);
  assert.deepEqual(read('he told me to call 9876543210 now').amount, null, 'a phone number is not an amount');
  assert.deepEqual(readStory('hi'), { situations: [], answers: {}, amount: null, analysis: null });
});

test('what the person ticks is never overruled by what the text seems to say, except danger', () => {
  const r = assess({ situation: 'job', text: 'paise chale gaye, abhi bhi call aa raha hai', answers: { money: 'no' } }, { now: NOW });
  assert.equal(r.answers.money, 'no'); assert.equal(r.situation.key, 'job'); assert.equal(r.script, null); assert.ok(r.answers.now.includes('calling'));
});

test('odd input does no harm', () => {
  const r = assess({ situation: 'constructor', text: '<img src=x onerror=alert(1)> paise kat gaye', answers: { money: ['yes'], paid: 'upi', shared: ['otp', 'otp', 'bad'], amount: -5, now: { a: 1 } } }, { now: NOW, lang: 'xx' });
  assert.equal(r.lang, 'en'); assert.deepEqual(r.answers.shared, ['otp']); assert.equal(r.answers.amount, null);
  assert.ok(assess({}).steps.now.length >= 1 && assess(undefined).situation.key === 'other');
});

test('every situation gives a full answer in every language', () => {
  for (const s of SITUATIONS) for (const lang of LANGS) for (const money of ['yes', 'no']) {
    const r = assess({ situation: s.key, answers: { money, when: 'today', shared: ['otp', 'app', 'ids'], paid: ['upi', 'cash'] } }, { now: NOW, lang }), flat = JSON.stringify(r);
    assert.ok(r.steps.now.length === 3 && r.keep.length >= 3 && r.exposure.length === 5, `${s.key} ${lang}`);
    assert.ok(!/undefined|\{way\}|NaN/.test(flat), `${s.key} ${lang}`);
  }
});

test('the API: read, assess, and what it refuses', async () => {
  const read = await (await post({ action: 'read', text: 'whatsapp hack ho gaya', lang: 'hi' })).json();
  assert.equal(read.situations[0].key, 'hacked'); assert.match(read.situations[0].name, /व्हाट्सऐप/); assert.equal(read.care, false);
  const made = await post({ action: 'assess', situation: 'kyc', lang: 'hing', answers: { money: 'yes' } });
  assert.equal(made.status, 200); assert.equal(made.headers.get('cache-control'), 'no-store'); assert.equal((await made.json()).lang, 'hing');
  assert.equal((await post({ action: 'assess' })).status, 400); assert.equal((await post({ action: 'other' })).status, 400);
  assert.equal((await post({ action: 'assess', situation: 'kyc' }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await help(new Request('https://fraud.example.test/api/help'))).status, 405);
  assert.equal((await post({ action: 'assess', situation: 'kyc', text: 'x'.repeat(30000) })).status, 413);
});

test('the page keeps no answers, puts none in the address, and says so', () => {
  const js = readFileSync(new URL('../public/help.js', import.meta.url), 'utf8') + readFileSync(new URL('../public/explain.js', import.meta.url), 'utf8');
  assert.deepEqual([...js.matchAll(/localStorage\.setItem\((\w+)/g)].map(m => m[1]), ['KEY'], 'only the language is kept');
  assert.ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(js));
  assert.ok(!/pushState\([^)]*(situation|text)/.test(js));
  const html = readFileSync(new URL('../public/help.html', import.meta.url), 'utf8');
  assert.ok(html.includes('tel:1930') && html.includes('<noscript>'));
  for (const p of ['index', 'check', 'solve', 'studies', 'report', 'cases', 'admin', 'intel']) assert.ok(readFileSync(new URL(`../public/${p}.html`, import.meta.url), 'utf8').includes('href="/help"'), p);
});
