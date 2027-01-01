// The setup script's own helpers. The parts that install or download are not run here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseEnv, mergeEnv, newToken, pickModel, parseArgs, pythonFits, pythonCandidates, venvPython, tagged, enginesPort } from '../scripts/setup.mjs';
import { loadEnvFiles } from '../scripts/dev-server.mjs';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

test('settings files are read and merged without losing lines', () => {
  const text = '# my notes\nLOCAL_DB=./.local-db\nADMIN_TOKEN="abc"\n\n# keep\nEMPTY=\n';
  assert.deepEqual(parseEnv(text), { LOCAL_DB: './.local-db', ADMIN_TOKEN: 'abc', EMPTY: '' });
  const merged = mergeEnv(text, { ADMIN_TOKEN: 'new-value', OLLAMA_MODEL: 'gemma3:4b' });
  assert.equal(merged, '# my notes\nLOCAL_DB=./.local-db\nADMIN_TOKEN=new-value\n\n# keep\nEMPTY=\nOLLAMA_MODEL=gemma3:4b\n');
  assert.equal(mergeEnv('', { A: '1' }), 'A=1\n');
  assert.deepEqual(parseEnv(mergeEnv('#A=old\n', { A: '2' })), { A: '2' });
});

test('a new admin token is long enough to switch the admin area on, and different every time', () => {
  const a = newToken(), b = newToken();
  assert.ok(a.length >= 24 && /^[A-Za-z0-9_-]+$/.test(a));
  assert.notEqual(a, b);
});

test('the model is chosen by the memory of the computer', () => {
  assert.equal(pickModel(4 * 1024 ** 3).model, 'gemma3:1b');
  assert.equal(pickModel(7.8 * 1024 ** 3).model, 'gemma3:4b');
  assert.equal(pickModel(32 * 1024 ** 3).model, 'gemma3:4b');
  assert.ok(pickModel(16 * 1024 ** 3).fallbacks.length >= 1);
});

test('options are read; an odd model name is ignored', () => {
  assert.deepEqual(parseArgs([]), { ai: true, engines: true, open: true, yes: false, check: false, model: '', port: 0 });
  assert.deepEqual(parseArgs(['--no-ai', '--no-open', '--yes', '--port', '3100', '--model', 'llama3.2:3b']), { ai: false, engines: true, open: false, yes: true, check: false, model: 'llama3.2:3b', port: 3100 });
  assert.equal(parseArgs(['--model', 'x; rm -rf /']).model, '');
  assert.equal(parseArgs(['--check']).check, true);
});

test('the local server reads .env.local, and values already set win', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'fi-env-'));
  try {
    writeFileSync(path.join(dir, '.env.local'), '# comment\nFI_TEST_ONE=from-file\nFI_TEST_TWO="quoted value"\n');
    process.env.FI_TEST_ONE = 'already-set';
    delete process.env.FI_TEST_TWO;
    assert.deepEqual(loadEnvFiles(dir), ['.env.local']);
    assert.equal(process.env.FI_TEST_ONE, 'already-set');
    assert.equal(process.env.FI_TEST_TWO, 'quoted value');
  } finally { rmSync(dir, { recursive: true, force: true }); delete process.env.FI_TEST_ONE; delete process.env.FI_TEST_TWO; }
});

test('start.bat is plain ASCII with Windows line endings and runs the setup script', () => {
  const bat = readFileSync(new URL('../start.bat', import.meta.url));
  assert.ok(bat.every(b => b < 128), 'ASCII only');
  const text = bat.toString('ascii');
  assert.ok(text.includes('\r\n') && !/[^\r]\n/.test(text), 'CRLF line endings');
  assert.ok(text.includes('node scripts\\setup.mjs %*'));
  assert.ok(text.includes('cd /d "%~dp0"'));
  // Opened from inside a zip, Windows unpacks this one file only: it must say so before it looks for Node.js.
  assert.ok(text.indexOf('if exist "scripts\\setup.mjs" goto found') > 0 && text.indexOf('Extract All') < text.indexOf('where node'));
});

test('one start: the AI employees are set up and started by the same script', () => {
  assert.equal(parseArgs([]).engines, true);
  assert.equal(parseArgs(['--no-engines']).engines, false);
  // Python 3.10 or newer, read from whatever the program printed
  for (const [text, ok] of [['3.13', true], ['Python 3.10.4', true], ['3.9', false], ['Python 2.7.18', false], ['4.0', true], ['', false], ['not found', false]]) assert.equal(pythonFits(text), ok, text);
  assert.deepEqual(pythonCandidates('linux'), [['python3'], ['python']]);
  const win = pythonCandidates('win32', { LOCALAPPDATA: 'C:\\Users\\a\\AppData\\Local' });
  assert.deepEqual(win.slice(0, 2), [['py', '-3'], ['python']]);
  assert.ok(win.some(c => c[0].endsWith('Python312\\python.exe')));
  assert.equal(venvPython('/x/engines', 'linux'), '/x/engines/.venv/bin/python');
  assert.equal(venvPython('C:\\x\\engines', 'win32'), 'C:\\x\\engines\\.venv\\Scripts\\python.exe');
  assert.deepEqual(tagged('\n  147 AI employees are ready\r\n\n  Board   http://127.0.0.1:8140/board\n'), ['  [employees] 147 AI employees are ready', '  [employees] Board   http://127.0.0.1:8140/board']);
  assert.equal(enginesPort({}), 8140);
  assert.equal(enginesPort({ ENGINES_PORT: '9001' }), 9001);
  assert.equal(enginesPort({ ENGINES_PORT: 'abc' }), 8140);
  const script = readFileSync(new URL('../scripts/setup.mjs', import.meta.url), 'utf8');
  assert.ok(script.includes("'-m', 'intel_engines', 'serve', '--no-browser'"), 'starts the employees without a second browser window');
  assert.ok(script.includes("process.once('exit', stopEngines)"), 'the employees stop with the window');
  // the engines can still be started alone
  for (const f of ['start-engines.bat', 'start-engines.sh']) assert.ok(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').includes('intel_engines'));
});
