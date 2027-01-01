// Writes what the Python engines need from the matrix: patterns, techniques, first moves and the checker's warning signs.
// Both tools then judge a story by the same rules. Run it after a change to the matrix data: npm run build:engines
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { matrix } from '../lib/matrix.js';
import { SIGNALS } from '../lib/signals.js';
import { DEVANAGARI } from '../lib/text.js';

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../engines/intel_engines/data/matrix.json');
const data = {
  patterns: matrix.patterns.map(p => ({ key: p.key, name: p.name, about: p.description, steps: p.steps, solve: p.solve?.[0] ? `S${p.solve[0]}` : null })),
  techniques: matrix.techniques.map(t => ({ id: t.id, name: t.name, tactic: t.tactic_name, about: t.description, watch: t.detection, mitre: t.mitre.map(m => m.id), more: t.variants.map(v => v.name).join('; ') })),
  tactics: matrix.tactics.map(t => ({ id: t.id, name: t.name })),
  plans: matrix.solves.map(s => ({ id: s.id, title: s.title, first: s.first_move, collect: s.collect })),
  signs: SIGNALS.map(s => ({ id: s.id, weight: s.weight, label: s.label, negatable: Boolean(s.negatable), test: s.test.map(r => r.source), patterns: s.patterns || [] })),
  hindi: DEVANAGARI
};
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(data));
console.log(`engines/intel_engines/data/matrix.json: ${data.patterns.length} patterns, ${data.techniques.length} techniques, ${data.signs.length} warning signs.`);
