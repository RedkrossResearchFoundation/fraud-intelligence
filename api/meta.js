// GET /api/meta : the lists a client needs to build filters (tactics, crime types, tiers, pattern names).
import { matrix } from '../lib/matrix.js';
import { json, handle, methodNotAllowed, PUBLIC_READ } from '../lib/http.js';

export default {
  fetch: handle(async (request) => {
    if (request.method !== 'GET') return methodNotAllowed('GET');
    return json({
      counts: matrix.counts, tiers: matrix.tiers, tactics: matrix.tactics,
      crimes: Object.entries(matrix.crimes).map(([code, name]) => ({ code, name })),
      patterns: matrix.patterns.map(p => ({ key: p.key, name: p.name, crime: p.crime })),
      solves: matrix.solves.map(s => ({ id: s.id, title: s.title, group_name: s.group_name }))
    }, 200, PUBLIC_READ);
  })
};
