// The case desk. Admin only (Authorization: Bearer <ADMIN_TOKEN>).
// GET    /api/admin/cases?status=open&q=words&limit=25&offset=0   list
// GET    /api/admin/cases?id=...                                    one case with its playbook, matching cases and drafts
// POST   /api/admin/cases   {"narrative": "...", "title", "complainant": {name, contact, place}, "incident_at", "channel", "amount_lost", "case_type"}
// PATCH  /api/admin/cases   {"id": "...", ...}  any of: status, case_type, title, incident_at, amount_lost, channel, complainant,
//                                                checklist: {"f1": true}, note: "text", narrative: "corrected text", action: "ai"
// DELETE /api/admin/cases?id=...
import { cleanCase, createCase, getCase, listCases, updateCase, reviseNarrative, addAiNotes, deleteCase, CASE_STATUSES, caseAiAllowed } from '../../lib/cases.js';
import { CASE_TYPES } from '../../lib/playbooks.js';
import { CHANNELS } from '../../lib/store.js';
import { json, handle, methodNotAllowed, adminCheck, readJson, clampInt, limited } from '../../lib/http.js';

export default {
  fetch: handle(async (request) => {
    const denied = await adminCheck(request);
    if (denied) return denied;
    const blocked = limited(request, 'cases', 240, 60_000);
    if (blocked) return blocked;
    const p = new URL(request.url).searchParams;

    if (request.method === 'GET') {
      if (p.get('id')) return json({ case: await getCase(p.get('id')) }, 200, { 'cache-control': 'no-store' });
      const list = await listCases({ status: p.get('status') || undefined, q: p.get('q') || undefined, limit: clampInt(p.get('limit'), 1, 100, 25), offset: clampInt(p.get('offset'), 0, 100000, 0) });
      return json({ ...list, options: { statuses: CASE_STATUSES, types: CASE_TYPES, channels: CHANNELS }, ai: caseAiAllowed() }, 200, { 'cache-control': 'no-store' });
    }
    if (request.method === 'POST') {
      const body = await readJson(request, 64 * 1024);
      return json({ case: await createCase(cleanCase(body)) }, 201);
    }
    if (request.method === 'PATCH') {
      const body = await readJson(request, 64 * 1024);
      if (body.action === 'ai') return json({ case: await addAiNotes(body.id) });
      if (typeof body.narrative === 'string') return json({ case: await reviseNarrative(body.id, body.narrative) });
      const { id, action, narrative, ...changes } = body;
      return json({ case: await updateCase(id, changes) });
    }
    if (request.method === 'DELETE') {
      await deleteCase(p.get('id'));
      return json({ deleted: true });
    }
    return methodNotAllowed('GET, POST, PATCH, DELETE');
  })
};
