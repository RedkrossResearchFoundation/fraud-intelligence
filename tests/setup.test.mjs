// The setup script's own helpers. The parts that install or download are not run here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseEnv, mergeEnv, newToken, pickModel, parseArgs } from '../scripts/setup.mjs';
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
  assert.deepEqual(parseArgs([]), { ai: true, open: true, yes: false, check: false, model: '', port: 0 });
  assert.deepEqual(parseArgs(['--no-ai', '--no-open', '--yes', '--port', '3100', '--model', 'llama3.2:3b']), { ai: false, open: false, yes: true, check: false, model: 'llama3.2:3b', port: 3100 });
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
});
