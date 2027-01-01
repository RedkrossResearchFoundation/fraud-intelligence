// Admin only. Extra phrases that sharpen the scam checker without a new deploy. Served by api/admin/reports.js, because the hosting's
// free plan allows twelve functions; vercel.json sends /api/admin/rules there.
// GET    /api/admin/rules
// POST   /api/admin/rules   {"phrase": "...", "label": "...", "weight": 1-10, "pattern_key": "digital-arrest", "technique_ids": ["T0401"]}
// PATCH  /api/admin/rules   {"id": "...", "enabled": false}
// DELETE /api/admin/rules?id=...
import { listRules, cleanRule, createRule, setRuleEnabled, deleteRule } from './store.js';
import { json, fail, methodNotAllowed, readJson } from './http.js';

// The caller has already checked the admin token.
export async function rulesApi(request) {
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
}
