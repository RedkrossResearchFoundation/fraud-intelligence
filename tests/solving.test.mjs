// The solving plans: 200 kinds of case, each complete, and every technique and pattern leads to at least one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import data from '../data/matrix.js';
import { fullTechnique, fullPattern, techniqueById, patternByKey, solveById } from '../lib/matrix.js';
import { solvingPlans } from '../lib/cases.js';
import { CASE_TYPES } from '../lib/playbooks.js';
import { loadMatrixSource } from '../scripts/build-data.mjs';
import techniqueApi from '../api/technique.js';
import healthApi from '../api/health.js';

const read = f => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');
const get = async path => { const r = await techniqueApi.fetch(new Request(`http://localhost${path}`)); return { status: r.status, data: await r.json() }; };

test('there are 200 plans, all different and complete', () => {
  assert.equal(data.solves.length, 200);
  data.solves.forEach((s, i) => {
    assert.equal(s.id, `S${i + 1}`);
    assert.ok(s.group_name, s.id);
    for (const f of ['title', 'signal', 'first_move', 'honest_explanation', 'proof', 'common_mistake']) assert.ok(s[f] && s[f].length > 12, `${s.id}.${f}`);
    assert.ok(s.collect.length >= 3 && s.tests.length >= 4 && s.report_to.length >= 1 && s.starts_from.length >= 1 && s.starts_from.every(Boolean), s.id);
    assert.ok(!s.related_study || data.studies[s.related_study], s.id);
    assert.doesNotMatch(JSON.stringify(s), /undefined|NaN|[\u2013\u2014]/, s.id);
  });
  for (const f of ['title', 'signal', 'first_move', 'proof', 'common_mistake', 'honest_explanation']) assert.equal(new Set(data.solves.map(s => s[f])).size, 200, `two plans share the same ${f}`);
  assert.equal(new Set(data.solves.flatMap(s => s.tests)).size, data.solves.flatMap(s => s.tests).length, 'two plans share a test');
});

test('most plans are about money, and every area has several', () => {
  const by = {};
  for (const s of data.solves) by[s.group] = (by[s.group] || 0) + 1;
  assert.equal(Object.keys(by).length, 14);
  assert.ok(Object.values(by).every(n => n >= 6));
  assert.ok(200 - by.CYB - by.KYC >= 180);
});

test('every technique and pattern leads to a plan, and every plan is reached', () => {
  const used = new Set();
  for (const x of [...data.techniques, ...data.patterns]) {
    assert.ok(x.solve.length >= 1 && x.solve.length <= 3 && x.solve.every(n => data.solves[n - 1]), x.id || x.key);
    x.solve.forEach(n => used.add(n));
  }
  assert.equal(used.size, 200);
});

test('time limits carry a source, and match what was read in the rules', () => {
  const r = loadMatrixSource().SOLVE_REPORT;
  for (const [c, v] of Object.entries(r)) assert.ok(v.length === 5 && v[1] && new URL(v[4]).protocol === 'https:', c);
  assert.match(r.F[1], /14 days/); assert.match(r.F[2], /21 days/); assert.match(r.C[1], /6 hours/); assert.match(r.R[1], /6 hours/);
  assert.match(r.S[1], /7 working days/); assert.match(r.L[1], /45 days/); assert.match(r.K[2], /15 days/);
});

test('lookups carry the plans', async () => {
  assert.equal(fullTechnique(techniqueById.get('T0401')).how_to_solve[0].id, 'S1');
  assert.equal(fullPattern(patternByKey.get('payout-api')).how_to_solve[0].id, 'S52');
  assert.equal(solveById('s200').id, 'S200');
  assert.equal(solveById('S0'), null); assert.equal(solveById('S201'), null); assert.equal(solveById('constructor'), null);
  const one = await get('/api/technique?solve=S1');
  assert.ok(one.data.techniques.some(t => t.id === 'T0401') && one.data.tests.length >= 4);
  assert.equal((await get('/api/technique?solve=S999')).status, 404);
  const meta = await (await healthApi.fetch(new Request('http://localhost/api/health?view=meta'))).json();
  assert.equal(meta.solves.length, 200);
});

test('the case desk offers a plan for every kind of case', () => {
  for (const type of Object.keys(CASE_TYPES)) assert.equal(solvingPlans({ case_type: type, analysis: { patterns: [] } }).length, 1, type);
  assert.deepEqual(solvingPlans({ case_type: 'other', analysis: { patterns: [{ key: 'digital-arrest' }, { key: 'gone' }] } }).map(s => s.id), ['S1']);
});

test('the matrix has exactly one solving button, and the page it opens has its data', () => {
  const matrix = read('index.html'), page = read('solve.html');
  assert.equal((matrix.match(/>How to solve this<\/a>/g) || []).length, 1);
  assert.equal((matrix.match(/id="solveBtn"/g) || []).length, 1);
  assert.ok(matrix.includes('<script src="solving.js">'));
  for (const f of ['ttps', 'attacks', 'context', 'casestudies', 'solving', 'solve']) assert.ok(page.includes(`<script src="${f}.js">`), f);
  assert.ok(page.includes('200 kinds of case'));
  assert.ok(JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')).headers.some(h => h.source === '/solve'));
});
