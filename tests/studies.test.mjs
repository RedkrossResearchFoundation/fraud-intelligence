// The case studies: every technique and pattern has one, every link works inside the data, and the wording rules are kept.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import data from '../data/matrix.js';
import { fullTechnique, fullPattern, techniqueById, techniquesOfStudy, patternByKey } from '../lib/matrix.js';
import { analyse } from '../lib/engine.js';
import { similarStudies } from '../lib/cases.js';
import { CASE_TYPES } from '../lib/playbooks.js';
import studiesApi from '../api/studies.js';

const studies = Object.values(data.studies);
const get = async path => { const r = await studiesApi.fetch(new Request(`http://localhost${path}`)); return { status: r.status, data: await r.json() }; };

test('every technique has a case study with a real case and a note', () => {
  for (const t of data.techniques) {
    assert.ok(t.study, `${t.id} has no case study`);
    assert.ok(t.study.cases.length >= 1 && t.study.cases.every(k => data.studies[k]), `${t.id} points to a case that does not exist`);
    assert.ok(['direct', 'closest'].includes(t.study.relation), t.id);
    const words = t.study.note.split(/\s+/).length;
    assert.ok(words >= 5 && words <= 32 && /[.?]$/.test(t.study.note), `${t.id}: ${t.study.note}`);
    assert.equal(new Set(t.study.cases).size, t.study.cases.length, `${t.id} repeats a case`);
  }
  assert.equal(new Set(data.techniques.map(t => t.study.note)).size, data.techniques.length, 'two techniques share the same note');
});

test('every case is complete: story, detection, at least three steps, result, lesson and a source', () => {
  for (const s of studies) {
    for (const f of ['title', 'year', 'place', 'status_name', 'solved_by', 'happened', 'noticed', 'result', 'lesson']) assert.ok(s[f] && s[f].length > 2, `${s.key}.${f}`);
    assert.ok(s.investigation.length >= 3 && s.investigation.length <= 6, s.key);
    assert.ok(s.sources.length >= 1, `${s.key} has no source`);
    for (const l of s.sources) { const u = new URL(l.url); assert.ok(['https:', 'http:'].includes(u.protocol) && l.label, `${s.key}: ${l.url}`); }
    if (s.facts_checked) assert.ok(s.sources.some(l => !l.url.includes('news.google.com')), `${s.key} says it was checked but names no page`);
    assert.ok(techniquesOfStudy.get(s.key).length, `${s.key} is not linked to any technique`);
    assert.doesNotMatch(JSON.stringify(s), /undefined|NaN|[\u2013\u2014]/, s.key);
  }
});

test('every pattern has a case and every tactic has a study guide', () => {
  for (const p of data.patterns) assert.ok(p.study && data.studies[p.study.case], p.key);
  for (const t of data.tactics) { const g = data.study_guide[t.id]; assert.ok(g && g.question && g.collect && g.held_by && g.should_show, t.id); }
});

test('the technique and pattern lookups carry the case', () => {
  const t = fullTechnique(techniqueById.get('T1108'));
  assert.equal(t.case_study.case.key, 'cosmos');
  assert.equal(t.case_study.relation, 'direct');
  assert.ok(t.case_study.how_to_study.question);
  assert.equal(t.study, undefined);
  const p = fullPattern(patternByKey.get('digital-arrest'));
  assert.equal(p.case_study.key, 'kalyani');
  assert.ok(p.case_study.investigation.length >= 3);
});

test('the studies API lists, filters and opens a case', async () => {
  const all = await get('/api/studies');
  assert.equal(all.data.total, data.counts.studies);
  const india = await get('/api/studies?region=india&status=c');
  assert.ok(india.data.total >= 5 && india.data.studies.every(s => s.region === 'India' && s.status === 'C'));
  assert.ok((await get('/api/studies?q=pune')).data.studies.some(s => s.key === 'cosmos'));
  const one = await get('/api/studies?key=cosmos');
  assert.ok(one.data.techniques.some(t => t.id === 'T1108' && t.relation === 'direct' && t.note));
  assert.equal((await get('/api/studies?key=__proto__')).status, 404);
  assert.equal((await get('/api/studies?key=nope')).status, 404);
  assert.equal((await get('/api/studies?region=mars')).status, 400);
  assert.equal((await get('/api/studies?status=z')).status, 400);
});

test('the checker shows a real case with the pattern it finds, and never the upsetting part', () => {
  const r = analyse('A police officer on video call said I am under digital arrest and must send my savings to a safe account for verification.');
  assert.equal(r.patterns[0].case_study.key, 'kalyani');
  const s = analyse('He recorded my video call and is blackmailing me for money or he will send the nude video to my family.');
  const shown = s.patterns.map(p => p.case_study).find(c => c.key === 'sextortc');
  assert.ok(shown && shown.sensitive);
  assert.doesNotMatch(JSON.stringify(shown), /died|death/i);
});

test('the case desk has a real case to show for every clear kind of case', () => {
  assert.deepEqual(similarStudies({ case_type: 'other', analysis: { patterns: [] } }), []);
  for (const type of Object.keys(CASE_TYPES).filter(t => t !== 'other')) {
    const list = similarStudies({ case_type: type, analysis: { patterns: [] } });
    assert.equal(list.length, 1); assert.ok(list[0].investigation.length >= 3, type);
  }
  const two = similarStudies({ case_type: 'other', analysis: { patterns: [{ key: 'bec' }, { key: 'aeps' }, { key: 'bec' }, { key: 'gone' }] } });
  assert.deepEqual(two.map(s => s.key), ['rimas', 'aepsclone']);
});

test('the case pages load the data they need', () => {
  const page = readFileSync(new URL('../public/studies.html', import.meta.url), 'utf8');
  for (const f of ['ttps', 'attacks', 'context', 'casestudies', 'studies']) assert.ok(page.includes(`<script src="${f}.js">`), f);
  assert.ok(page.includes(`${data.counts.studies} published cases`));
  assert.ok(readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').includes('<script src="casestudies.js">'));
});
