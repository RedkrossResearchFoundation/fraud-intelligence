// One-step setup and start for a private copy on your own computer. start.bat (Windows) and start.sh (Mac, Linux) run this.
//
// What it does, in order, and only what is still missing:
//   1. installs the project's packages (npm install)
//   2. writes .env.local with a local database folder and a random admin token
//   3. sets up the free local AI: finds or installs Ollama, starts it, and downloads one model sized for this computer
//   4. sets up and starts the AI employees (the Python engines in engines/): finds or installs Python, makes a private Python folder,
//      installs their packages and starts their desk on http://127.0.0.1:8140 (cases, board, tools). It stops when this window stops
//   5. starts the site on http://localhost:3000 (this computer only) and opens the case desk in the browser
//
// Options:  --no-ai        skip step 3 (rules only; nothing is downloaded)
//           --no-engines   skip step 4 (the site alone)
//           --model NAME   use this Ollama model instead of the automatic choice (for example llama3.2:3b)
//           --yes          do not ask before installing Ollama or downloading a model
//           --no-open      do not open the browser
//           --port N       use another port (default 3000, or PORT)
//           --check        only report what is set up; change nothing
// Nothing here needs an account or a payment. The AI model runs on this machine and case text never leaves it.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Every package named in package.json, so that a newer version copied over an older folder also gets what is new.
const packagesHere = () => { const p = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')); return Object.keys({ ...p.dependencies, ...p.devDependencies }).every(n => existsSync(path.join(root, 'node_modules', ...n.split('/')))); };
const WINDOWS = process.platform === 'win32';
const say = (...a) => console.log(' ', ...a);
const step = title => console.log(`\n> ${title}`);

// ---- Small pure helpers (covered by tests/setup.test.mjs) -------------------------------------------------------

export function parseEnv(text) {
  const out = {};
  for (const line of String(text || '').split(/\r?\n/)) {
    if (line.trimStart().startsWith('#')) continue;
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

// Adds or replaces KEY=value lines, keeping every other line (comments included) as it was.
export function mergeEnv(text, changes) {
  const lines = String(text || '').split(/\r?\n/);
  const left = new Map(Object.entries(changes));
  const out = lines.map(line => {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line);
    if (!m || line.trimStart().startsWith('#') || !left.has(m[1])) return line;
    const value = left.get(m[1]); left.delete(m[1]);
    return `${m[1]}=${value}`;
  });
  while (out.length && out[out.length - 1] === '') out.pop();
  for (const [k, v] of left) out.push(`${k}=${v}`);
  return out.join('\n') + '\n';
}

export const newToken = (bytes = 24) => randomBytes(bytes).toString('base64url');

// The model for this computer, by installed memory. Small machines get the 1 GB model; others the 3 GB one.
// `fallbacks` are tried in order if the first choice cannot be downloaded.
export function pickModel(totalBytes) {
  const gb = totalBytes / 1024 ** 3;
  if (gb < 7) return { model: 'gemma3:1b', fallbacks: ['llama3.2:1b'], size: 'about 0.8 GB', note: `${gb.toFixed(1)} GB of memory: a small, fast model` };
  return { model: 'gemma3:4b', fallbacks: ['llama3.2:3b', 'gemma3:1b'], size: 'about 3.3 GB', note: `${gb.toFixed(1)} GB of memory: a mid-size model` };
}

// The AI employees need Python 3.10 or newer. text is what "python --version" or our own one-line question printed.
export function pythonFits(text) {
  const m = /(\d+)\.(\d+)/.exec(String(text || ''));
  return !!m && (Number(m[1]) > 3 || Number(m[1]) === 3 && Number(m[2]) >= 10);
}
// Where Python may be found, best guess first. Each entry is a command with its fixed first words.
export function pythonCandidates(platform = process.platform, env = process.env) {
  if (platform !== 'win32') return [['python3'], ['python']];
  const home = env.LOCALAPPDATA ? ['313', '312', '311', '310'].map(v => [path.win32.join(env.LOCALAPPDATA, 'Programs', 'Python', `Python${v}`, 'python.exe')]) : [];
  return [['py', '-3'], ['python'], ['python3'], ...home];
}
// The private Python of the employees, inside their own folder.
export const venvPython = (folder, platform = process.platform) => platform === 'win32' ? path.win32.join(folder, '.venv', 'Scripts', 'python.exe') : path.posix.join(folder, '.venv', 'bin', 'python');
// What the employees print, marked so that it is clear who speaks in the shared window.
export const tagged = (text, tag = 'employees') => String(text || '').split(/\r?\n/).map(l => l.trimEnd()).filter(Boolean).map(l => `  [${tag}] ${l.trim()}`);
export function enginesPort(env = {}) { const n = Number.parseInt(env.ENGINES_PORT, 10); return n > 0 && n < 65536 ? n : 8140; }

export function parseArgs(argv) {
  const a = { ai: true, engines: true, open: true, yes: false, check: false, model: '', port: 0 };
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i];
    if (v === '--no-ai') a.ai = false;
    else if (v === '--no-engines') a.engines = false;
    else if (v === '--no-open') a.open = false;
    else if (v === '--yes' || v === '-y') a.yes = true;
    else if (v === '--check') a.check = true;
    else if (v === '--model') a.model = String(argv[++i] || '').trim();
    else if (v === '--port') a.port = Number.parseInt(argv[++i], 10) || 0;
  }
  if (a.model && !/^[A-Za-z0-9._\/-]+(:[A-Za-z0-9._-]+)?$/.test(a.model)) a.model = '';
  return a;
}

// ---- Running other programs ---------------------------------------------------------------------------------------

// Runs a program and returns { ok, out }. On Windows, .cmd shims (npm, winget) only start through a shell;
// those calls use fixed words written in this file, never anything typed by a person.
function run(cmd, args, { show = false, shell = WINDOWS } = {}) {
  const options = { cwd: root, stdio: show ? 'inherit' : ['ignore', 'pipe', 'pipe'], encoding: 'utf8', windowsHide: true };
  const r = shell ? spawnSync([cmd, ...args].join(' '), { ...options, shell: true }) : spawnSync(cmd, args, options);
  return { ok: r.status === 0, out: `${r.stdout || ''}${r.stderr || ''}`.trim() };
}

async function ask(question, assumeYes) {
  if (assumeYes || !process.stdin.isTTY) return true;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try { const answer = (await rl.question(`  ${question} [Y/n] `)).trim().toLowerCase(); return answer === '' || answer.startsWith('y'); }
  finally { rl.close(); }
}

// ---- Ollama -------------------------------------------------------------------------------------------------------

const OLLAMA_URL = 'http://127.0.0.1:11434';

function findOllama() {
  const candidates = ['ollama'];
  if (WINDOWS && process.env.LOCALAPPDATA) candidates.push(path.join(process.env.LOCALAPPDATA, 'Programs', 'Ollama', 'ollama.exe'));
  if (process.platform === 'darwin') candidates.push('/usr/local/bin/ollama', '/opt/homebrew/bin/ollama', '/Applications/Ollama.app/Contents/Resources/ollama');
  for (const c of candidates) {
    if (c !== 'ollama' && !existsSync(c)) continue;
    if (run(c, ['--version'], { shell: false }).ok) return c;
  }
  return null;
}

async function ollamaModels() {
  try {
    const res = await fetch(`${OLLAMA_URL}/api/tags`, { signal: AbortSignal.timeout(2500) });
    if (!res.ok) return null;
    return ((await res.json()).models || []).map(m => String(m.name || m.model || ''));
  } catch { return null; }
}

const hasModel = (names, model) => names.includes(model) || (!model.includes(':') && names.includes(`${model}:latest`));

async function installOllama(assumeYes) {
  if (WINDOWS) {
    if (!run('winget', ['--version']).ok) { say('winget is not available on this Windows. Install Ollama from https://ollama.com/download and run start.bat again.'); return null; }
    if (!(await ask('Ollama (the free local AI runner, a download of several hundred MB) is not installed. Install it now with winget?', assumeYes))) return null;
    run('winget', ['install', '-e', '--id', 'Ollama.Ollama', '--accept-source-agreements', '--accept-package-agreements'], { show: true });
  } else if (process.platform === 'darwin' && run('brew', ['--version'], { shell: false }).ok) {
    if (!(await ask('Ollama (the free local AI runner) is not installed. Install it now with Homebrew?', assumeYes))) return null;
    run('brew', ['install', 'ollama'], { show: true, shell: false });
  } else {
    say('Ollama is not installed. Install it from https://ollama.com/download');
    if (process.platform === 'linux') say('(on Linux the official command is:  curl -fsSL https://ollama.com/install.sh | sh )');
    say('then run this again. Carrying on without the AI for now.');
    return null;
  }
  return findOllama();
}

async function startOllama(bin) {
  if (await ollamaModels()) return true;
  say('Starting Ollama…');
  try { spawn(bin, ['serve'], { detached: true, stdio: 'ignore', windowsHide: true }).unref(); } catch { /* reported below */ }
  for (let i = 0; i < 30; i++) { await new Promise(r => setTimeout(r, 1000)); if (await ollamaModels()) return true; }
  return false;
}

// A tiny question, to load the model and prove it answers before anyone waits on it in the browser.
async function warmUp(model) {
  const started = Date.now();
  try {
    const res = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(240_000),
      body: JSON.stringify({ model, stream: false, format: 'json', keep_alive: '15m', options: { temperature: 0, num_predict: 30 }, messages: [{ role: 'user', content: 'Reply with this JSON only: {"ok":true}' }] })
    });
    if (!res.ok) return { ok: false, detail: `status ${res.status}` };
    const data = await res.json();
    return { ok: Boolean(data && data.message), seconds: Math.round((Date.now() - started) / 1000) };
  } catch (err) { return { ok: false, detail: err.name === 'TimeoutError' ? 'no answer within 4 minutes' : err.message }; }
}

// Returns the model name that is ready, or '' when the AI could not be set up (the site then runs on rules alone).
async function setUpAi(args, env) {
  let bin = findOllama();
  if (!bin) bin = await installOllama(args.yes);
  if (!bin) return '';
  say(`Ollama found: ${run(bin, ['--version'], { shell: false }).out.split('\n').pop()}`);
  if (!(await startOllama(bin))) { say('Ollama did not start. Open the Ollama app once, then run this again. Carrying on without the AI.'); return ''; }

  const choice = pickModel(os.totalmem()), named = args.model || (env.OLLAMA_MODEL === 'auto' ? '' : env.OLLAMA_MODEL);
  const names = (await ollamaModels()) || [];
  if (env.OLLAMA_MODEL === 'auto' && !args.model && names.length) { say(`Set to "auto": the best of ${names.length} installed models is used. Change it on the forensics desk, under "AI model".`); return names.includes(choice.model) ? choice.model : names[0]; }
  const order = [named || choice.model, ...(named ? [] : choice.fallbacks)];
  for (const model of order) {
    if (hasModel(names, model)) { say(`Model ${model} is already downloaded.`); return model; }
  }
  if (!named) say(`This computer has ${choice.note}.`);
  for (const model of order) {
    const size = model === choice.model ? ` (${choice.size})` : '';
    if (!(await ask(`Download the AI model ${model}${size}? It is free and is downloaded once.`, args.yes))) return '';
    say(`Downloading ${model}. This is the slow part; it can be stopped and resumed.`);
    if (run(bin, ['pull', model], { show: true, shell: false }).ok) return model;
    say(`Could not download ${model}.`);
  }
  return '';
}

// ---- AI employees (Python) ----------------------------------------------------------------------------------------

const enginesDir = path.join(root, 'engines');
function pythonAt(cmd) {
  const r = spawnSync(cmd[0], [...cmd.slice(1), '-c', 'import sys; print("%d.%d" % sys.version_info[:2])'], { encoding: 'utf8', windowsHide: true });
  return r.status === 0 && pythonFits(r.stdout) ? String(r.stdout).trim() : '';
}
function findPython() {
  for (const cmd of pythonCandidates()) { const version = pythonAt(cmd); if (version) return { cmd, version }; }
  return null;
}
async function installPython(assumeYes) {
  if (!WINDOWS || !run('where', ['winget']).ok) return null;
  if (!(await ask('Python 3.10 or newer was not found. Install Python 3.12 with winget? It is free.', assumeYes))) return null;
  run('winget', ['install', '-e', '--id', 'Python.Python.3.12', '--accept-source-agreements', '--accept-package-agreements'], { show: true });
  return findPython();                                    // winget changes PATH for new windows only, so the usual folder is looked at too
}
// Gets Python and the packages ready. Returns the command that runs the employees, or null with the reason said.
async function setUpEngines(args) {
  if (!existsSync(path.join(enginesDir, 'requirements.txt'))) { say('The folder "engines" is not next to this script. The site starts without the AI employees.'); return null; }
  const own = venvPython(enginesDir);
  let cmd = existsSync(own) && pythonAt([own]) ? [own] : null;
  if (!cmd) {
    const found = findPython() || await installPython(args.yes);
    if (!found) { say(WINDOWS ? 'Python is missing. Install it from https://www.python.org/downloads/ and tick "Add python.exe to PATH". Then run this again.' : 'Python 3.10 or newer is missing. Install it (python.org, or "sudo apt install python3 python3-venv") and run this again.'); say('The site starts without the AI employees.'); return null; }
    say(`Python ${found.version} found. First start: preparing a private Python folder. This takes a minute.`);
    const made = spawnSync(found.cmd[0], [...found.cmd.slice(1), '-m', 'venv', '.venv'], { cwd: enginesDir, stdio: 'inherit', windowsHide: true });
    if (made.status === 0 && existsSync(own)) cmd = [own];
    else { say('A private Python folder could not be made (on Debian or Ubuntu: sudo apt install python3-venv). The Python of this computer is used as it is, and nothing is installed into it.'); return found.cmd; }
  } else say(`Python ${pythonAt(cmd)} is ready in engines/.venv.`);
  const want = readFileSync(path.join(enginesDir, 'requirements.txt'), 'utf8'), mark = path.join(enginesDir, '.venv', 'installed.txt');
  if (existsSync(mark) && readFileSync(mark, 'utf8') === want) say('Packages: already installed.');
  else {
    say('Installing the packages of the employees (needs the internet once)…');
    const r = spawnSync(cmd[0], ['-m', 'pip', 'install', '--quiet', '--disable-pip-version-check', '-r', 'requirements.txt'], { cwd: enginesDir, stdio: 'inherit', windowsHide: true });
    if (r.status === 0) writeFileSync(mark, want); else say('Some packages could not be installed. The employees start anyway and say what is missing.');
  }
  return cmd;
}
const enginesAnswer = async port => { try { return (await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1500) })).ok; } catch { return false; } };
// Starts the desk of the employees beside the site. It lives as long as this window: closing the window stops both.
async function startEngines(cmd, port) {
  if (await enginesAnswer(port)) { say(`They are already running at http://127.0.0.1:${port}. That desk is used.`); return { ok: true, child: null }; }
  const child = spawn(cmd[0], [...cmd.slice(1), '-m', 'intel_engines', 'serve', '--no-browser', '--port', String(port)], { cwd: enginesDir, env: { ...process.env, PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let gone = null, last = '';
  const print = d => { for (const line of tagged(d)) { last = line; console.log(line); } };
  child.stdout.setEncoding('utf8').on('data', print); child.stderr.setEncoding('utf8').on('data', print);
  child.on('error', err => { gone = err.message; }); child.on('exit', code => { gone = gone || `it stopped with code ${code}`; });
  for (let i = 0; i < 120 && gone === null; i++) { if (await enginesAnswer(port)) return { ok: true, child }; await new Promise(r => setTimeout(r, 500)); }
  if (gone === null) { child.kill(); gone = 'it did not answer within a minute'; }
  return { ok: false, child: null, why: last ? `${gone}: ${last.replace(/^\s*\[employees\]\s*/, '')}` : gone };
}

// ---- Main ---------------------------------------------------------------------------------------------------------

async function openBrowser(url) {
  try {
    if (WINDOWS) spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
  } catch { /* the address is printed as well */ }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  console.log('\nFraud intelligence: setup and start');
  console.log('====================================');

  const major = Number(process.versions.node.split('.')[0]);
  if (major < 22) { say(`Node.js 22 or newer is needed. This is ${process.versions.node}. Install the LTS version from https://nodejs.org and run this again.`); process.exit(1); }

  const envPath = path.join(root, '.env.local');
  const envText = existsSync(envPath) ? readFileSync(envPath, 'utf8') : '';
  const env = parseEnv(envText);

  if (args.check) {
    step('Status (nothing is changed)');
    say(`Node.js ${process.versions.node}`);
    say(`Packages: ${packagesHere() ? 'installed' : 'not installed yet'}`);
    say(`.env.local: ${envText ? 'present' : 'not written yet'}${env.ADMIN_TOKEN && env.ADMIN_TOKEN.length >= 24 ? ', admin token set' : ''}${env.LOCAL_DB ? `, database ${env.LOCAL_DB}` : ''}`);
    const bin = findOllama(); const names = await ollamaModels();
    say(`Ollama: ${bin ? 'installed' : 'not installed'}${names ? `, running, models: ${names.join(', ') || 'none'}` : ', not running'}`);
    say(`AI model in settings: ${env.OLLAMA_MODEL || 'none (rules only)'}`);
    const choice = pickModel(os.totalmem());
    say(`Model this computer would get: ${choice.model} (${choice.note})`);
    const own = venvPython(enginesDir), py = existsSync(own) && pythonAt([own]) ? { version: pythonAt([own]), where: 'engines/.venv' } : findPython();
    say(`Python for the AI employees: ${py ? `${py.version}${py.where ? ` in ${py.where}` : ', no private folder yet'}` : 'not found (3.10 or newer is needed)'}`);
    say(`AI employees: ${(await enginesAnswer(enginesPort({ ...env, ...process.env }))) ? 'running' : 'not running'}`);
    return;
  }

  step('1. Packages');
  if (packagesHere()) say('Already installed.');
  else {
    say('Installing (needs the internet once)…');
    const r = run('npm', [existsSync(path.join(root, 'package-lock.json')) ? 'ci' : 'install', '--no-audit', '--no-fund', '--loglevel=error'], { show: true });
    if (!r.ok && !run('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error'], { show: true }).ok) { say('npm install failed. Check the internet connection and run this again.'); process.exit(1); }
  }

  step('2. Settings (.env.local)');
  const changes = {};
  if (!env.LOCAL_DB && !env.DATABASE_URL && !env.DATABASE_URL_POOLED && !env.POSTGRES_URL) changes.LOCAL_DB = './.local-db';
  if (!env.ADMIN_TOKEN || env.ADMIN_TOKEN.length < 24) changes.ADMIN_TOKEN = newToken();
  if (!env.IP_HASH_SALT) changes.IP_HASH_SALT = newToken();
  say(Object.keys(changes).length ? `Written: ${Object.keys(changes).join(', ')}` : 'Already in place.');

  step('3. Free local AI (Ollama)');
  let model = '';
  if (!args.ai || String(env.AI_PROVIDER || '').toLowerCase() === 'off') { say('Skipped. The rules and checklists work without it.'); if (!args.ai) process.env.AI_PROVIDER = 'off'; }
  else {
    model = await setUpAi(args, env);
    if (model) {
      if (args.model || env.OLLAMA_MODEL !== 'auto') changes.OLLAMA_MODEL = model;
      if (!env.AI_PROVIDER) changes.AI_PROVIDER = 'ollama';
      say(`Loading ${model} for a first test…`);
      const test = await warmUp(model);
      say(test.ok ? `The model answered in ${test.seconds} seconds. Later answers are quicker while it stays loaded.` : `The model did not answer the test (${test.detail}). The site will still run; the AI may be slow on this computer.`);
    } else say('The site will run on rules alone. Run this again any time to add the AI.');
  }

  if (Object.keys(changes).length) {
    const header = envText ? '' : '# Settings for this computer only. Written by scripts/setup.mjs. Do not share or commit this file.\n';
    writeFileSync(envPath, mergeEnv(header + envText, changes), { mode: 0o600 });
  }

  step('4. AI employees (Python)');
  const port8 = enginesPort({ ...env, ...process.env });
  let engines = { ok: false, child: null, why: 'switched off with --no-engines' };
  if (!args.engines) say('Skipped. The site works without them.');
  else {
    const cmd = await setUpEngines(args);
    engines = cmd ? await startEngines(cmd, port8) : { ok: false, child: null, why: 'Python is missing' };
    if (cmd && !engines.ok) say(`They did not start (${engines.why}). The site starts without them. start-engines.${WINDOWS ? 'bat' : 'sh'} shows the full message.`);
  }
  const stopEngines = () => { try { engines.child?.kill(); } catch { /* already gone */ } };
  process.once('exit', stopEngines);

  step('5. Start');
  const { prepareEnv, start } = await import('./dev-server.mjs');
  prepareEnv(root);
  const first = args.port || Number(process.env.PORT) || 3000;
  let server = null;
  for (let port = first; port < first + 10 && !server; port++) {
    try { server = await start(port); } catch (err) { if (err.code !== 'EADDRINUSE') throw err; say(`Port ${port} is busy, trying the next one.`); }
  }
  if (!server) { say('No free port was found. Close the other program using port 3000 and run this again.'); process.exit(1); }
  const at = `http://localhost:${server.address().port}`;
  const token = process.env.ADMIN_TOKEN || '';

  // Close the database cleanly when the window is closed with Ctrl+C.
  const stop = async () => { stopEngines(); try { const { closeDb } = await import('../lib/db.js'); await closeDb(); } catch { /* nothing to close */ } process.exit(0); };
  process.once('SIGINT', stop); process.once('SIGTERM', stop);

  // Prove the case desk can read and write its database before anyone types a case into it.
  let desk = 'ready';
  try {
    const res = await fetch(`${at}/api/admin/cases?limit=1`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(60_000) });
    if (!res.ok) desk = `not working (the server answered ${res.status})`;
  } catch (err) { desk = `not working (${err.message})`; }
  console.log(`\n  Running at ${at}   (this computer only)`);
  console.log(`    Get help        ${at}/help`);
  console.log(`    Attack matrix   ${at}/`);
  console.log(`    Scam checker    ${at}/check`);
  console.log(`    Case desk       ${at}/cases`);
  console.log(`    Agent desk      ${at}/agent`);
  console.log(`    Intelligence    ${at}/intel`);
  console.log(`    Forensics       ${at}/forensics`);
  console.log(`    Phone check     ${at}/phone`);
  console.log(`    Admin           ${at}/admin`);
  if (engines.ok) {
    const e = `http://127.0.0.1:${port8}`;
    console.log(`    AI employees    ${e}`);
    console.log(`    Board           ${e}/board`);
    console.log(`    Tools and keys  ${e}/tools`);
  } else console.log(`  AI employees: not running (${engines.why}). Everything else works.`);
  console.log(`  Admin token (also in .env.local):  ${token}`);
  console.log(`  AI: ${model ? `${model} on this computer, free` : 'off (rules only)'}`);
  console.log(`  Case database: ${desk}${process.env.LOCAL_DB && process.env.LOCAL_DB !== 'memory' ? `, kept in ${process.env.LOCAL_DB}` : ''}`);
  if (desk !== 'ready') console.log('  The checker and the matrix still work. To use the case desk without saving to disk, set LOCAL_DB=memory in .env.local and start again.');
  console.log('\n  Keep this window open while you work. Press Ctrl+C here to stop.\n');
  if (args.open) await openBrowser(`${at}/cases#token=${encodeURIComponent(token)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(err => { console.error('\n  Setup stopped:', err && err.message ? err.message : err); process.exit(1); });
}
