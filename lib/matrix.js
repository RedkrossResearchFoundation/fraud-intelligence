// The matrix as the API sees it: lookups by ID and a small ranked text index over techniques and attack patterns.
import data from '../data/matrix.js';
import { tokens } from './text.js';

export const matrix = data;
export const techniqueById = new Map(data.techniques.map(t => [t.id, t]));
export const patternByKey = new Map(data.patterns.map(p => [p.key, p]));
export const tacticById = new Map(data.tactics.map(t => [t.id, t]));

// Patterns that use each technique, so a technique page can say where it appears.
export const patternsOfTechnique = new Map();
for (const p of data.patterns) for (const id of p.steps) {
  if (!patternsOfTechnique.has(id)) patternsOfTechnique.set(id, []);
  patternsOfTechnique.get(id).push(p.key);
}

// Techniques that point to each case study, so a case can say which steps of the matrix it shows.
export const techniquesOfStudy = new Map(Object.keys(data.studies).map(k => [k, []]));
for (const t of data.techniques) if (t.study) for (const k of t.study.cases) techniquesOfStudy.get(k)?.push(t);

export const studyByKey = key => (Object.hasOwn(data.studies, key) ? data.studies[key] : null);
export const briefStudy = s => ({ key: s.key, title: s.title, year: s.year, place: s.place, region: s.region, status: s.status, status_name: s.status_name, solved_by: s.solved_by, sensitive: s.sensitive });

// Solving plans: S1 to S200, and the ones that fit a technique or a pattern.
export const solveById = id => { const n = /^S?(\d{1,3})$/i.exec(String(id || '').trim()); return (n && data.solves[Number(n[1]) - 1]) || null; };
export const briefSolve = s => ({ id: s.id, title: s.title, group_name: s.group_name, first_move: s.first_move, page: `/solve#${s.id}` });
export const solvesOf = row => (row.solve || []).map(n => data.solves[n - 1]).filter(Boolean);

// The case study shown with a technique: the main case in full, the link to this step, and where else to look.
export function studyOfTechnique(t) {
  if (!t.study) return null;
  const [main, ...more] = t.study.cases;
  return { relation: t.study.relation, note: t.study.note, case: data.studies[main], see_also: more.map(k => briefStudy(data.studies[k])), how_to_study: data.study_guide[t.tactic] || null };
}
// The short form used next to an attack pattern (checker, case desk).
export function studyOfPattern(p) {
  if (!p.study) return null;
  const s = data.studies[p.study.case];
  return { ...briefStudy(s), relation: p.study.relation, noticed: s.sensitive ? null : s.noticed, investigation: s.investigation, result: s.result, lesson: s.lesson };
}

// BM25 ranking over weighted fields. Small enough (hundreds of rows) to build once when the function starts.
function buildIndex(docs) {
  const postings = new Map();
  const lengths = [];
  docs.forEach((fields, i) => {
    const tf = new Map();
    let len = 0;
    for (const [text, weight] of fields) for (const w of tokens(text)) { tf.set(w, (tf.get(w) || 0) + weight); len += weight; }
    lengths.push(len);
    for (const [w, f] of tf) { if (!postings.has(w)) postings.set(w, []); postings.get(w).push([i, f]); }
  });
  const avg = lengths.reduce((a, b) => a + b, 0) / Math.max(1, lengths.length);
  return { postings, lengths, avg, size: docs.length };
}

function rank(index, queryTokens) {
  const k1 = 1.4, b = 0.6, scores = new Map();
  for (const w of new Set(queryTokens)) {
    const list = index.postings.get(w);
    if (!list) continue;
    const idf = Math.log(1 + (index.size - list.length + 0.5) / (list.length + 0.5));
    for (const [i, f] of list) {
      const s = idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * index.lengths[i] / index.avg));
      scores.set(i, (scores.get(i) || 0) + s);
    }
  }
  return scores;
}

const techniqueIndex = buildIndex(data.techniques.map(t => [
  [t.name, 3], [t.variants.map(v => v.name).join(' '), 2], [t.description, 1.5], [t.detection, 1], [t.id, 3]
]));
const patternIndex = buildIndex(data.patterns.map(p => [[p.name, 3], [p.description, 1.5], [p.key.replace(/-/g, ' '), 2]]));

// Ranked techniques for free text. Returns [{technique, score}] best first.
export function rankTechniques(text, { expand = true } = {}) {
  const scores = rank(techniqueIndex, tokens(text, { expand }));
  return [...scores].map(([i, score]) => ({ technique: data.techniques[i], score })).sort((a, b) => b.score - a.score);
}

export function rankPatterns(text, { expand = true } = {}) {
  const scores = rank(patternIndex, tokens(text, { expand }));
  return [...scores].map(([i, score]) => ({ pattern: data.patterns[i], score })).sort((a, b) => b.score - a.score);
}

// Short forms used in lists.
export const briefTechnique = t => ({ id: t.id, name: t.name, tactic: t.tactic, tactic_name: t.tactic_name, tier: t.tier, crimes: t.crimes, ai: t.ai, worldwide: t.worldwide, is_new: t.is_new });

export function fullTechnique(t) {
  const { study, solve, ...rest } = t;
  return {
    ...rest,
    case_study: studyOfTechnique(t),
    how_to_solve: solvesOf(t),
    crime_names: t.crimes.map(c => data.crimes[c]).filter(Boolean),
    references: t.refs.map(k => data.cases[k]).filter(Boolean),
    patterns: (patternsOfTechnique.get(t.id) || []).map(k => ({ key: k, name: patternByKey.get(k).name })),
    first_response: [...new Set(t.crimes.map(c => data.first_response[c]).filter(Boolean))],
    official_bodies: uniqueLinks(t.crimes.flatMap(c => data.bodies[c] || [])).slice(0, 6)
  };
}

export function fullPattern(p) {
  return {
    key: p.key, name: p.name, crime: p.crime, crime_name: data.crimes[p.crime], description: p.description,
    steps: p.steps.map(id => briefTechnique(techniqueById.get(id))),
    references: p.refs.map(k => data.cases[k]).filter(Boolean),
    case_study: studyOfPattern(p),
    how_to_solve: solvesOf(p),
    who: data.who[p.crime] || null, first_response: data.first_response[p.crime] || null,
    official_bodies: uniqueLinks(data.bodies[p.crime] || []).slice(0, 6)
  };
}

export function uniqueLinks(list) {
  const seen = new Set();
  return list.filter(l => l && l.url && !seen.has(l.url) && seen.add(l.url));
}
