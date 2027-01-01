// GET /api/patterns          : all attack patterns, in brief
// GET /api/patterns?key=...  : one pattern with its ordered steps
import { matrix, patternByKey, fullPattern } from '../lib/matrix.js';
import { json, fail, handle, methodNotAllowed, PUBLIC_READ } from '../lib/http.js';

export default {
  fetch: handle(async (request) => {
    if (request.method !== 'GET') return methodNotAllowed('GET');
    const key = (new URL(request.url).searchParams.get('key') || '').trim().toLowerCase();
    if (key) {
      const p = patternByKey.get(key);
      return p ? json(fullPattern(p), 200, PUBLIC_READ) : fail(404, 'No attack pattern has that key.');
    }
    return json({
      total: matrix.patterns.length,
      patterns: matrix.patterns.map(p => ({ key: p.key, name: p.name, crime: p.crime, crime_name: matrix.crimes[p.crime], description: p.description, steps: p.steps.length }))
    }, 200, PUBLIC_READ);
  })
};
