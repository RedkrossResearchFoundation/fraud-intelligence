// POST /api/identify  {"text": "..."} : the scam checker.
// Rules and the matrix answer first. When they are unsure and an AI model is configured, the AI gives a second opinion.
// With the free local model (Ollama) a visitor may also ask for that opinion on any message: {"text": "...", "ai": true}.
// The text is not stored.
import { analyse, mergeAi } from '../lib/engine.js';
import { aiConfigured, aiProvider, aiReview } from '../lib/ai.js';
import { modelFor } from '../lib/models.js';
import { dbConfigured } from '../lib/db.js';
import { activeRules } from '../lib/store.js';
import { aiAllowed } from '../lib/limits.js';
import { publicMatch, publicMatchOn } from '../lib/intel.js';
import { json, fail, handle, methodNotAllowed, limited, readJson, sameSite } from '../lib/http.js';
import { record } from '../lib/metrics.js';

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
      try {
        const chosen = await modelFor('explain');
        if (!chosen.ready) throw new Error(`the model is not ready (${chosen.how})`);
        result = mergeAi(result, await aiReview(text, result, { model: chosen.name || undefined }), chosen.label);
      }
      catch (err) { console.error('[identify] AI review failed:', err.message); result.ai = { used: false, reason: 'unavailable' }; }
    }
    // Off by default. When on, a visitor learns only that an identifier in their own message was confirmed by a reviewer here.
    if (publicMatchOn() && dbConfigured()) { try { const known = await publicMatch(text); if (known.length) result.known = known; } catch (err) { console.error('[identify] watchlist unavailable', err.message); } }
    await record('scam_check.completed', 1, { risk: result.risk.level, ai: String(Boolean(result.ai.used)) });
    await record('scam_check.duration_ms', performance.now() - started, { ai: String(Boolean(result.ai.used)) });
    return json(result);
  })
};
