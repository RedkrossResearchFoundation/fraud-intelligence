// The case desk: reading identifiers out of a write-up, the playbooks, and the admin API, against an in-process Postgres.
process.env.LOCAL_DB = 'memory';
delete process.env.DATABASE_URL; delete process.env.DATABASE_URL_POOLED; delete process.env.POSTGRES_URL;
delete process.env.AI_GATEWAY_MODEL; delete process.env.OLLAMA_MODEL; delete process.env.AI_PROVIDER; delete process.env.CASE_AI_CLOUD;
const TOKEN = 'test-token-' + 'c4d5e6f7a8b9c0d1e2f3';   // a throwaway value for this test run only
process.env.ADMIN_TOKEN = TOKEN;

import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
const { extractEntities, redactCase, parseAmount, largestAmount } = await import('../lib/entities.js');
const { CASE_TYPES, playbookFor, suggestType, draftComplaint, draftBankLetter } = await import('../lib/playbooks.js');
const { addAiNotes, caseAiAllowed } = await import('../lib/cases.js');
const { analyse } = await import('../lib/engine.js');
const { matrix } = await import('../lib/matrix.js');
const { resetRateLimits } = await import('../lib/http.js');
const { closeDb } = await import('../lib/db.js');
const cases = (await import('../api/admin/cases.js')).default.fetch;

const BASE = 'https://fraud.example.test/api/admin/cases';
const call = async (method, { query = '', body, token = TOKEN } = {}) => {
  const res = await cases(new Request(BASE + query, {
    method, headers: { 'x-forwarded-for': '198.51.100.77', ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  }));
  return { status: res.status, data: await res.json() };
};
beforeEach(() => resetRateLimits());
after(async () => { await closeDb(); });

const of = (list, kind) => list.filter(e => e.kind === kind).map(e => e.value);

const STORY = `On 12 March 2026 at 4:15 pm my mother got a call from +91 98765 43210. The caller said he was from the bank's KYC team
and asked her to install AnyDesk. She shared the OTP and Rs 48,500 was debited from her account 123456789012 (IFSC SBIN0001234).
The UTR is 407712345678. The money went to the UPI ID fastpay.help@okaxis. Later a second debit of 1.5 lakh went out.
He also sent the link http://sbi-kyc-update.xyz/login and wrote from kyc.helpdesk@gmail.com and Telegram @kyc_support_team.
Her card 4111 1111 1111 1111 with CVV 123 was used, her Aadhaar is 2345 6789 0123 and her PAN is ABCPK1234F.`;

test('identifiers are read from a write-up', () => {
  const e = extractEntities(STORY);
  assert.deepEqual(of(e, 'phone'), ['+919876543210']);
  assert.deepEqual(of(e, 'upi'), ['fastpay.help@okaxis']);
  assert.deepEqual(of(e, 'email'), ['kyc.helpdesk@gmail.com']);
  assert.deepEqual(of(e, 'account'), ['123456789012']);
  assert.deepEqual(of(e, 'ifsc'), ['SBIN0001234']);
  assert.deepEqual(of(e, 'txn'), ['407712345678']);
  assert.deepEqual(of(e, 'link'), ['sbi-kyc-update.xyz']);
  assert.deepEqual(of(e, 'handle'), ['@kyc_support_team']);
  assert.deepEqual(of(e, 'amount'), ['48500', '150000']);
  assert.ok(of(e, 'date').includes('12 march 2026'));
  assert.equal(largestAmount(e), 150000);
  // The transaction reference and the account number are not mistaken for phone numbers.
  assert.equal(of(e, 'phone').length, 1);
});

test('more identifier shapes: other countries, wallets, chat links and amounts', () => {
  const e = extractEntities('He messaged from +92 301 5556677 and +1 415 555 0134, sent t.me/Quick_Profit_VIP, asked for USDT to TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE and 0x52908400098527886E0F7030069857D2E4169EE7. Transaction ID: AXISN12345678901. Paid ₹22.92 crore, then 5,000/- more on 03/04/2026.');
  assert.deepEqual(of(e, 'phone'), ['+923015556677', '+14155550134']);
  assert.deepEqual(of(e, 'handle'), ['t.me/quick_profit_vip']);
  assert.equal(of(e, 'crypto').length, 2);
  assert.deepEqual(of(e, 'txn'), ['AXISN12345678901']);
  assert.deepEqual(of(e, 'amount'), ['229200000', '5000']);
  assert.deepEqual(of(e, 'date'), ['03/04/2026']);
  assert.equal(parseAmount('2.5 lakh'), 250000);
  assert.equal(parseAmount('75k'), 75000);
  assert.deepEqual(extractEntities('hello how are you'), []);
  assert.ok(extractEntities('9'.repeat(30000)).length <= 1, 'a long run of digits is handled');
});

test('card, Aadhaar, PAN and code values are removed; account numbers and references stay', () => {
  const clean = redactCase(STORY);
  for (const secret of ['4111 1111 1111 1111', '2345 6789 0123', 'ABCPK1234F', 'CVV 123']) assert.ok(!clean.includes(secret), secret);
  for (const kept of ['123456789012', '407712345678', 'fastpay.help@okaxis', '+91 98765 43210', 'SBIN0001234', 'shared the OTP']) assert.ok(clean.includes(kept), kept);
  assert.equal(redactCase('OTP 482913 batao bola, password is Sun@2024'), 'OTP [removed] batao bola, password is [removed]');
  assert.equal(redactCase('She shared the OTP and the PIN with the caller'), 'She shared the OTP and the PIN with the caller');
});

test('every playbook is complete and every pattern in the matrix leads to one', () => {
  for (const key of Object.keys(CASE_TYPES)) {
    const p = playbookFor(key);
    assert.equal(p.key, key);
    assert.ok(p.first_hour.length >= 4 && p.evidence.length >= 3 && p.ask.length >= 4, key);
    assert.ok(p.report_to.length >= 3 && p.report_to.every(r => r.label && r.how), key);
    assert.ok(p.law.every(l => l && l.section && l.about), key);
    assert.ok(p.disclaimer.includes('not legal advice'));
    assert.equal(new Set([...p.first_hour, ...p.evidence, ...p.ask].map(s => s.id)).size, p.first_hour.length + p.evidence.length + p.ask.length);
  }
  assert.equal(playbookFor('nonsense').key, 'other');
  // Money cases always lead with the helpline; an abuse case never tells the person to pay.
  assert.ok(playbookFor('payment-fraud').first_hour[0].text.includes('1930'));
  assert.ok(playbookFor('image-abuse').first_hour[0].text.startsWith('Do not pay'));
  const untyped = matrix.patterns.map(p => p.key).filter(k => suggestType({ patterns: [{ key: k }] }) === 'other');
  // Patterns about institutions' own books, laundering and tax have no victim-desk playbook; everything else must have one.
  for (const k of ['chat-takeover', 'profile-clone', 'complaint-hijack', 'page-takeover', 'fake-captcha', 'otp-bot', 'game-scam', 'stalk-doxx', 'image-abuse', 'outage-extortion', 'digital-arrest', 'care-kyc', 'sextortion', 'loan-app', 'sim-swap', 'ransomware']) assert.ok(!untyped.includes(k), k);
  assert.equal(suggestType(analyse('A man said he is from Mumbai Police crime branch and kept me on a video call and told me to transfer my savings to an RBI safe account.')), 'impersonation-threat');
  assert.equal(suggestType(analyse('hello how are you')), 'other');
});

test('the case desk needs the admin token', async () => {
  assert.equal((await call('GET', { token: null })).status, 401);
  assert.equal((await call('POST', { token: 'wrong-token-wrong-token-wrong', body: { narrative: STORY } })).status, 401);
});

test('a case is created, assessed, worked and closed', async () => {
  assert.equal((await call('POST', { body: { narrative: 'too short' } })).status, 400);
  assert.equal((await call('POST', { body: { narrative: STORY, case_type: 'made-up' } })).status, 400);
  assert.equal((await call('POST', { body: { narrative: STORY, amount_lost: 'lots' } })).status, 400);

  const made = await call('POST', { body: { narrative: STORY, complainant: { name: 'A. Complainant', contact: 'through her son', place: 'Mumbai' }, incident_at: '12 March 2026, 4:15 pm', channel: 'call' } });
  assert.equal(made.status, 201);
  const c = made.data.case;
  assert.match(c.ref, /^C-\d{8}-[2-9A-Z]{4}$/);
  assert.equal(c.status, 'open');
  assert.equal(c.case_type, 'payment-fraud');
  assert.equal(c.analysis.risk.level, 'high');
  assert.equal(c.analysis.patterns[0].key, 'care-kyc');
  assert.ok(c.analysis.red_flags.some(f => f.id === 'ask-remote-access'));
  assert.ok(!c.narrative.includes('4111') && !c.narrative.includes('ABCPK1234F'), 'secrets are not stored');
  assert.ok(c.entities.some(e => e.kind === 'upi' && e.value === 'fastpay.help@okaxis'));
  assert.equal(c.amount_hint, 150000);
  assert.equal(c.playbook.key, 'payment-fraud');
  assert.deepEqual(c.progress, { done: 0, total: c.playbook.first_hour.length + c.playbook.evidence.length + c.playbook.ask.length });
  assert.ok(c.drafts.complaint.includes('fastpay.help@okaxis') && c.drafts.complaint.includes('A. Complainant') && c.drafts.complaint.includes('407712345678'));
  assert.ok(c.drafts.bank_letter.includes('6 July 2017') && c.drafts.bank_letter.includes('407712345678'));
  assert.deepEqual(c.links, []);
  assert.equal(c.ai.ok, false);

  // Work the case: tick steps, add a note, set the loss, change status.
  let r = await call('PATCH', { body: { id: c.id, checklist: { f1: true, f2: true, zz9: true, e1: true }, amount_lost: '1,98,500', status: 'reported' } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.case.checklist, { f1: true, f2: true, e1: true });
  assert.equal(r.data.case.progress.done, 3);
  assert.equal(r.data.case.amount_lost, 198500);
  assert.equal(r.data.case.status, 'reported');
  assert.ok(r.data.case.drafts.complaint.includes('Rs 1,98,500'));
  r = await call('PATCH', { body: { id: c.id, checklist: { f2: false }, note: 'Called 1930 at 5 pm. Bank complaint raised. Card 4111 1111 1111 1111 blocked.' } });
  assert.deepEqual(r.data.case.checklist, { f1: true, e1: true });
  assert.equal(r.data.case.notes.length, 1);
  assert.ok(!r.data.case.notes[0].text.includes('4111 1111'));
  assert.equal((await call('PATCH', { body: { id: c.id, status: 'solved' } })).status, 400);
  assert.equal((await call('PATCH', { body: { id: c.id } })).status, 400);
  assert.equal((await call('PATCH', { body: { id: 'not-an-id', status: 'closed' } })).status, 400);

  // A second case that names the same payment ID is linked to the first.
  const second = await call('POST', { body: { narrative: 'A caller from "customer care" took over the screen and Rs 9,000 went to fastpay.help@okaxis. He called from 9876543210.', title: 'Second victim' } });
  assert.equal(second.status, 201);
  const links = second.data.case.links;
  assert.equal(links.length, 1);
  assert.equal(links[0].ref, c.ref);
  assert.deepEqual(links[0].shared.map(s => s.kind).sort(), ['phone', 'upi']);

  // The list can be searched by an identifier and filtered by status.
  const found = await call('GET', { query: '?q=fastpay.help' });
  assert.equal(found.data.total, 2);
  assert.equal((await call('GET', { query: '?status=reported' })).data.total, 1);
  assert.deepEqual((await call('GET')).data.by_status, { reported: 1, open: 1 });
  assert.ok((await call('GET')).data.options.types['image-abuse']);

  // Changing the type swaps the playbook; correcting the write-up re-runs the rules and keeps the notes.
  r = await call('PATCH', { body: { id: c.id, case_type: 'impersonation-threat' } });
  assert.equal(r.data.case.playbook.key, 'impersonation-threat');
  r = await call('PATCH', { body: { id: c.id, narrative: 'My friend\'s WhatsApp was hacked. It sent me a message saying a code came to me by mistake and to send it back quickly. I sent the code and lost my account.' } });
  assert.equal(r.data.case.analysis.patterns[0].key, 'chat-takeover');
  assert.equal(r.data.case.notes.length, 1);
  assert.deepEqual((await call('GET', { query: `?id=${second.data.case.id}` })).data.case.links, [], 'the link is gone once the first case no longer names that ID');

  // AI notes: off without a local model; with one, the reply is checked before it is kept.
  assert.equal((await call('PATCH', { body: { id: c.id, action: 'ai' } })).status, 409);
  const withAi = await addAiNotes(second.data.case.id, { generate: async ({ instructions, prompt }) => {
    assert.ok(instructions.includes('untrusted data') && prompt.includes('<case>'));
    return JSON.stringify({ summary: 'A fake support caller took over the screen. Rs 9,000 was sent to a payment ID. A further Rs 55,555 was lost.', timeline: [{ when: 'not stated', what: 'Screen taken over by the caller' }], questions: ['What is the transaction reference of the payment?'], patterns: ['care-kyc', 'x'], techniques: ['T0601'] });
  } });
  assert.ok(withAi.ai_notes.summary.includes('9,000') && !withAi.ai_notes.summary.includes('55,555'));
  assert.deepEqual(withAi.ai_notes.patterns, [{ key: 'care-kyc', name: 'Fake helpline and KYC call' }]);
  assert.equal(withAi.ai_notes.dropped, 1);

  assert.equal((await call('DELETE', { query: `?id=${c.id}` })).status, 200);
  assert.equal((await call('GET', { query: `?id=${c.id}` })).status, 404);
  assert.equal((await call('GET')).data.total, 1);
});

test('case text goes to an AI model only when it runs on this computer, unless switched on', () => {
  assert.equal(caseAiAllowed({}).ok, false);
  assert.equal(caseAiAllowed({ OLLAMA_MODEL: 'gemma3:4b' }).ok, true);
  assert.equal(caseAiAllowed({ OLLAMA_MODEL: 'gemma3:4b', OLLAMA_HOST: '10.0.0.8:11434' }).ok, false);
  assert.equal(caseAiAllowed({ AI_GATEWAY_MODEL: 'a/b', AI_GATEWAY_API_KEY: 'k' }).ok, false);
  assert.equal(caseAiAllowed({ AI_GATEWAY_MODEL: 'a/b', AI_GATEWAY_API_KEY: 'k', CASE_AI_CLOUD: '1' }).ok, true);
});

test('drafts mark what a person still has to fill in', () => {
  const c = { case_type: 'image-abuse', narrative: 'Someone is threatening to post private photos.', entities: extractEntities('He uses @bad_actor99 and 9811122233'), complainant: {}, incident_at: null, amount_lost: null };
  const draft = draftComplaint(c);
  assert.ok(draft.includes('[full name]') && draft.includes('@bad_actor99') && draft.includes('9811122233'));
  assert.ok(!draft.includes('hold the amounts'));
  assert.ok(draftBankLetter({ ...c, case_type: 'payment-fraud' }).includes('[UTR or RRN of each transaction]'));
});

test('a frozen account gets its own checklist and letter, not a fraud complaint to the bank', async () => {
  const r = await call('POST', { body: { narrative: 'I sold a phone and got 18000 by UPI on 3 December 2026, UTR 512345678901. Now my account is on hold because of a cyber complaint in another state. An agent wants 10% commission to unfreeze the account.', complainant: { name: 'Test Person' } } });
  assert.equal(r.status, 201);
  const c = r.data.case;
  assert.equal(c.case_type, 'frozen-account');
  assert.ok(c.drafts.hold_letter.includes('Limit the hold to the disputed amount') && c.drafts.hold_letter.includes('512345678901'));
  assert.equal(c.drafts.bank_letter, null);
  assert.ok(c.drafts.complaint.includes('my explanation and request') && !c.drafts.complaint.includes('register this complaint'));
  assert.ok(c.playbook.avoid.some(a => a.includes('unfreeze agent')));
});

test('every attack pattern a citizen may meet leads to a checklist', () => {
  const organised = new Set(matrix.patterns.filter(p => ['ML', 'TX', 'DR', 'IN'].includes(p.crime)).map(p => p.key));
  const unmapped = matrix.patterns.filter(p => !organised.has(p.key) && suggestType({ patterns: [{ key: p.key }] }) === 'other').map(p => p.key);
  // These are crimes of insiders and companies. A help desk takes them case by case.
  assert.deepEqual(unmapped.filter(k => !['books-fraud', 'bank-capture', 'trade-finance', 'wilful-default', 'invoice-finance', 'relief-fraud', 'counterfeit'].includes(k)), []);
});
