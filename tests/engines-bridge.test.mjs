// The bridge to the Python engines: only this computer is asked, and the desk gets the short of the report.
import test from 'node:test';
import assert from 'node:assert/strict';
import { enginesUrl, brief } from '../lib/engines.js';

test('the engines are asked on this computer only', () => {
  for (const u of ['http://127.0.0.1:8140', 'http://localhost:8140', 'http://[::1]:8140']) assert.equal(enginesUrl({ ENGINES_URL: u }), new URL(u).origin);
  for (const u of ['https://engines.example.com', 'http://engines.example.com', 'http://127.0.0.1.example.com', 'file:///etc/passwd', 'not a url']) assert.equal(enginesUrl({ ENGINES_URL: u }), null, u);
  assert.equal(enginesUrl({ ENGINES_PORT: '8141' }), 'http://127.0.0.1:8141');
});

const REPORT = {
  id: 7, made: '2026-12-27T10:00:00', seconds: 1.2, live: false, level: 2, lead: 'Two engines found something.',
  counts: { engines: 93, ran: 2, findings: 2 }, ai: { ready: false, model: null, why: 'No AI answered.', check_judged: 0, check_left: 0 },
  mode: { name: 'balanced', say: 'Balanced: the chief picks the team.' }, stop: { code: 'SOURCES_EXHAUSTED', say: 'Everything in the material was looked at.' },
  plan: { chief: 'Chief Intelligence AI Manager', objective: 'Find out where the money went.', policy: { decision: 'allow', why: '', limits: ['No public source is asked.'] }, departments: [{ name: 'Money and companies', manager: 'Financial Intelligence Manager', teams: [{ name: 'Payments', lead: 'Payment Trail Lead', staff: [{ no: 28, code: 'FININT', why: 'there is a bank statement' }, { no: 30, code: 'PAYMENT', why: 'there is a UPI ID' }] }] }], stayed: [{ no: 50, code: 'ENVINT', needs: 'Add a reading.' }] },
  handovers: [{ from: 'DNS', to: 'IP', what: '1.2.3.4', because: 'F1', found: ['F2'] }],
  jarvis: [{ question: 'What is established?', answer: 'The money went to one UPI ID.', facts: ['F1'] }],
  next: [{ what: 'Call 1930', why: 'Money can be held only while it is still there.', score: 9 }],
  review: ['Signs of fraud are not a verdict.'], supervisors: { quality: ['2 of 2 findings carry their own proof.'], rules: ['Nothing left this computer.'], share: 1 },
  independence: [{ a: 'S0', b: 'E1', state: 'independent', why: 'the person who told it and the bank' }],
  graph: { nodes: [], edges: [], left_out: 0 }, timeline: { events: [], left_out: 0, taken_in: '2026-12-27T10:00:00' },
  replay: { version: '1.1.0', python: '3.13.0', mode: 'balanced', result_sha256: 'a'.repeat(64), story_sha256: 'b'.repeat(64), lookups: [] },
  summary: [], top: ['F1'], choices: [], keys: [{ value: 'cbi.verify@ybl', kind: 'upi', engines: ['PAYMENT'], why: ['Rs 65,000 went there.'] }], needs: ['Add the statement.'],
  sources: [{ id: 'E1', name: 'statement.csv' }], exports: {}, limits: 'Written by software.',
  findings: [{ id: 'F1', engine: 'PAYMENT', no: 30, text: 'Rs 65,000 went to cbi.verify@ybl.', grade: 'confirmed', type: 'fact', state: 'supported', level: 2, quote: 'cbi.verify@ybl', source: 'E1', by: 'code', via: '', dispute: false, ai: null, checks: [{ ok: true, what: 'The quoted words stand in the source' }] }]
};

test('the desk gets the task, the team, JARVIS and the next steps, and no raw material', () => {
  const b = brief(REPORT);
  assert.equal(b.objective, 'Find out where the money went.');
  assert.equal(b.team.staff, 2);
  assert.equal(b.team.chief, 'Chief Intelligence AI Manager');
  assert.equal(b.team.stayed, 1);
  assert.deepEqual(b.team.handovers, ['DNS gave 1.2.3.4 to IP']);
  assert.equal(b.jarvis[0].answer, 'The money went to one UPI ID.');
  assert.equal(b.next[0].what, 'Call 1930');
  assert.deepEqual(b.review, ['Signs of fraud are not a verdict.']);
  assert.equal(b.top[0].type, 'fact');
  assert.equal(b.top[0].source, 'statement.csv');
  assert.match(b.page, /^http:\/\/127\.0\.0\.1:\d+\/#run=7$/);
  assert.equal(b.graph, undefined, 'the picture and the whole report stay with the engines');
  assert.equal(b.findings, undefined);
});

test('the desk gets the time of a run step by step, and the name of a signed-in person', async () => {
  const { asHeader } = await import('../lib/engines.js');
  const b = brief({ ...REPORT, timing: { seconds: 1.2, steps: [{ what: 'The employees at work', seconds: 0.9 }, { what: 'Writing the report', seconds: 0.3 }], slowest: [{ no: 30, code: 'PAYMENT', ms: 410 }], tools: [] }, outside: { asked: [{ tool: 'Shodan', questions: 2, by: 'IP', ms: 300 }], skipped: [], kept_back: ['phone'] } });
  assert.deepEqual(b.timing, { steps: [{ what: 'The employees at work', seconds: 0.9 }, { what: 'Writing the report', seconds: 0.3 }], slowest: [{ code: 'PAYMENT', ms: 410 }] });
  assert.deepEqual(b.outside, { asked: [{ tool: 'Shodan', questions: 2, by: 'IP' }], kept_back: true });
  assert.ok(b.board.endsWith('/board#run=7'));
  assert.equal(brief(REPORT).timing, null);               // a report kept by an older version has no times
  assert.deepEqual(asHeader({ id: 'p1', name: 'आशा Rao', role: 'investigator' }), { 'x-engines-as': `${encodeURIComponent('आशा Rao')}|investigator` });
  assert.deepEqual(asHeader({ id: null, name: 'Owner', role: 'lead' }), {});      // the owner's token stays the owner
  assert.deepEqual(asHeader({ id: 'p2', name: 'X', role: 'owner' }), {});
});
