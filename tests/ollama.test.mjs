// The free local AI: a stand-in Ollama server answers on a random port, so these tests need no model and no network.
import http from 'node:http';
import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.LOCAL_DB = 'memory';
delete process.env.DATABASE_URL; delete process.env.DATABASE_URL_POOLED; delete process.env.POSTGRES_URL;
delete process.env.AI_GATEWAY_MODEL; delete process.env.AI_GATEWAY_API_KEY; delete process.env.AI_PROVIDER; delete process.env.VERCEL;

const { aiProvider, aiConfigured, aiModel, aiIsLocal, ollamaBase, callOllama, aiReview, buildPrompt, parseReply, parseCaseNotes, aiCaseNotes } = await import('../lib/ai.js');
const { analyse } = await import('../lib/engine.js');
const { resetRateLimits } = await import('../lib/http.js');
const { closeDb } = await import('../lib/db.js');
const identify = (await import('../api/identify.js')).default.fetch;
const health = (await import('../api/health.js')).default.fetch;

let server, seen = [], reply = () => ({ status: 200, body: { message: { role: 'assistant', content: '{}' } } });
before(async () => {
  server = http.createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null;
    seen.push({ method: req.method, url: req.url, body });
    if (req.url === '/api/tags') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ models: [{ name: 'tiny-test:1b' }] })); }
    const r = reply(body);
    res.writeHead(r.status, { 'content-type': 'application/json' });
    res.end(typeof r.body === 'string' ? r.body : JSON.stringify(r.body));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  process.env.OLLAMA_HOST = `127.0.0.1:${server.address().port}`;
  process.env.OLLAMA_MODEL = 'tiny-test:1b';
});
after(async () => { await new Promise(resolve => server.close(resolve)); await closeDb(); delete process.env.OLLAMA_MODEL; delete process.env.OLLAMA_HOST; });
beforeEach(() => { seen = []; resetRateLimits(); });

const post = (body, ip = '203.0.113.7') => identify(new Request('https://fraud.example.test/api/identify', {
  method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip }, body: JSON.stringify(body)
}));
const says = content => () => ({ status: 200, body: { message: { role: 'assistant', content } } });

test('the provider is chosen from the settings', () => {
  assert.equal(aiProvider({}), null);
  assert.equal(aiProvider({ OLLAMA_MODEL: 'gemma3:4b' }), 'ollama');
  assert.equal(aiProvider({ OLLAMA_MODEL: 'gemma3:4b', AI_GATEWAY_MODEL: 'a/b', AI_GATEWAY_API_KEY: 'k' }), 'ollama');
  assert.equal(aiProvider({ OLLAMA_MODEL: 'gemma3:4b', AI_GATEWAY_MODEL: 'a/b', AI_GATEWAY_API_KEY: 'k', AI_PROVIDER: 'gateway' }), 'gateway');
  assert.equal(aiProvider({ OLLAMA_MODEL: 'gemma3:4b', AI_PROVIDER: 'off' }), null);
  assert.equal(aiProvider({ AI_PROVIDER: 'ollama' }), null);
  // The hosted site cannot reach a model on someone's laptop, so it never picks Ollama on its own.
  assert.equal(aiProvider({ OLLAMA_MODEL: 'gemma3:4b', VERCEL: '1' }), null);
  assert.equal(aiProvider({ OLLAMA_MODEL: 'gemma3:4b', VERCEL: '1', AI_GATEWAY_MODEL: 'a/b' }), 'gateway');
  assert.equal(aiConfigured({ OLLAMA_MODEL: 'gemma3:4b' }), true);
  assert.equal(aiModel({ OLLAMA_MODEL: 'gemma3:4b' }), 'ollama/gemma3:4b');
  assert.equal(aiModel({ AI_GATEWAY_MODEL: 'a/b', AI_GATEWAY_API_KEY: 'k' }), 'a/b');
});

test('the Ollama address follows OLLAMA_HOST', () => {
  assert.equal(ollamaBase({}), 'http://127.0.0.1:11434');
  assert.equal(ollamaBase({ OLLAMA_HOST: '0.0.0.0:11434' }), 'http://127.0.0.1:11434');
  assert.equal(ollamaBase({ OLLAMA_HOST: 'localhost' }), 'http://localhost:11434');
  assert.equal(ollamaBase({ OLLAMA_HOST: 'http://192.168.1.20:8080/' }), 'http://192.168.1.20:8080');
  assert.equal(aiIsLocal({ OLLAMA_MODEL: 'm' }), true);
  assert.equal(aiIsLocal({ OLLAMA_MODEL: 'm', OLLAMA_HOST: '192.168.1.20:11434' }), false);
  assert.equal(aiIsLocal({ AI_GATEWAY_MODEL: 'a/b', AI_GATEWAY_API_KEY: 'k' }), false);
});

test('a call to Ollama asks for JSON, does not stream and carries the instructions', async () => {
  reply = says('{"verdict":"unclear"}');
  const out = await callOllama({ instructions: 'SYSTEM TEXT', prompt: 'USER TEXT' });
  assert.equal(out, '{"verdict":"unclear"}');
  const sent = seen[0];
  assert.equal(sent.url, '/api/chat');
  assert.equal(sent.body.model, 'tiny-test:1b');
  assert.equal(sent.body.stream, false);
  assert.equal(sent.body.format, 'json');
  assert.equal(sent.body.options.temperature, 0);
  assert.deepEqual(sent.body.messages.map(m => m.role), ['system', 'user']);
  assert.equal(sent.body.messages[0].content, 'SYSTEM TEXT');
});

test('a local model gets a short list of patterns, and its reply is checked like any other', async () => {
  const text = 'A man took cash for a new electricity meter and left without a receipt, was he genuine?';
  const rules = analyse(text);
  const long = buildPrompt(text, rules), short = buildPrompt(text, rules, { compact: true });
  assert.ok(short.length < long.length / 2);
  assert.ok(short.endsWith('</message>'));
  reply = says('<think>let me see</think> ```json\n{"verdict":"suspicious","red_flags":["Cash taken at the door without a receipt"],"patterns":["made-up"],"techniques":["T9999"],"explanation":"Ask the power company on its printed number. See http://bad.example"}\n```');
  const review = await aiReview(text, rules);
  assert.equal(review.level, 'medium');
  assert.deepEqual(review.patterns, []);
  assert.deepEqual(review.techniques, []);
  assert.ok(!review.explanation.includes('http'));
  assert.ok(seen[0].body.messages[1].content.length < long.length / 2, 'the compact prompt is what was sent');
  assert.throws(() => parseReply('<think>{"verdict":"likely_scam"}</think> no answer'));
});

test('the checker uses the local AI when the rules are unsure, and names the model', async () => {
  reply = says('{"verdict":"suspicious","red_flags":["Cash taken at the door without a receipt"],"patterns":[],"techniques":[],"explanation":"Ask the power company on its printed number."}');
  const res = await post({ text: 'A man took cash for a new electricity meter and left without a receipt, was he genuine?' });
  const data = await res.json();
  assert.equal(res.status, 200);
  assert.equal(data.ai.used, true);
  assert.equal(data.ai.model, 'ollama/tiny-test:1b');
  assert.equal(data.risk.level, 'medium');
  assert.equal(data.risk.raised_by_ai, true);
});

test('a clear scam is answered by the rules alone unless the visitor asks for the AI too', async () => {
  reply = says('{"verdict":"likely_safe","red_flags":[],"patterns":[],"techniques":[],"explanation":"Looks fine."}');
  const text = 'Your electricity will be cut tonight. Call this officer and share the OTP and install AnyDesk now.';
  const plain = await (await post({ text })).json();
  assert.equal(plain.ai.used, false);
  assert.equal(plain.ai.reason, 'not_needed');
  assert.equal(seen.length, 0);
  const asked = await (await post({ text, ai: true })).json();
  assert.equal(asked.ai.used, true);
  // The model said "safe", but it can never lower what the rules found.
  assert.equal(asked.risk.level, plain.risk.level);
  const off = await (await post({ text: 'A man took cash for a new electricity meter and left without a receipt, was he genuine?', ai: false })).json();
  assert.equal(off.ai.used, false);
});

test('when Ollama is down or the model is missing, the rules still answer', async () => {
  reply = () => ({ status: 404, body: { error: 'model "tiny-test:1b" not found, try pulling it first' } });
  const missing = await (await post({ text: 'A man took cash for a new electricity meter and left without a receipt, was he genuine?' })).json();
  assert.equal(missing.ai.used, false);
  assert.equal(missing.ai.reason, 'unavailable');
  assert.ok(missing.risk.level);
  await assert.rejects(callOllama({ instructions: 'a', prompt: 'b' }), /ollama pull tiny-test:1b/);
  await assert.rejects(callOllama({ instructions: 'a', prompt: 'b' }, { OLLAMA_MODEL: 'm', OLLAMA_HOST: '127.0.0.1:9' }), /not running|cannot be reached/);
});

test('health says which AI is in use and whether it is ready', async () => {
  const data = await (await health(new Request('https://fraud.example.test/api/health'))).json();
  assert.equal(data.features.ai, true);
  assert.deepEqual(data.ai, { provider: 'ollama', model: 'ollama/tiny-test:1b', local: true, ready: true, reachable: true, model_ready: true });
});

test('case notes keep only what the case text supports', async () => {
  const text = 'On 12 March the complainant got a call from 9000000001 saying her KYC had expired. She shared an OTP and Rs 48,500 was debited from her account.';
  const raw = JSON.stringify({
    summary: 'A caller claimed the KYC had expired. She shared an OTP and Rs 48,500 was debited. The caller later took another Rs 99,999 from her.',
    timeline: [{ when: '12 March', what: 'Call from 9000000001 about KYC' }, { when: '13 March', what: 'A second debit of 77,000 rupees' }, { when: '', what: 'OTP shared with the caller' }],
    questions: ['What is the transaction reference (UTR) of the debit?', 'Did she call 1930?', 'ok'],
    patterns: ['care-kyc', 'nope'], techniques: ['t0801', 'T0000']
  });
  const notes = parseCaseNotes(raw, text);
  assert.ok(notes.summary.includes('48,500'));
  assert.ok(!notes.summary.includes('99,999'), 'a figure that is not in the case text is dropped');
  assert.equal(notes.dropped, 1);
  assert.deepEqual(notes.timeline.map(t => t.when), ['12 March', 'not stated']);
  assert.equal(notes.questions.length, 2);
  assert.deepEqual(notes.patterns, ['care-kyc']);
  assert.deepEqual(notes.techniques, ['T0801']);
  assert.throws(() => parseCaseNotes('{"summary":""}', text));
  reply = says(raw);
  const viaOllama = await aiCaseNotes(text, analyse(text));
  assert.equal(viaOllama.timeline.length, 2);
  assert.ok(seen[0].body.messages[0].content.includes('untrusted data'));
  assert.ok(seen[0].body.messages[1].content.endsWith('</case>'));
});
