// One-step setup and start for a private copy on your own computer. start.bat (Windows) and start.sh (Mac, Linux) run this.
//
// What it does, in order, and only what is still missing:
//   1. installs the project's packages (npm install)
//   2. writes .env.local with a local database folder and a random admin token
//   3. sets up the free local AI: finds or installs Ollama, starts it, and downloads one model sized for this computer
//   4. starts the site on http://localhost:3000 (this computer only) and opens the case desk in the browser
//
// Options:  --no-ai        skip step 3 (rules only; nothing is downloaded)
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

export function parseArgs(argv) {
  const a = { ai: true, open: true, yes: false, check: false, model: '', port: 0 };
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i];
    if (v === '--no-ai') a.ai = false;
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

  const choice = pickModel(os.totalmem());
  const wanted = args.model || env.OLLAMA_MODEL || choice.model;
  const order = [wanted, ...(args.model || env.OLLAMA_MODEL ? [] : choice.fallbacks)];
  const names = (await ollamaModels()) || [];
  for (const model of order) {
    if (hasModel(names, model)) { say(`Model ${model} is already downloaded.`); return model; }
  }
  if (!args.model && !env.OLLAMA_MODEL) say(`This computer has ${choice.note}.`);
  for (const model of order) {
    const size = model === choice.model ? ` (${choice.size})` : '';
    if (!(await ask(`Download the AI model ${model}${size}? It is free and is downloaded once.`, args.yes))) return '';
    say(`Downloading ${model}. This is the slow part; it can be stopped and resumed.`);
    if (run(bin, ['pull', model], { show: true, shell: false }).ok) return model;
    say(`Could not download ${model}.`);
  }
  return '';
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
    say(`Packages: ${existsSync(path.join(root, 'node_modules', '@electric-sql', 'pglite')) ? 'installed' : 'not installed yet'}`);
    say(`.env.local: ${envText ? 'present' : 'not written yet'}${env.ADMIN_TOKEN && env.ADMIN_TOKEN.length >= 24 ? ', admin token set' : ''}${env.LOCAL_DB ? `, database ${env.LOCAL_DB}` : ''}`);
    const bin = findOllama(); const names = await ollamaModels();
    say(`Ollama: ${bin ? 'installed' : 'not installed'}${names ? `, running, models: ${names.join(', ') || 'none'}` : ', not running'}`);
    say(`AI model in settings: ${env.OLLAMA_MODEL || 'none (rules only)'}`);
    const choice = pickModel(os.totalmem());
    say(`Model this computer would get: ${choice.model} (${choice.note})`);
    return;
  }

  step('1. Packages');
  if (existsSync(path.join(root, 'node_modules', '@electric-sql', 'pglite')) && existsSync(path.join(root, 'node_modules', 'pg'))) say('Already installed.');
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
      changes.OLLAMA_MODEL = model;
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

  step('4. Start');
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
  const stop = async () => { try { const { closeDb } = await import('../lib/db.js'); await closeDb(); } catch { /* nothing to close */ } process.exit(0); };
  process.once('SIGINT', stop); process.once('SIGTERM', stop);

  // Prove the case desk can read and write its database before anyone types a case into it.
  let desk = 'ready';
  try {
    const res = await fetch(`${at}/api/admin/cases?limit=1`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(60_000) });
    if (!res.ok) desk = `not working (the server answered ${res.status})`;
  } catch (err) { desk = `not working (${err.message})`; }
  console.log(`\n  Running at ${at}   (this computer only)`);
  console.log(`    Attack matrix   ${at}/`);
  console.log(`    Scam checker    ${at}/check`);
  console.log(`    Case desk       ${at}/cases`);
  console.log(`    Admin           ${at}/admin`);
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
