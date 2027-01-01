// Admin only (Authorization: Bearer <ADMIN_TOKEN>).
// GET    /api/admin/reports?status=new&limit=25&offset=0
// GET    /api/admin/reports?view=summary   (counts by status, channel and matched pattern)
// PATCH  /api/admin/reports   {"id": "...", "status": "reviewed", "admin_note": "..."}
// DELETE /api/admin/reports?id=...   (removes a report for good, for example on the reporter's request)
// /api/admin/rules and /api/admin/people are answered here too (view=rules, view=people): see lib/rules-api.js and lib/people-api.js
import { listReports, updateReport, deleteReport, summary } from '../../lib/store.js';
import { rulesApi } from '../../lib/rules-api.js';
import { peopleApi } from '../../lib/people-api.js';
import { json, handle, methodNotAllowed, adminCheck, readJson, clampInt } from '../../lib/http.js';

export default {
  fetch: handle(async (request) => {
    const denied = await adminCheck(request);
    if (denied) return denied;
    const url = new URL(request.url), p = url.searchParams;
    if (p.get('view') === 'rules' || url.pathname.endsWith('/rules')) return rulesApi(request);
    if (p.get('view') === 'people' || url.pathname.endsWith('/people')) return peopleApi(request);
    if (request.method === 'GET') {
      if (p.get('view') === 'summary') return json(await summary());
      return json(await listReports({ status: p.get('status') || undefined, limit: clampInt(p.get('limit'), 1, 100, 25), offset: clampInt(p.get('offset'), 0, 100000, 0) }));
    }
    if (request.method === 'PATCH') {
      const body = await readJson(request, 8 * 1024);
      return json({ report: await updateReport(body.id, { status: body.status, admin_note: body.admin_note }) });
    }
    if (request.method === 'DELETE') {
      await deleteReport(p.get('id'));
      return json({ deleted: true });
    }
    return methodNotAllowed('GET, PATCH, DELETE');
  })
};
