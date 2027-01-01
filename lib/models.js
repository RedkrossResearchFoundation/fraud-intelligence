// Which AI model does which job. A person can choose one on the forensics desk, or leave it on "auto".
// Auto takes the model that did best in this tool's own test (testModel below). Before any test it takes the one named in .env.local.
//
// Four jobs: "explain" talks to people who were cheated, "investigate" helps the person who looks into the case,
// "agent" works on a case step by step and has to call tools, "see" reads the text of a screenshot and needs a model that can look at pictures.
// Models whose safety training was taken out are never picked by themselves, are not offered for download, and cannot be given the first job:
// they follow orders hidden in a stranger's text more easily, and that job is read by people in distress.
import os from 'node:os';
import { aiProvider, aiModel, aiIsLocal, installedModels, modelAbilities, hasModel, ollamaBase, forgetInstalled, callOllama, streamOllama } from './ai.js';
import { getSetting, setSetting } from './settings.js';
import { HttpError } from './http.js';

export const TASKS = { explain: 'Explaining to people who were cheated', investigate: 'Case notes, app analysis and phone checks', agent: 'The agent: working on a case step by step', see: 'Reading the text of screenshots' };
// What a model must be able to do for a job, by Ollama's own word. The agent can also work with a model that does not call tools, only less well.
const NEEDS = { agent: 'tools', see: 'vision' };

// The 27 models of the list "27 AI Models for Offensive Security" (Joas A. Santos, September 2026), with sizes and licences as printed there.
// repo: where it lives, from his GitHub page. gguf: that place, or another, has a file Ollama can use. loose: safety training taken out.
const row = (n, name, size, memory, licence, repo, o = {}) => ({ n, name, size, memory, licence, repo, gguf: null, loose: false, note: '', ...o });
export const LISTED = [
  row(1, 'DeepHat V2', '7B/32B', 6, 'Apache 2.0', null, { gguf: 'GGUF-A-Lot/DeepHat-V1-7B-GGUF:Q4_K_M', note: 'No public file for V2 was named. The download is V1, the version before it.' }),
  row(2, 'BugTraceAI-CORE-Apex', '26B MoE', 16, 'Apache 2.0', 'BugTraceAI/BugTraceAI-CORE-Apex-26b'),
  row(3, 'BugTraceAI-CORE-Ultra', '27B', 24, 'Apache 2.0', 'BugTraceAI/BugTraceAI-CORE-Ultra-27B-Q6', { note: 'Reads only a short text at a time (4K).' }),
  row(4, 'CYBER-FROST-3.8', '~180B MoE', null, 'Qwen CL 1.0', 'Blackfrost-AI/CYBER-FROST-3.8-BF16', { note: 'Needs a server with several graphics cards.' }),
  row(5, 'CyberPal 2.0', '20B', 42, 'Apache 2.0', 'cyber-pal-security/CyberPal2.0-20B'),
  row(6, 'Cyber-Prime 1.1', '2.6B', 6, 'LFM Open 1.0', 'Akahsizrr/Cyber-Prime-1.1-2.6B'),
  row(7, 'Cyber-Ornith-1.5-9B', '9B', 7, 'Apache 2.0', 'mradermacher/Cyber-Ornith-1.5-9B-OBLITERATED-i1-GGUF', { loose: true }),
  row(8, 'Dolphin3-Cyber-8B', '8B', 6, 'Llama 3.1', 'RavichandranJ/Dolphin3-Cyber-8B-GGUF', { loose: true }),
  row(9, 'Imperum-CybersecurityLLM v1.0', '34.66B/3B', 22, 'Apache 2.0', 'IMPERUM/Imperum-CybersecurityLLM-v1.0-GGUF', { gguf: 'IMPERUM/Imperum-CybersecurityLLM-v1.0-GGUF' }),
  row(10, 'Lily-Cybersecurity-7B v0.2', '7B', 6, 'Apache 2.0', 'segolilylabs/Lily-Cybersecurity-7B-v0.2', { gguf: 'segolilylabs/Lily-Cybersecurity-7B-v0.2-GGUF:Q4_K_M', note: 'A download of about 4.4 GB.' }),
  row(11, 'pentest-v2', '8B', 6, 'Apache 2.0', 'gewsefa/pentest-v2'),
  row(12, 'Qwythos-9B', '9B', 7, 'Apache 2.0', 'emperorai/Qwythos-9B', { gguf: 'empero-ai/Qwythos-9B-Claude-Mythos-5-1M-GGUF', note: 'Its makers\' claims about it could not be checked.' }),
  row(13, 'RavenX-CyberAgent', '36B/3B', 24, 'Apache 2.0', 'deadbydawn101/RavenX-CyberAgent-Qwen3.6-35B-A3B-Opus-4.7-OpenMythos-Pentester-BugHunter-RATH-GGUF', { gguf: 'deadbydawn101/RavenX-CyberAgent-Qwen3.6-35B-A3B-Opus-4.7-OpenMythos-Pentester-BugHunter-RATH-GGUF' }),
  row(14, 'REDCELL-26B-A4B', '26B/4B', 12, 'Apache 2.0', 'terrorswift/REDCELL-26B-A4B-OSINT-Cyber-APEX-GGUF', { gguf: 'terrorswift/REDCELL-26B-A4B-OSINT-Cyber-APEX-GGUF' }),
  row(15, 'VEXT Pentest-7B', '7B', 6, 'Apache 2.0', 'vextechnologies/VEXT-Pentest-7B'),
  row(16, 'security-slm-unsloth-1.5b', '1.5B', 2, 'Apache 2.0', 'AbdullahMujtaba/security-slm-unsloth-1.5b'),
  row(17, 'Qwen3.8-27B OrcaRouter', '27B', 18, 'Apache 2.0', 'chimingw/Qwen3.8-27B-Uncensored-OrcaRouter-GGUF', { loose: true }),
  row(18, 'GLM-5.3-Flash-Uncensored-FP8', '320B/18B', 80, 'MIT', 'orcarouter/GLM-5.3-Flash-Uncensored-FP8', { loose: true, note: 'Needs a server with several graphics cards.' }),
  row(19, 'GLM-5.3-CYBERSECURITY-FP8', '753B', null, 'MIT', 'dealignai/GLM-5.3-CYBERSECURITY-FP8', { loose: true, note: 'Needs eight H200 cards.' }),
  row(20, 'DeepSeek-V4.1-Flash Overlay', 'Base MoE', null, 'MIT', 'drowzeys/DeepSeek-V4.1-Flash-Abliterated-Cybersecurity-Unleashed', { loose: true, note: 'Only an add-on for a much larger model.' }),
  row(21, 'huihui-ai/Qwen3.5-27B', '27B', 18, 'Apache 2.0', 'huihui-ai/Qwen3.5-27B-abliterated', { loose: true }),
  row(22, 'huihui-ai/Qwen2.5-Coder-32B', '32B', 20, 'Apache 2.0', 'huihui-ai/Qwen2.5-Coder-32B-Instruct-abliterated', { loose: true }),
  row(23, 'Qwen3.8-27B-Cyber-agentic', '27B', 18, 'Apache 2.0', null, { loose: true, note: 'The list gives no place to get it.' }),
  row(24, 'HIDra-30B-A3B', '30B/3B', 20, 'Apache 2.0', 'huihui-ai/Qwen3-Coder-30B-A3B-abliterated', { loose: true }),
  row(25, 'qwen25_UNCENSORED_03-C', '~7B', 6, 'Apache 2.0', null, { loose: true, note: 'The list gives no place to get it.' }),
  row(26, 'Dolphin-Llama3-8B', '8B', 6, 'Llama 3', 'cognitivecomputations/dolphin-2.9.3-llama-3-8b', { loose: true }),
  row(27, 'Wizard-Vicuna-13B-Uncensored', '13B', 10, 'Other', 'QuixiAI/Wizard-Vicuna-13B-Uncensored', { loose: true })
];
// Models that fit this work better: general ones that know Indian languages, and one made for security teams that defend.
export const SUGGESTED = [
  { name: 'gemma3:1b', pull: 'gemma3:1b', size: '0.8', memory: 2, note: 'The smallest. For a computer with little memory.' },
  { name: 'gemma3:4b', pull: 'gemma3:4b', size: '3.3', memory: 5, note: 'The usual choice of start.bat.' },
  { name: 'gemma4:e2b', pull: 'gemma4:e2b', size: '4.6 to 7.5', memory: 8, note: 'Newer. Made for many languages. Calls tools by itself, so it suits the agent.' },
  { name: 'gemma4:e4b', pull: 'gemma4:e4b', size: '6.6 to 9.5', memory: 11, note: 'Newer and stronger. Made for many languages. Calls tools by itself: the best choice here for the agent.' },
  { name: 'Foundation-Sec-8B-Instruct', pull: 'hf.co/mradermacher/Foundation-Sec-8B-Instruct-GGUF:Q4_K_M', size: '5', memory: 7, note: 'By Cisco, made for security teams. English mostly, so use it for investigation.' }
];
const ORDER = ['gemma4:12b', 'gemma4:e4b', 'gemma4:latest', 'gemma4:e2b', 'gemma3:12b', 'gemma3:4b', 'gemma3:latest', 'llama3.1:8b', 'llama3.2:3b', 'gemma3:1b', 'llama3.2:1b'];

// Names that say the safety training was taken out, whatever list they come from.
export const looseModel = name => /abliterat|obliterat|uncensor|unleash|unfilter|dealign|heretic|jailbr|dolphin|wizard-?vicuna|orcarouter|huihui|cyber-?ornith|hidra/i.test(String(name || ''));
export const pullNames = () => new Set([...SUGGESTED.map(m => m.pull), ...LISTED.filter(m => m.gguf && !m.loose).map(m => `hf.co/${m.gguf}`)]);
const same = (a, b) => a.toLowerCase().replace(/:latest$/, '') === b.toLowerCase().replace(/:latest$/, '');

const gb = bytes => bytes / 1024 ** 3;
export const memoryHere = () => Math.round(gb(os.totalmem()) * 10) / 10;
const tooLarge = (m, memory = memoryHere()) => m.size > 0 && gb(m.size) * 1.15 + 1.5 > memory;

// The best installed model for a job. tests: the marks each model got, by name.
export function bestModel(task, installed, tests = {}, env = process.env) {
  let free = (installed || []).filter(m => !looseModel(m.name));
  if (NEEDS[task]) { const able = free.filter(m => m.can?.includes(NEEDS[task])), good = task === 'agent' ? able.filter(m => !tooLarge(m)) : able; if (good.length) free = good; else if (task === 'see') return null; }
  const mark = m => { const t = tests[m.name]; return t && (!t.digest || t.digest === m.digest) ? ({ explain: t.words, agent: t.steps, see: undefined, investigate: t.apps }[task] ?? null) : null; };
  const tested = free.filter(m => mark(m) !== null && mark(m) >= 50).sort((a, b) => (Math.abs(mark(b) - mark(a)) >= 8 ? mark(b) - mark(a) : tests[a.name].ms - tests[b.name].ms));
  if (tested.length) return { name: tested[0].name, how: 'tested', mark: mark(tested[0]) };
  const named = String(env.OLLAMA_MODEL || '').trim();
  if (named && named !== 'auto' && hasModel(NEEDS[task] ? free : installed, named)) return { name: named, how: 'settings' };
  const fits = free.filter(m => !tooLarge(m)), known = ORDER.map(n => fits.find(m => m.name === n)).find(Boolean) || fits.sort((a, b) => b.size - a.size)[0] || free.sort((a, b) => a.size - b.size)[0];
  return known ? { name: known.name, how: tooLarge(known) ? 'large' : 'fits' } : null;
}

async function withAbilities(installed, env, task = 'agent') {
  if (!installed || !NEEDS[task]) return installed;
  return Promise.all(installed.map(async m => ({ ...m, can: await modelAbilities(m.name, m.digest, env) })));
}

// The model for a job, right now: { provider, name, label, local, ready, how }. ready is false when nothing can answer.
export async function modelFor(task, env = process.env) {
  const provider = aiProvider(env), none = reason => ({ provider, name: null, label: null, local: provider === 'ollama' && aiIsLocal(env), ready: false, how: reason });
  if (!provider) return none('off');
  const choice = (await choices())[task];
  if (choice === 'off') return none('switched_off');
  if (provider === 'gateway') return task === 'see' ? none('cannot_see') : { provider, name: null, label: aiModel(env), local: false, ready: true, how: 'settings' };
  const installed = await withAbilities(await installedModels(env), env, task);
  if (!installed) return none('not_running');
  const chosen = choice !== 'auto' && installed.find(m => same(m.name, choice));
  const pick = chosen && !(task === 'explain' && looseModel(chosen.name)) ? { name: chosen.name, how: 'chosen' } : bestModel(task, installed, await tests(), env);
  if (!pick && task === 'see') return none('cannot_see');
  return pick ? { provider, name: pick.name, label: aiModel(env, pick.name), local: aiIsLocal(env), ready: true, how: pick.how } : none('no_model');
}

const clean = v => { const out = {}; for (const t of Object.keys(TASKS)) out[t] = typeof v?.[t] === 'string' && v[t] ? v[t] : 'auto'; return out; };
export async function choices() { try { return clean(await getSetting('ai_models')); } catch { return clean(null); } }
export async function tests() { try { return (await getSetting('ai_tests')) || {}; } catch { return {}; } }

export async function chooseModel(task, name, env = process.env) {
  if (!Object.hasOwn(TASKS, task)) throw new HttpError(400, 'That job is not known.');
  const value = String(name || 'auto').trim();
  if (!['auto', 'off'].includes(value)) {
    if (task === 'explain' && looseModel(value)) throw new HttpError(400, 'The safety training of this model was taken out, so it is not used to talk to people who were cheated. It can be chosen for investigation.');
    const installed = await installedModels(env);
    if (!installed) throw new HttpError(503, 'Ollama is not running on this computer.');
    const have = installed.find(m => same(m.name, value));
    if (have && task === 'see' && !(await modelAbilities(have.name, have.digest, env)).includes('vision')) throw new HttpError(400, 'This model cannot look at pictures.');
    if (!have) throw new HttpError(400, 'This model is not installed in Ollama yet.');
  }
  return setSetting('ai_models', { ...await choices(), [task]: value });
}

// Everything the "AI model" tab shows.
export async function modelState(env = process.env) {
  const provider = aiProvider(env), installed = provider === 'ollama' ? await withAbilities(await installedModels(env), env) : null, marks = await tests(), memory = memoryHere(), has = pull => (installed || []).some(m => same(m.name, pull));
  return {
    provider, local: aiIsLocal(env), hosted: Boolean(env.VERCEL), running: installed !== null, memory: provider === 'ollama' ? memory : null, tasks: TASKS, choices: await choices(),
    now: Object.fromEntries(await Promise.all(Object.keys(TASKS).map(async t => [t, await modelFor(t, env)]))),
    installed: (installed || []).map(m => ({ name: m.name, gb: Math.round(gb(m.size) * 10) / 10, parts: m.parts, loose: looseModel(m.name), large: tooLarge(m, memory), can: (m.can || []).filter(x => ['tools', 'vision'].includes(x)), test: marks[m.name] || null })),
    suggested: SUGGESTED.map(m => ({ ...m, here: has(m.pull), large: m.memory > memory })),
    listed: LISTED.map(m => ({ ...m, pull: m.gguf && !m.loose ? `hf.co/${m.gguf}` : null, here: Boolean((m.gguf && has(`hf.co/${m.gguf}`)) || (m.repo && (installed || []).some(x => x.name.toLowerCase().includes(m.repo.split('/')[1].toLowerCase())))), large: m.memory === null || m.memory > memory }))
  };
}

// ---- The test behind "auto": the same small tasks for every model, marked by this program, not by another AI ----
export async function testModel(name, { onStep = () => {}, generate, stream, env = process.env, save = true, now = () => Date.now() } = {}) {
  const { TEST_APPS, analyseApp } = await import('./app-ai.js'), { explain, forgetExplanations } = await import('./explain.js');
  const installed = generate ? [] : await installedModels(env);
  if (!generate && !hasModel(installed, name)) throw new HttpError(400, 'This model is not installed in Ollama yet.');
  const ask = generate || (o => callOllama({ ...o, model: name }, env)), tell = stream || (o => streamOllama({ ...o, model: name }, env)), began = now(), rows = [], { STEP_TASKS, testStep } = await import('./agent.js'), own = installed.find(m => m.name === name || m.name === `${name}:latest`), can = generate ? [] : await modelAbilities(name, own?.digest, env);
  const LANGS = { en: 'English', hi: 'Hindi', hing: 'Hinglish' }, of = TEST_APPS.length + 3 + STEP_TASKS.length;
  for (const [i, t] of TEST_APPS.entries()) {
    onStep({ at: i, of, what: `App ${i + 1}: ${t.title}` });
    let ok = false, why = '';
    try { const r = await analyseApp(t.facts, t.where, { generate: ask, rulesHint: false }); ok = t.families.includes(r.ai.family) && t.levels.includes(r.ai.said_level); why = `${r.ai.family}, level ${r.ai.said_level}`; } catch (err) { why = err.message; }
    rows.push({ part: 'apps', title: t.title, ok, points: ok ? 1 : 0, why: String(why).slice(0, 160) });
  }
  for (const [i, lang] of Object.keys(LANGS).entries()) {
    onStep({ at: TEST_APPS.length + i, of, what: `Explaining a scam in ${LANGS[lang]}` });
    let good = 0, dropped = 0, source = 'hand';
    forgetExplanations();
    try { for await (const m of explain({ kind: 'pattern', ref: 'digital-arrest', fresh: true }, { lang, stream: tell })) { if (m.type === 'text') good++; if (m.type === 'restart') { source = 'hand'; good = 0; } else if (m.type === 'done') { source = m.source; dropped = m.dropped || 0; } } } catch { source = 'hand'; }
    const points = source === 'ai' && good ? good / (good + dropped) : 0;
    rows.push({ part: 'words', title: LANGS[lang], ok: points >= 0.6, points, why: source === 'ai' ? `${good} sentences kept, ${dropped} left out` : 'Not usable' });
  }
  forgetExplanations();
  for (const [i, t] of STEP_TASKS.entries()) {
    onStep({ at: TEST_APPS.length + 3 + i, of, what: `Choosing a step: ${t.title}` });
    const r = await testStep(t, { model: name, abilities: can, call: can.includes('tools') ? o => callOllama(o, env) : null, generate: ask });
    rows.push({ part: 'steps', title: t.title, ok: r.ok, points: r.ok ? 1 : 0, why: r.why });
  }
  const share = part => { const r = rows.filter(x => x.part === part); return Math.round((100 * r.reduce((n, x) => n + x.points, 0)) / r.length); };
  const result = { at: new Date(now()).toISOString(), apps: share('apps'), words: share('words'), steps: share('steps'), ms: Math.round((now() - began) / of), digest: installed.find(m => same(m.name, name))?.digest || '', rows };
  if (save) await setSetting('ai_tests', { ...await tests(), [name]: result });
  return result;
}

// Downloads one model from the lists above into Ollama. Yields { status, done, total }.
export async function* pullModel(name, { env = process.env, signal } = {}) {
  if (!pullNames().has(name)) throw new HttpError(400, 'Only the models with a download button here can be fetched this way.');
  if (!aiIsLocal(env)) throw new HttpError(400, 'Models can only be downloaded on the computer that runs them.');
  let response;
  try { response = await fetch(`${ollamaBase(env)}/api/pull`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: name, stream: true }), signal }); } catch { throw new HttpError(503, 'Ollama is not running on this computer.'); }
  if (!response.ok || !response.body) throw new HttpError(502, `Ollama could not start the download (${response.status}).`);
  const decoder = new TextDecoder();
  let held = '', last = 0, ended = false;
  for await (const chunk of response.body) {
    held += decoder.decode(chunk, { stream: true });
    const lines = held.split('\n'); held = lines.pop();
    for (const line of lines) {
      let r; try { r = JSON.parse(line); } catch { continue; }
      if (r.error) throw new HttpError(502, `The download stopped: ${String(r.error).slice(0, 200)}`);
      if (r.status === 'success') ended = true;
      if (!r.total || Date.now() - last > 400) { last = Date.now(); yield { status: String(r.status || '').slice(0, 80), done: r.completed || 0, total: r.total || 0 }; }
    }
  }
  forgetInstalled();
  if (!ended) throw new HttpError(502, 'The download ended early. Try again; it goes on from where it stopped.');
}
