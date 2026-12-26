// POST /api/reports : a member of the public reports a scam. Stored privately for RedKross reviewers.
// This is research intake, not a police complaint; the page says so and points to 1930 and cybercrime.gov.in.
import { randomUUID } from 'node:crypto';
import { analyse } from '../lib/engine.js';
import { dbConfigured } from '../lib/db.js';
import { cleanReport, createReport, reportsFromAddress, activeRules } from '../lib/store.js';
import { json, fail, handle, methodNotAllowed, limited, readJson, sameSite, ipHash } from '../lib/http.js';
import { record } from '../lib/metrics.js';

export default {
  fetch: handle(async (request) => {
    if (request.method !== 'POST') return methodNotAllowed('POST');
    if (!sameSite(request)) return fail(403, 'This endpoint only accepts requests from its own site.');
    const blocked = limited(request, 'report', 5, 10 * 60_000);
    if (blocked) return blocked;
    if (!dbConfigured()) return fail(503, 'Reports are not switched on yet. If you have lost money, call 1930 or report on cybercrime.gov.in.');

    const body = await readJson(request, 32 * 1024);
    // A hidden field that people never see. Automated form-fillers complete it; those submissions are dropped quietly.
    if (typeof body.website === 'string' && body.website.trim()) return json({ received: true, id: randomUUID() }, 201);

    const clean = cleanReport(body);
    const hash = ipHash(request);
    if (await reportsFromAddress(hash, 60) >= 5) return fail(429, 'You have sent several reports in the last hour. Please try again later.');

    let customRules = [];
    try { customRules = await activeRules(); } catch { /* the built-in rules are enough */ }
    const a = analyse(clean.description, { customRules });
    const analysis = {
      engine: a.meta.engine, risk: a.risk.level, score: a.risk.score, top_pattern: a.patterns[0]?.key || null,
      patterns: a.patterns.map(p => p.key), techniques: a.techniques.map(t => t.id), flags: a.red_flags.map(f => f.id)
    };
    const id = await createReport(clean, { analysis, ipHash: hash });
    await record('scam_report.created', 1, { risk: a.risk.level, channel: clean.channel });
    return json({
      received: true, id,
      check: { risk: a.risk, patterns: a.patterns.map(p => ({ key: p.key, name: p.name })), next_steps: a.next_steps }
    }, 201);
  })
};
