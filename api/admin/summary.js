// Admin only. GET /api/admin/summary : counts of reports by status, channel and matched pattern.
import { summary } from '../../lib/store.js';
import { json, handle, methodNotAllowed, adminCheck } from '../../lib/http.js';

export default {
  fetch: handle(async (request) => {
    const denied = adminCheck(request);
    if (denied) return denied;
    if (request.method !== 'GET') return methodNotAllowed('GET');
    return json(await summary());
  })
};
