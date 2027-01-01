// GET /api/technique?id=T0301 : one technique in full, with variants, references, its case study and its solving plans.
// GET /api/technique?solve=S17 : one solving plan. The list of plans is in /api/meta.
import { matrix, techniqueById, fullTechnique, solveById } from '../lib/matrix.js';
import { json, fail, handle, methodNotAllowed, PUBLIC_READ } from '../lib/http.js';

export default {
  fetch: handle(async (request) => {
    if (request.method !== 'GET') return methodNotAllowed('GET');
    const params = new URL(request.url).searchParams;
    if (params.has('solve')) {
      const s = solveById(params.get('solve'));
      if (!s) return fail(404, `No solving plan has that number. Use S1 to S${matrix.solves.length}.`);
      return json({ ...s, techniques: matrix.techniques.filter(t => t.solve.includes(Number(s.id.slice(1)))).map(t => ({ id: t.id, name: t.name })) }, 200, PUBLIC_READ);
    }
    let id = (params.get('id') || '').trim().toUpperCase();
    if (/^\d{4}$/.test(id)) id = `T${id}`;
    if (!/^T\d{4}$/.test(id)) return fail(400, 'Give a technique ID such as T0301.');
    const t = techniqueById.get(id);
    return t ? json(fullTechnique(t), 200, PUBLIC_READ) : fail(404, 'No technique has that ID.');
  })
};
