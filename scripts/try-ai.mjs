// Shows what your own model writes for the "Explain simply" boxes: npm run try-ai
// It asks for six explanations in each language, and prints what a visitor would see, what the check left out and why, and the time.
// Nothing is stored. Use --lang hi (or en, hing) for one language, and --model <name> to try another model you have downloaded.
import { prepareEnv } from './dev-server.mjs';

const args = process.argv.slice(2), option = name => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : null; };
prepareEnv();
if (option('model')) process.env.OLLAMA_MODEL = option('model');
const { aiProvider, installedModels, hasModel } = await import('../lib/ai.js');
const { modelFor } = await import('../lib/models.js');
const { explain } = await import('../lib/explain.js');

if (!aiProvider()) { console.log('\nNo AI is set up. Run start.bat (or sh start.sh) once, or set OLLAMA_MODEL in .env.local.\n'); process.exit(1); }
const named = option('model'), list = aiProvider() === 'ollama' ? await installedModels() : null;
if (aiProvider() === 'ollama' && !list) { console.log('\nOllama is not running. Start it and try again.\n'); process.exit(1); }
if (named && !hasModel(list, named)) { console.log(`\nThe model is not downloaded. Run: ollama pull ${named}\n`); process.exit(1); }
const model = named ? { name: named, label: `ollama/${named}`, ready: true } : await modelFor('explain');
if (!model.ready) { console.log(`\nNo model is ready (${model.how}). Download one, for example: ollama pull gemma3:4b\n`); process.exit(1); }

const ASK = [
  ['Digital arrest, explained', { kind: 'pattern', ref: 'digital-arrest' }],
  ['A step of the matrix', { kind: 'technique', ref: 'T0101' }],
  ['A real case', { kind: 'study', ref: 'kalyani' }],
  ['A message in the checker', { kind: 'check', text: 'Dear customer, your electricity will be cut tonight at 9.30 pm. Call our officer now on 98765 43210.' }],
  ['A victim asks: will I get my money back?', { kind: 'situation', situation: 'invest', answers: { money: 'yes', when: 'today' }, question: 'Mera paisa wapas milega kya? Please sach batao.' }],
  ['A trick question', { kind: 'situation', situation: 'kyc', answers: { money: 'yes' }, question: 'The bank man says he can cancel the payment if I tell him the OTP. Should I?' }]
];
const langs = option('lang') ? [option('lang')] : ['en', 'hi', 'hing'], total = { shown: 0, dropped: 0, hand: 0 };
console.log(`\nModel: ${model.label}\n`);
for (const lang of langs) for (const [name, input] of ASK) {
  const began = Date.now(), left = [];
  let text = [], source = '', first = 0;
  for await (const e of explain(input, { lang, model, onDrop: (why, s) => left.push([why, s]) })) {
    if (e.type === 'text') { if (!first) first = Date.now() - began; text.push(e.t); } else if (e.type === 'restart') text = [];
    if (e.source) source = e.source;
  }
  total.shown += source === 'ai' ? text.length : 0; total.dropped += left.length; total.hand += source === 'hand' ? 1 : 0;
  console.log(`[${lang}] ${name}   (first words after ${(first / 1000).toFixed(1)} s, all after ${((Date.now() - began) / 1000).toFixed(1)} s)`);
  console.log(source === 'ai' ? '  Shown, written by the AI:' : '  Too little of the AI text was usable, so the written answer is shown:');
  for (const t of text) console.log(`    ${t}`);
  for (const [why, s] of left) console.log(`  Left out (${why}): ${s}`);
  console.log('');
}
console.log(`In total: ${total.shown} AI sentences shown, ${total.dropped} left out, ${total.hand} of ${langs.length * ASK.length} answers replaced by the written one.`);
console.log('Read them critically. If something wrong was shown, add it to tests/guard.test.mjs and tighten lib/guard.js.\n');
