// GET /api/search : find techniques by words and filters.
//   q       free text (English, Hinglish or basic Hindi)
//   tactic  TA01 .. TA20        crime  FF, CY, ML ...        tier  up | mid | down
//   ai      1 = only AI-enabled techniques                   scope india | worldwide | new
//   mitre   a MITRE ATT&CK or ATLAS ID such as T1566 or AML.T0051. A parent ID also finds its sub-techniques
//   limit   1 to 100 (default 20)                            offset for paging
import { matrix, rankTechniques, briefTechnique, tacticById } from '../lib/matrix.js';
import { json, fail, handle, methodNotAllowed, limited, clampInt, PUBLIC_READ } from '../lib/http.js';

export default {
  fetch: handle(async (request) => {
    if (request.method !== 'GET') return methodNotAllowed('GET');
    const blocked = limited(request, 'search', 120, 60_000);
    if (blocked) return blocked;
    const p = new URL(request.url).searchParams;
    const q = (p.get('q') || '').trim().slice(0, 200);
    const tactic = (p.get('tactic') || '').toUpperCase(), crime = (p.get('crime') || '').toUpperCase();
    const tier = (p.get('tier') || '').toLowerCase(), scope = (p.get('scope') || '').toLowerCase();
    if (tactic && !tacticById.has(tactic)) return fail(400, 'Unknown tactic. Use TA01 to TA20.');
    if (crime && !matrix.crimes[crime]) return fail(400, `Unknown crime code. Use one of: ${Object.keys(matrix.crimes).join(', ')}.`);
    if (tier && !matrix.tiers[tier]) return fail(400, 'Unknown tier. Use up, mid or down.');
    if (scope && !['india', 'worldwide', 'new'].includes(scope)) return fail(400, 'Unknown scope. Use india, worldwide or new.');
    const mitre = (p.get('mitre') || '').trim().toUpperCase();
    if (mitre && !/^(AML\.)?T\d{4}(\.\d{3})?$/.test(mitre)) return fail(400, 'Give a MITRE ID such as T1566, T1566.002 or AML.T0051.');
    const limit = clampInt(p.get('limit'), 1, 100, 20), offset = clampInt(p.get('offset'), 0, 10000, 0);

    const keep = t => (!tactic || t.tactic === tactic) && (!crime || t.crimes.includes(crime)) && (!tier || t.tier === tier)
      && (p.get('ai') !== '1' || t.ai) && (!scope || (scope === 'new' ? t.is_new : (scope === 'worldwide') === t.worldwide))
      && (!mitre || t.mitre.some(m => m.id === mitre || m.id.startsWith(`${mitre}.`)));
    const rows = q
      ? rankTechniques(q).filter(r => keep(r.technique)).map(r => ({ ...briefTechnique(r.technique), description: r.technique.description, score: Math.round(r.score * 10) / 10 }))
      : matrix.techniques.filter(keep).map(t => ({ ...briefTechnique(t), description: t.description }));
    return json({ query: q, total: rows.length, limit, offset, results: rows.slice(offset, offset + limit) }, 200, PUBLIC_READ);
  })
};
