// GET /api/studies            : the case studies, in brief. Filters: q (words), region india|worldwide, status C P T S O U
// GET /api/studies?key=cosmos : one case in full, with the techniques linked to it
import { matrix, studyByKey, briefStudy, briefTechnique, techniquesOfStudy } from '../lib/matrix.js';
import { json, fail, handle, methodNotAllowed, limited, PUBLIC_READ } from '../lib/http.js';

export default {
  fetch: handle(async (request) => {
    if (request.method !== 'GET') return methodNotAllowed('GET');
    const blocked = limited(request, 'studies', 120, 60_000);
    if (blocked) return blocked;
    const p = new URL(request.url).searchParams;
    const key = (p.get('key') || '').trim().toLowerCase();
    if (key) {
      const s = studyByKey(key);
      if (!s) return fail(404, 'No case study has that key.');
      return json({ ...s, techniques: techniquesOfStudy.get(key).map(t => ({ ...briefTechnique(t), relation: t.study.cases[0] === key ? t.study.relation : 'see_also', note: t.study.cases[0] === key ? t.study.note : null })) }, 200, PUBLIC_READ);
    }
    const q = (p.get('q') || '').trim().toLowerCase().slice(0, 100), region = (p.get('region') || '').toLowerCase(), status = (p.get('status') || '').toUpperCase();
    if (region && !['india', 'worldwide'].includes(region)) return fail(400, 'Unknown region. Use india or worldwide.');
    if (status && !/^[CPTSOU]$/.test(status)) return fail(400, 'Unknown status. Use C, P, T, S, O or U.');
    const rows = Object.values(matrix.studies).filter(s => (!region || s.region.toLowerCase() === region) && (!status || s.status === status)
      && (!q || [s.title, s.year, s.place, s.happened, s.noticed, ...s.investigation, s.result].join(' ').toLowerCase().includes(q)));
    return json({ total: rows.length, studies: rows.map(s => ({ ...briefStudy(s), result: s.result, techniques: techniquesOfStudy.get(s.key).length })) }, 200, PUBLIC_READ);
  })
};
