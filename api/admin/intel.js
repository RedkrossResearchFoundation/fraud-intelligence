// The intelligence desk. Admin only (Authorization: Bearer <ADMIN_TOKEN>).
// GET  /api/admin/intel                          counts, alerts, networks and trends
// GET  /api/admin/intel?view=network&id=...      one network, with its brief
// GET  /api/admin/intel?view=log                 the last 50 changes, imports and exports
// GET  /api/admin/intel?view=export&format=csv|stix&which=confirmed|all
// POST /api/admin/intel  {"action": "lookup", "text": "..."}           a number, a list or a whole message
//                        {"action": "list", "kind", "status", "q", "repeat", "limit", "offset"}
//                        {"action": "save", "kind", "value", "status": "watch|confirmed|cleared", "note", "source_grade", "info_grade", "tags"}
//                        {"action": "remove", "kind", "value"}
//                        {"action": "import", "source", "source_grade", "text", "commit": false}
//                        {"action": "role", "case_id", "kind", "value", "role": "other|complainant|ignore"}
//                        {"action": "dismiss", "key"}
// Identifiers are always sent in the body, never in the address, so they do not end up in server logs or browser history.
import { overview, getNetwork, lookup, listMarks, saveMark, removeMark, importList, setRole, dismiss, exportCsv, exportStix, recentLog, INTEL_STATUSES, SOURCE_GRADES, INFO_GRADES, KIND_NAMES } from '../../lib/intel.js';
import { json, fail, handle, methodNotAllowed, adminCheck, requireRole, readJson, clampInt, limited } from '../../lib/http.js';

const file = (body, type, name) => new Response(body, { status: 200, headers: { 'content-type': type, 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });

export default {
  fetch: handle(async (request) => {
    const denied = await adminCheck(request, 'viewer');
    if (denied) return denied;
    const blocked = limited(request, 'intel', 240, 60_000);
    if (blocked) return blocked;

    if (request.method === 'GET') {
      const p = new URL(request.url).searchParams, view = p.get('view');
      if (view === 'network') return json({ network: await getNetwork(p.get('id')) });
      if (view === 'log') return json({ log: await recentLog() });
      if (view === 'export') {
        const which = p.get('which') === 'all' ? 'all' : 'confirmed', day = new Date().toISOString().slice(0, 10);
        if (p.get('format') === 'stix') return file(JSON.stringify(await exportStix(which), null, 1), 'application/stix+json;version=2.1', `fraud-indicators-${day}.json`);
        return file('\ufeff' + await exportCsv(which), 'text/csv; charset=utf-8', `fraud-indicators-${day}.csv`);
      }
      return json({ ...(await overview()), options: { statuses: INTEL_STATUSES, source_grades: SOURCE_GRADES, info_grades: INFO_GRADES, kinds: KIND_NAMES } });
    }
    if (request.method === 'POST') {
      const body = await readJson(request, 1024 * 1024);
      if (!['lookup', 'list'].includes(body.action)) { const no = requireRole(request, 'investigator'); if (no) return no; }   // looking things up is reading
      switch (body.action) {
        case 'lookup': return json(await lookup(body.text));
        case 'list': return json(await listMarks({ kind: body.kind, status: body.status, q: body.q, repeat: body.repeat === true, limit: clampInt(body.limit, 1, 200, 50), offset: clampInt(body.offset, 0, 100000, 0) }));
        case 'save': return json({ saved: await saveMark(body) });
        case 'remove': await removeMark(body); return json({ removed: true });
        case 'import': return json(await importList(body));
        case 'role': await setRole(body.case_id, body.kind, body.value, body.role); return json({ saved: true });
        case 'dismiss': await dismiss(body.key); return json({ dismissed: true });
        default: return fail(400, 'That action is not known.');
      }
    }
    return methodNotAllowed('GET, POST');
  })
};
