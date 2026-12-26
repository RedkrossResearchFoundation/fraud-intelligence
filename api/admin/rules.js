// Admin only. Extra phrases that sharpen the scam checker without a new deploy.
// GET    /api/admin/rules
// POST   /api/admin/rules   {"phrase": "...", "label": "...", "weight": 1-10, "pattern_key": "digital-arrest", "technique_ids": ["T0401"]}
// PATCH  /api/admin/rules   {"id": "...", "enabled": false}
// DELETE /api/admin/rules?id=...
import { listRules, cleanRule, createRule, setRuleEnabled, deleteRule } from '../../lib/store.js';
import { json, fail, handle, methodNotAllowed, adminCheck, readJson } from '../../lib/http.js';

export default {
  fetch: handle(async (request) => {
    const denied = adminCheck(request);
    if (denied) return denied;
    if (request.method === 'GET') return json({ rules: await listRules() });
    if (request.method === 'POST') {
      const id = await createRule(cleanRule(await readJson(request, 8 * 1024)));
      return json({ created: true, id }, 201);
    }
    if (request.method === 'PATCH') {
      const body = await readJson(request, 2 * 1024);
      if (typeof body.enabled !== 'boolean') return fail(400, 'Send "enabled": true or false.');
      return json({ rule: await setRuleEnabled(body.id, body.enabled) });
    }
    if (request.method === 'DELETE') {
      await deleteRule(new URL(request.url).searchParams.get('id'));
      return json({ deleted: true });
    }
    return methodNotAllowed('GET, POST, PATCH, DELETE');
  })
};
