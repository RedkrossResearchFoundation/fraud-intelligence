// Admin only (Authorization: Bearer <ADMIN_TOKEN>).
// GET    /api/admin/reports?status=new&limit=25&offset=0
// PATCH  /api/admin/reports   {"id": "...", "status": "reviewed", "admin_note": "..."}
// DELETE /api/admin/reports?id=...   (removes a report for good, for example on the reporter's request)
import { listReports, updateReport, deleteReport } from '../../lib/store.js';
import { json, handle, methodNotAllowed, adminCheck, readJson, clampInt } from '../../lib/http.js';

export default {
  fetch: handle(async (request) => {
    const denied = adminCheck(request);
    if (denied) return denied;
    const p = new URL(request.url).searchParams;
    if (request.method === 'GET') {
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
