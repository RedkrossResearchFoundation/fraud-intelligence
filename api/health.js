// GET /api/health : what is switched on. Useful after a deploy, for the admin page and for the case desk.
import { matrix } from '../lib/matrix.js';
import { json, handle, methodNotAllowed } from '../lib/http.js';
import { dbConfigured } from '../lib/db.js';
import { aiConfigured, aiProvider, aiModel, aiIsLocal, ollamaStatus } from '../lib/ai.js';
import { ENGINE_VERSION } from '../lib/engine.js';

export default {
  fetch: handle(async (request) => {
    if (request.method !== 'GET') return methodNotAllowed('GET');
    const provider = aiProvider();
    const ai = { provider, model: aiModel(), local: aiIsLocal(), ready: provider === 'gateway' };
    if (provider === 'ollama') {
      const status = await ollamaStatus();
      ai.ready = status.reachable && status.model_ready;
      ai.reachable = status.reachable;
      ai.model_ready = status.model_ready;
    }
    return json({
      ok: true, engine: ENGINE_VERSION, counts: matrix.counts,
      features: { database: dbConfigured(), admin: (process.env.ADMIN_TOKEN || '').length >= 24, ai: aiConfigured() },
      ai
    });
  })
};
