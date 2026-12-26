// The scam checker's first pass: rules and the matrix, no AI.
// Takes a message someone received or their account of what happened, and returns the warning signs found,
// the attack patterns and techniques from the matrix they point to, and what to do next.
import { matrix, techniqueById, patternByKey, rankTechniques, rankPatterns, briefTechnique, uniqueLinks, studyOfPattern } from './matrix.js';
import { normalise } from './text.js';
import { SIGNALS, judgeLinks, isNegated } from './signals.js';

export const ENGINE_VERSION = 'rules-2';
export const MAX_CHARS = 4000;
const LEVELS = ['none', 'low', 'medium', 'high'];

const SUMMARY = {
  high: 'This shows strong signs of a known scam. Do not pay, do not share any code, and end the conversation.',
  medium: 'This has some signs of a scam. Check with the organisation through its official app or number before you do anything.',
  low: 'Only weak signs were found. Stay careful and confirm through a channel you already trust.',
  none: 'No known scam signs were found in this text. That is not proof that it is safe.'
};

// First match of a rule that is not a "never do this" warning. Returns the matched words, or null.
// After a skipped match the search restarts one character on, so a real request that overlaps a warning is still found.
function hit(signal, text) {
  for (const source of signal.test) {
    const re = new RegExp(source.source, 'gu');
    let m, guard = 0;
    while ((m = re.exec(text)) && guard++ < 200) {
      const end = m.index + m[0].length;
      const skip = (signal.negatable && isNegated(text, m.index, end))
        || (signal.unlessNear && signal.unlessNear.test(text.slice(Math.max(0, m.index - 45), end + 30)));
      if (!skip) return m[0];
      re.lastIndex = m.index + 1;
    }
  }
  return null;
}

// Extra rules an admin has added: a plain phrase (never a regular expression), a label, a weight and optional links.
function customSignals(rules) {
  return (rules || []).filter(r => r && r.enabled !== false && typeof r.phrase === 'string' && r.phrase.trim().length >= 3).map(r => ({
    id: `custom-${r.id}`, weight: Math.min(10, Math.max(1, Number(r.weight) || 5)), label: String(r.label || 'A phrase added by RedKross reviewers was found.'),
    phrase: normalise(r.phrase), patterns: r.pattern_key && patternByKey.has(r.pattern_key) ? [r.pattern_key] : [],
    techniques: (r.technique_ids || []).filter(id => techniqueById.has(id))
  }));
}

export function levelOf(score, strongest) {
  if (score >= 12 || strongest >= 9) return 'high';
  if (score >= 5) return 'medium';
  if (score >= 1) return 'low';
  return 'none';
}

export const maxLevel = (a, b) => LEVELS[Math.max(LEVELS.indexOf(a), LEVELS.indexOf(b))];
export const summaryFor = level => SUMMARY[level];

// Folds a checked AI review into the rules result. The AI can add to what was found and raise the level; it cannot lower it.
export function mergeAi(result, review, model) {
  const level = maxLevel(result.risk.level, review.level);
  const raised = level !== result.risk.level;
  const have = new Set(result.patterns.map(p => p.key));
  const haveT = new Set(result.techniques.map(t => t.id));
  const patterns = [...result.patterns];
  for (const key of review.patterns) if (!have.has(key) && patterns.length < 3) {
    const pat = patternByKey.get(key);
    patterns.push({ key: pat.key, name: pat.name, crime: pat.crime, crime_name: matrix.crimes[pat.crime], description: pat.description, score: 0, source: 'ai', steps: pat.steps.map(id => briefTechnique(techniqueById.get(id))), case_study: studyOfPattern(pat) });
  }
  const techniques = [...result.techniques];
  for (const id of review.techniques) if (!haveT.has(id) && techniques.length < 6) {
    const t = techniqueById.get(id);
    techniques.push({ ...briefTechnique(t), description: t.description, detection: t.detection, mitigation: t.mitigation, law: t.law, score: 0, source: 'ai' });
  }
  const next_steps = [...result.next_steps];
  if (raised && !next_steps[0].startsWith('Stop.')) next_steps.unshift('Stop. Do not pay, do not share codes and do not install anything while you check.');
  for (const p of patterns) { const r = matrix.first_response[p.crime]; if (raised && r && !next_steps.includes(r)) next_steps.splice(1, 0, r); }
  return {
    ...result,
    risk: { ...result.risk, level, summary: SUMMARY[level], raised_by_ai: raised },
    patterns, techniques, next_steps: [...new Set(next_steps)].slice(0, 4),
    ai: { used: true, model, verdict: review.verdict, explanation: review.explanation, red_flags: review.red_flags }
  };
}

export function analyse(input, { customRules = [] } = {}) {
  const original = String(input ?? '');
  const truncated = original.length > MAX_CHARS;
  const text = normalise(original.slice(0, MAX_CHARS));
  const flags = [];
  const votes = new Map();
  const linked = new Set();

  const add = (id, weight, label, evidence, patterns = [], techniques = []) => {
    flags.push({ id, weight, label, evidence: String(evidence || '').slice(0, 90) });
    for (const key of patterns) votes.set(key, (votes.get(key) || 0) + weight);
    for (const t of techniques) linked.add(t);
  };

  for (const s of SIGNALS) { const found = hit(s, text); if (found) add(s.id, s.weight, s.label, found, s.patterns); }
  for (const s of customSignals(customRules)) if (text.includes(s.phrase)) add(s.id, s.weight, s.label, s.phrase, s.patterns, s.techniques);
  const link = judgeLinks(text);
  if (link) add('risky-link', link.weight, link.label, link.evidence, ['tap-relay']);

  flags.sort((a, b) => b.weight - a.weight);
  const score = flags.reduce((n, f) => n + f.weight, 0);
  const level = levelOf(score, flags.length ? flags[0].weight : 0);

  // Attack patterns: rule votes, plus a small lift when the wording also resembles the pattern's own description.
  const wording = new Map(rankPatterns(text).slice(0, 8).map(r => [r.pattern.key, r.score]));
  const candidates = new Set([...votes.keys(), ...(flags.length ? [...wording.keys()].slice(0, 3) : [])]);
  const patterns = [...candidates].map(key => {
    const lift = Math.min(4, (wording.get(key) || 0) / 3);
    return { key, score: (votes.get(key) || 0) + lift, voted: votes.get(key) || 0 };
  }).filter(p => p.voted >= 6 || (p.voted >= 3 && p.score >= 5))
    .sort((a, b) => b.score - a.score)
    .filter((p, i, all) => p.score >= all[0].score * 0.65).slice(0, 3)
    .map(p => {
      const pat = patternByKey.get(p.key);
      return {
        key: pat.key, name: pat.name, crime: pat.crime, crime_name: matrix.crimes[pat.crime], description: pat.description,
        score: Math.round(p.score * 10) / 10, steps: pat.steps.map(id => briefTechnique(techniqueById.get(id))),
        case_study: studyOfPattern(pat)
      };
    });

  // Techniques: the closest wording matches, favouring steps of the patterns found.
  const inPatterns = new Set(patterns.flatMap(p => p.steps.map(s => s.id)));
  const ranked = rankTechniques(text).slice(0, 60)
    .map(r => ({ t: r.technique, score: r.score * (inPatterns.has(r.technique.id) ? 1.6 : 1) + (linked.has(r.technique.id) ? 6 : 0) }))
    .sort((a, b) => b.score - a.score);
  const top = ranked.length ? ranked[0].score : 0;
  let picked = flags.length ? ranked.filter(r => r.score >= 14 && r.score >= top * 0.6).slice(0, 6) : [];
  for (const id of linked) if (!picked.some(r => r.t.id === id)) picked.push({ t: techniqueById.get(id), score: 6 });
  if (!picked.length && patterns.length) {
    // Nothing matched on wording: show the part of the top pattern the victim actually meets.
    picked = patterns[0].steps.filter(s => s.tier === 'mid').slice(0, 4).map(s => ({ t: techniqueById.get(s.id), score: 0 }));
  }
  const techniques = picked.slice(0, 6).map(r => ({
    ...briefTechnique(r.t), description: r.t.description, detection: r.t.detection, mitigation: r.t.mitigation, law: r.t.law,
    score: Math.round(r.score * 10) / 10
  }));

  // What to do next, from the matrix's own first-response text for the crime types involved.
  const crimes = [...new Set([...patterns.map(p => p.crime), ...(level === 'none' ? [] : ['FF'])])];
  const next_steps = [];
  if (level === 'high' || level === 'medium') next_steps.push('Stop. Do not pay, do not share codes and do not install anything while you check.');
  for (const c of crimes) if (level !== 'none' && matrix.first_response[c] && !next_steps.includes(matrix.first_response[c])) next_steps.push(matrix.first_response[c]);
  if (level === 'none' || level === 'low') next_steps.push('If you are unsure, contact the organisation yourself through its official app, website or the number on your card.');
  if (!next_steps.some(s => s.includes('1930'))) next_steps.push('If money has already left your account, call 1930 or report on cybercrime.gov.in at once. The first hours matter most.');

  return {
    risk: { level, score, summary: SUMMARY[level] },
    red_flags: flags.map(({ id, label, weight, evidence }) => ({ id, label, weight, evidence })),
    patterns, techniques, next_steps: [...new Set(next_steps)].slice(0, 4),
    official_bodies: uniqueLinks(crimes.flatMap(c => matrix.bodies[c] || [])).slice(0, 5),
    meta: {
      engine: ENGINE_VERSION, characters: Math.min(original.length, MAX_CHARS), truncated,
      // "Hard case": little was found in a text long enough to hold a story, or signs were found that fit no known pattern.
      uncertain: (level === 'none' || level === 'low') ? text.split(' ').length >= 12 : (level === 'medium' && patterns.length === 0),
      note: 'This is guidance from published patterns, not a verdict. A new or well-made scam can pass unnoticed.'
    }
  };
}
