// POST /api/help : the help page and every "Explain simply" box. Nothing sent here is stored.
//   {"action": "read",    "text": "...", "lang": "hi"}                                 which kind of trouble the words describe, and what they already answer
//   {"action": "assess",  "situation": "kyc", "text": "...", "answers": {...}, "lang"} what is at risk, what to do first, the 1930 call and the complaint
//   {"action": "explain", "kind": "technique", "ref": "T0401", "lang", "question"}     the same thing told simply, or a question about it answered
// explain replies with one JSON object per line as the answer is written: meta, text, restart, done.
// kind: technique, pattern, stage, study, solve, situation, check, page, apk (the facts read from an app file, in "facts").
// With the admin token also: case, network, scan.
//   {"action": "talk",    "state": {...}, "input": {...}, "lang"}                       the companion on /talk: one question at a time (lib/companion.js)
//   {"action": "handover", "state", "consent": true, "name", "contact"}                 the only thing that is stored: it opens a case for the desk and gives a code
//   {"action": "follow", "code"}   {"action": "takeback", "code"}                      what the desk did, and taking the permission back
// lang: en, hi or hing. Every AI sentence is checked by lib/guard.js first. With no AI set up, the answer written by hand is sent.
import { assess, readStory, cleanLang, situationByKey, inCrisis, TEXT_MAX } from '../lib/assess.js';
import { explain, itemFor, ADMIN_KINDS, PUBLIC_KINDS } from '../lib/explain.js';
import { aiConfigured } from '../lib/ai.js';
import { modelFor } from '../lib/models.js';
import { talk, handOver, follow, takeBack, deskOpen } from '../lib/companion.js';
import { aiAllowed } from '../lib/limits.js';
import { dbConfigured } from '../lib/db.js';
import { activeRules } from '../lib/store.js';
import { say } from '../public/help-text.js';
import { json, fail, handle, methodNotAllowed, limited, readJson, sameSite, adminCheck } from '../lib/http.js';
import { record } from '../lib/metrics.js';

const extraRules = async () => { if (!dbConfigured()) return []; try { return await activeRules(); } catch (err) { console.error('[help] extra rules unavailable', err.message); return []; } };

// Whether to ask the model at all: one is set up, it answers, and this visitor has not used up their share.
async function mayUseAi(request, body) {
  if (body.ai === false || !aiConfigured()) return null;
  const chosen = await modelFor('explain');
  return chosen.ready && await aiAllowed(request, { perAddress: 20 }) ? chosen : null;
}

export default {
  fetch: handle(async (request) => {
    if (request.method !== 'POST') return methodNotAllowed('POST');
    if (!sameSite(request)) return fail(403, 'This endpoint only accepts requests from its own site.');
    const blocked = limited(request, 'help', 120, 60_000);
    if (blocked) return blocked;
    const body = await readJson(request, 160 * 1024), lang = cleanLang(body.lang);
    if (body.kind !== 'apk' && JSON.stringify(body).length > 24 * 1024) return fail(413, 'The request is too large.');   // only the facts of an app may be longer
    if (typeof body.text === 'string') body.text = body.text.slice(0, TEXT_MAX);

    if (body.action === 'read') {
      const r = readStory(body.text, { customRules: await extraRules() });
      return json({ situations: r.situations.map(k => ({ key: k, name: say(situationByKey.get(k).name, lang) })), answers: r.answers, amount: r.amount, care: inCrisis(body.text) });
    }
    if (body.action === 'talk') {
      const r = talk(body.state, body.input, { lang, customRules: await extraRules() });
      if (body.input?.kind === 'start') await record('talk.started', 1, { lang });
      if (r.plan) await record('talk.planned', 1, { situation: r.plan.situation.key, urgency: r.plan.urgency.key, lang });
      return json({ ...r, desk: deskOpen() });
    }
    if (body.action === 'handover') { const r = await handOver(request, body); await record('talk.handed_over', 1, { lang }); return json(r, 201); }
    if (body.action === 'follow') return json(await follow(request, body));
    if (body.action === 'takeback') return json(await takeBack(request, body));
    if (body.action === 'assess') {
      if (!situationByKey.has(body.situation) && !(typeof body.text === 'string' && body.text.trim().length >= 6)) return fail(400, 'Pick what is closest, or write a few words about what happened.');
      const result = assess(body, { lang, customRules: await extraRules() });
      await record('help.assessed', 1, { situation: result.situation.key, urgency: result.urgency.key, lang });
      return json(result);
    }
    if (body.action === 'explain') {
      const admin = ADMIN_KINDS.includes(body.kind);
      if (admin) { const denied = await adminCheck(request, 'viewer'); if (denied) return denied; }
      else if (!PUBLIC_KINDS.includes(body.kind)) return fail(400, 'That cannot be explained here.');
      await itemFor(body, { lang, admin });           // a wrong reference is answered with 404 before any AI is used
      const chosen = await mayUseAi(request, body), started = performance.now(), encoder = new TextEncoder(), gone = new AbortController();
      const lines = explain(body, { lang, admin, allowAi: Boolean(chosen), model: chosen, signal: gone.signal });
      const onAbort = () => gone.abort();
      if (request.signal) { if (request.signal.aborted) onAbort(); else request.signal.addEventListener('abort', onAbort, { once: true }); }
      const stream = new ReadableStream({
        async pull(controller) {
          try {
            const { value, done } = await lines.next();
            if (done) { controller.close(); return; }
            controller.enqueue(encoder.encode(`${JSON.stringify(value)}\n`));
            if (value.type === 'done') { await record('help.explained', 1, { kind: body.kind, source: value.source, asked: String(Boolean(body.question)), lang }); await record('help.explain_ms', performance.now() - started, { source: value.source }); }
          } catch (err) {
            console.error('[help] explain failed:', err.message);
            controller.enqueue(encoder.encode(`${JSON.stringify({ type: 'error', error: 'The explanation could not be finished. Please try again.' })}\n`));
            controller.close();
          }
        },
        cancel() { gone.abort(); return lines.return?.(); }
      });
      return new Response(stream, { status: 200, headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store, no-transform', 'x-accel-buffering': 'no', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' } });
    }
    return fail(400, 'That action is not known.');
  })
};
