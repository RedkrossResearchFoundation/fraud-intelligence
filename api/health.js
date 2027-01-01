// GET /api/health : what is switched on. Useful after a deploy, for the admin page and for the case desk.
// GET /api/meta   : the lists a client needs to build filters (tactics, crime types, tiers, pattern names). vercel.json sends it here as ?view=meta,
//                   because the hosting's free plan allows twelve functions.
import { matrix } from '../lib/matrix.js';
import { json, handle, methodNotAllowed, PUBLIC_READ } from '../lib/http.js';
import { dbConfigured } from '../lib/db.js';
import { aiConfigured, aiProvider, aiModel, aiIsLocal, ollamaStatus } from '../lib/ai.js';
import { modelFor } from '../lib/models.js';
import { ENGINE_VERSION } from '../lib/engine.js';

const lists = () => ({
  counts: matrix.counts, tiers: matrix.tiers, tactics: matrix.tactics,
  crimes: Object.entries(matrix.crimes).map(([code, name]) => ({ code, name })),
  patterns: matrix.patterns.map(p => ({ key: p.key, name: p.name, crime: p.crime })),
  solves: matrix.solves.map(s => ({ id: s.id, title: s.title, group_name: s.group_name }))
});

export default {
  fetch: handle(async (request) => {
    if (request.method !== 'GET') return methodNotAllowed('GET');
    const url = new URL(request.url);
    if (url.searchParams.get('view') === 'meta' || url.pathname.endsWith('/meta')) return json(lists(), 200, PUBLIC_READ);
    const provider = aiProvider();
    const ai = { provider, model: aiModel(), local: aiIsLocal(), ready: provider === 'gateway' };
    if (provider === 'ollama') {
      const status = await ollamaStatus();
      ai.ready = status.reachable && status.model_ready;
      ai.reachable = status.reachable;
      ai.model_ready = status.model_ready;
      const now = await modelFor('explain');                 // the model that would answer right now, chosen by a person or by "auto"
      if (now.ready) { ai.model = now.label; ai.ready = ai.model_ready = true; }
    }
    return json({
      ok: true, engine: ENGINE_VERSION, counts: matrix.counts,
      features: { database: dbConfigured(), admin: (process.env.ADMIN_TOKEN || '').length >= 24, ai: aiConfigured() },
      ai
    });
  })
};
