// POST /api/identify  {"text": "..."} : the scam checker.
// Rules and the matrix answer first. When they are unsure and an AI model is configured, the AI gives a second opinion.
// With the free local model (Ollama) a visitor may also ask for that opinion on any message: {"text": "...", "ai": true}.
// The text is not stored.
import { analyse, mergeAi } from '../lib/engine.js';
import { aiConfigured, aiProvider, aiModel, aiReview } from '../lib/ai.js';
import { dbConfigured } from '../lib/db.js';
import { activeRules, bump } from '../lib/store.js';
import { json, fail, handle, methodNotAllowed, limited, readJson, sameSite, rateLimit, clientIp } from '../lib/http.js';
import { record } from '../lib/metrics.js';

let localDay = '', localCount = 0;

// Caps AI use: a few calls per address, and a daily total (counted in the database when there is one).
// A local model costs nothing per call, so only the per-address limit applies to it.
async function aiAllowed(request) {
  const local = aiProvider() === 'ollama';
  if (!rateLimit(`ai|${clientIp(request)}`, local ? 30 : 6, 10 * 60_000).ok) return false;
  if (local) return true;
  const cap = Math.max(0, Number.parseInt(process.env.AI_DAILY_LIMIT || '200', 10) || 0);
  if (dbConfigured()) { try { return (await bump('ai_calls')) <= cap; } catch { /* fall through to the local count */ } }
  const today = new Date().toISOString().slice(0, 10);
  if (today !== localDay) { localDay = today; localCount = 0; }
  return ++localCount <= cap;
}

export default {
  fetch: handle(async (request) => {
    if (request.method !== 'POST') return methodNotAllowed('POST');
    if (!sameSite(request)) return fail(403, 'This endpoint only accepts requests from its own site.');
    const blocked = limited(request, 'identify', 20, 60_000);
    if (blocked) return blocked;
    const started = performance.now();
    const body = await readJson(request, 24 * 1024);
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (text.length < 10) return fail(400, 'Paste the message, or describe what happened, in at least 10 characters.');

    let customRules = [];
    if (dbConfigured()) { try { customRules = await activeRules(); } catch (err) { console.error('[identify] extra rules unavailable', err.message); } }
    let result = analyse(text, { customRules });

    const asked = body.ai === true && aiProvider() === 'ollama';
    if (!aiConfigured()) result.ai = { used: false, reason: 'not_configured' };
    else if (body.ai === false || (!result.meta.uncertain && !asked)) result.ai = { used: false, reason: 'not_needed' };
    else if (!(await aiAllowed(request))) result.ai = { used: false, reason: 'limit_reached' };
    else {
      try { result = mergeAi(result, await aiReview(text, result), aiModel()); }
      catch (err) { console.error('[identify] AI review failed:', err.message); result.ai = { used: false, reason: 'unavailable' }; }
    }
    await record('scam_check.completed', 1, { risk: result.risk.level, ai: String(Boolean(result.ai.used)) });
    await record('scam_check.duration_ms', performance.now() - started, { ai: String(Boolean(result.ai.used)) });
    return json(result);
  })
};
