// Builds data/matrix.js from the matrix's own data files in public/.
// The site keeps its data as plain scripts (ttps.js, subs.js, attacks.js, context.js, frameworks.js, casestudies.js, solving.js). The API needs the same
// data as one module, so this script runs those files in an empty sandbox and writes out a normalised copy.
// The output is a plain ES module (not .json) so that the function bundler picks it up through a normal import.
// Run it after every change to the data files: `npm run build:data`.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['ttps.js', 'subs.js', 'attacks.js', 'context.js', 'frameworks.js', 'casestudies.js', 'solving.js'];

export function loadMatrixSource(dir = path.join(root, 'public')) {
  const code = FILES.map(f => readFileSync(path.join(dir, f), 'utf8')).join('\n;\n')
    + '\n;globalThis.__OUT = {TIERS, TIER_NOTE, TACTICS, CRIMES, T, SUBS, AUTH, CASES, CHAINS, WHO, RESP, AUTHX, MITRE, mitreRef, isNew, STUDIES, STUDY_OF, STUDY_PATTERN, STUDY_GUIDE, STUDY_STATUS, STUDY_BREAK, STUDY_CARE, STUDY_CHECKED, studyRefs, SOLVES, SOLVE_OF, SOLVE_PATTERN, SOLVE_GROUPS, SOLVE_START, SOLVE_REPORT};';
  const sandbox = {};
  // An empty context: the data files get no require, no process and no network.
  vm.runInNewContext(code, sandbox, { timeout: 5000, filename: 'matrix-data.js' });
  return sandbox.__OUT;
}

const RELATION = { D: 'direct', R: 'closest' };
const words = s => String(s || '').trim().split(/\s+/).filter(Boolean);

export function normalise(src) {
  const tactics = src.TACTICS.map(([id, name, goal, tier]) => ({ id, name, goal, tier }));
  // By number, not by position: the columns are shown in attack order, which is not number order.
  const byNumber = new Map(tactics.map(t => [t.id.slice(2), t]));
  const tacticOf = id => byNumber.get(id.slice(0, 2));

  const techniques = src.T.map(t => {
    const [id, name, description, crimes, detection, mitigation, law, ai, refs, region] = t;
    const variants = String(src.SUBS[id] || '').split(';').map(s => s.trim()).filter(Boolean)
      .map((vName, i) => ({ id: `${id}.${String(i + 1).padStart(3, '0')}`, name: vName }));
    const ta = tacticOf(id);
    return {
      id: `T${id}`, tactic: ta ? ta.id : null, tactic_name: ta ? ta.name : null, tier: ta ? ta.tier : null,
      name, description, crimes: words(crimes), detection: detection || '', mitigation: mitigation || '',
      law: law || '', ai: !!ai, refs: words(refs), region: region || 'India', worldwide: !!region, variants,
      mitre: words(src.MITRE[id]).map(m => { const [label, url] = src.mitreRef(m); return { id: m, label, url }; }), is_new: src.isNew(id),
      study: src.STUDY_OF[id] ? { cases: words(src.STUDY_OF[id][0]), relation: RELATION[src.STUDY_OF[id][1]], note: src.STUDY_OF[id][2] } : null,
      solve: words(src.SOLVE_OF[id]).map(Number)
    };
  });

  const known = new Set(techniques.map(t => t.id));
  const patterns = src.CHAINS.map(([key, name, crime, description, steps, refs]) => ({
    key, name, crime, description,
    steps: words(steps).map(s => `T${s}`).filter(s => known.has(s)),
    refs: words(refs),
    study: src.STUDY_PATTERN[key] ? { case: src.STUDY_PATTERN[key][0], relation: RELATION[src.STUDY_PATTERN[key][1]] } : null,
    solve: words(src.SOLVE_PATTERN[key]).map(Number)
  }));

  const pair = v => (Array.isArray(v) && typeof v[0] === 'string' ? { label: v[0], url: v[1] } : null);
  const cases = Object.fromEntries(Object.entries(src.CASES).map(([k, v]) => [k, pair(v)]).filter(e => e[1]));
  const bodies = Object.fromEntries(Object.keys(src.CRIMES).map(code => [code,
    [src.AUTH[code], ...(src.AUTHX[code] || [])].map(pair).filter(Boolean)]));
  const who = Object.fromEntries(Object.entries(src.WHO).map(([k, v]) => [k, { harmed: v[0], can_stop: v[1] }]));

  // The real cases behind the matrix: what happened, how it came out, how it was investigated, and the result.
  const studies = Object.fromEntries(Object.entries(src.STUDIES).map(([key, v]) => {
    const [checked, region, title, year, place, status, happened, noticed, steps, result, lesson, , broke] = v;
    return [key, {
      key, title, year, place, region: region === 'IN' ? 'India' : 'Worldwide', status, status_name: src.STUDY_STATUS[status],
      solved_by: src.STUDY_BREAK[broke], sensitive: src.STUDY_CARE.includes(key),
      happened, noticed, investigation: [...steps], result, lesson, sources: src.studyRefs(key).map(pair).filter(Boolean),
      facts_checked: checked ? src.STUDY_CHECKED : null
    }];
  }));
  const study_guide = Object.fromEntries(Object.entries(src.STUDY_GUIDE).map(([k, v]) => [k, { question: v[0], collect: v[1], held_by: v[2], should_show: v[3] }]));

  // Solving plans: how an analyst works each kind of case.
  const solves = src.SOLVES.map(([n, group, starts, title, signal, first, collect, tests, honest, proof, mistake, report, study]) => ({
    id: `S${n}`, title, group, group_name: src.SOLVE_GROUPS[group], starts_from: [...starts].map(c => src.SOLVE_START[c]), signal, first_move: first,
    collect: [...collect], tests: [...tests], honest_explanation: honest, proof, common_mistake: mistake,
    report_to: words(report).map(c => ({ name: src.SOLVE_REPORT[c][0], when: src.SOLVE_REPORT[c][1] })), related_study: study || null
  }));

  return {
    generated_from: FILES,
    counts: {
      tactics: tactics.length, techniques: techniques.length,
      variants: techniques.reduce((n, t) => n + t.variants.length, 0), patterns: patterns.length, studies: Object.keys(studies).length, solves: solves.length
    },
    tiers: src.TIERS, tactics, crimes: src.CRIMES, techniques, patterns, cases, bodies, who, studies, study_guide, solves,
    first_response: src.RESP
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const data = normalise(loadMatrixSource());
  mkdirSync(path.join(root, 'data'), { recursive: true });
  writeFileSync(path.join(root, 'data', 'matrix.js'),
    '// Generated by scripts/build-data.mjs from public/*.js. Do not edit by hand.\nexport default ' + JSON.stringify(data) + ';\n');
  console.log('data/matrix.js written:', JSON.stringify(data.counts));
}
