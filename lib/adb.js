// Talks to an Android phone over a USB cable through adb, Google's own tool. Only for a copy of this site that runs on the
// investigator's computer. It reads and copies; it never installs, removes, changes or unlocks anything, and it cannot start by itself:
// the owner has to switch on USB debugging and tap "Allow" on the phone.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { READS, readPhone, appsToCopy, packPhone } from '../public/phone-scan.js';
import { readApk } from '../public/apk.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const sha256 = data => createHash('sha256').update(data).digest('hex');

// Where adb is: ADB_PATH, a "platform-tools" folder inside this project, the usual Android Studio places, or the system path.
export function adbPath(env = process.env) {
  if (env.ADB_PATH) return env.ADB_PATH;
  const exe = process.platform === 'win32' ? 'adb.exe' : 'adb', home = env.LOCALAPPDATA || env.HOME || '';
  for (const p of [path.join(root, 'platform-tools', exe), path.join(home, 'Android', 'Sdk', 'platform-tools', exe), path.join(home, 'Library', 'Android', 'sdk', 'platform-tools', exe)]) if (existsSync(p)) return p;
  return exe;
}

export function adb(args, { timeout = 60_000, max = 64 * 1024 * 1024, env = process.env } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(adbPath(env), args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }), out = [], err = [];
    let size = 0, done = false, last = 0, quiet = null;
    const finish = (fn, value) => { if (done) return; done = true; clearTimeout(clock); clearInterval(quiet); child.stdout?.destroy(); child.stderr?.destroy(); child.unref?.(); fn(value); };
    const clock = setTimeout(() => { child.kill(); finish(reject, Object.assign(new Error('The phone did not answer in time.'), { code: 'SLOW' })); }, timeout);
    child.on('error', e => finish(reject, e.code === 'ENOENT' ? Object.assign(new Error('adb is not on this computer yet.'), { code: 'NO_ADB' }) : e));
    child.stdout.on('data', c => { last = Date.now(); size += c.length; if (size > max) { child.kill(); finish(reject, new Error('The phone sent more than expected.')); } else out.push(c); });
    child.stderr.on('data', c => { if (err.length < 50) err.push(c); });
    const result = code => ({ code, out: Buffer.concat(out), err: Buffer.concat(err).toString('utf8') });
    child.on('close', code => finish(resolve, result(code)));
    // The first call starts adb's helper in the background, and on Windows that helper can hold the pipe open for good.
    // So once adb itself has ended and nothing has come for half a second, the answer is taken as complete.
    child.on('exit', code => { last = Date.now(); quiet = setInterval(() => { if (Date.now() - last > 500) finish(resolve, result(code)); }, 100); });
  });
}

const STATES = { device: 'ready', unauthorized: 'not_allowed', offline: 'offline', 'no permissions': 'no_permission' };
// Phones on the cable. The full serial number stays in here; the page only sees its last four characters.
export async function listPhones(run = adb) {
  const { out } = await run(['devices', '-l'], { timeout: 20_000 });
  return out.toString('utf8').split(/\r?\n/).slice(1).map(l => /^(\S+)\s+(device|unauthorized|offline|no permissions)\b(.*)$/.exec(l.trim())).filter(Boolean)
    .map(m => ({ serial: m[1], id: sha256(m[1]).slice(0, 12), ends: m[1].slice(-4), state: STATES[m[2]], model: (/model:(\S+)/.exec(m[3]) || [])[1]?.replace(/_/g, ' ') || '' }));
}
export async function adbStatus(run = adb) {
  try { const { out } = await run(['version'], { timeout: 15_000 }); return { found: true, version: (/Version (\S+)/.exec(out.toString('utf8')) || [])[1] || '' }; }
  catch (err) { return { found: false, reason: err.code === 'NO_ADB' ? 'missing' : 'error' }; }
}

// A path on the phone, safe to put in a command there.
const quote = p => `'${String(p).replace(/'/g, `'\\''`)}'`;
const APK_PATH = /^\/(?:data|system|product|vendor|system_ext|apex|mnt)\/[^\0\n]+\.apk$/;
const MAX_COPY = 220 * 1024 * 1024;

// The scan. onStep({at, of, what}) reports progress. dir: where the answers and the copied apps are kept as they came, with a hash for each.
export async function scanPhone({ serial, incident = null, copy = true, dir, onStep = () => {}, run = adb, now = () => Date.now(), signal }) {
  const raw = {}, commands = [], copied = [], files = [], shell = (cmd, o) => run(['-s', serial, 'shell', cmd], o), total = READS.length + (copy ? 2 : 1);
  const stopped = () => { if (signal?.aborted) throw Object.assign(new Error('The scan was stopped.'), { code: 'STOPPED' }); };
  await mkdir(path.join(dir, 'answers'), { recursive: true });
  for (const [i, r] of READS.entries()) {
    stopped(); onStep({ at: i, of: total, what: r.what });
    const began = now(), row = { id: r.id, cmd: r.cmd, what: r.what, at: new Date(began).toISOString(), ms: 0, bytes: 0, sha256: null, ok: false };
    try {
      const { out } = await shell(r.cmd, { timeout: r.id === 'packages' ? 120_000 : 45_000 });
      let text = out.toString('utf8');
      if (r.keep) text = (text.match(r.keep) || []).join('\n');           // the rest of that answer is private and is dropped here
      raw[r.id] = text;
      const kept = Buffer.from(text, 'utf8');
      Object.assign(row, { bytes: kept.length, sha256: sha256(kept), ok: true });
      await writeFile(path.join(dir, 'answers', `${r.id}.txt`), kept);
    } catch (err) { if (err.code === 'NO_ADB') throw err; row.error = err.message; }
    row.ms = now() - began;
    commands.push(row);
    if (r.id === 'props' && !row.ok) throw new Error('The phone stopped answering. Check the cable, unlock the phone and tap "Allow".');
  }
  const first = readPhone(raw, { now: now(), incident }), apks = {};
  if (copy) {
    await mkdir(path.join(dir, 'apps'), { recursive: true });
    const wanted = appsToCopy(first).map(pkg => ({ pkg })), loose = first.files.slice(0, 10).map(file => ({ file })), all = [...wanted, ...loose];
    for (const [i, item] of all.entries()) {
      stopped(); onStep({ at: READS.length, of: total, what: `Looking inside app ${i + 1} of ${all.length}`, sub: item.pkg || item.file.split('/').pop() });
      const row = { package: item.pkg || null, path: item.file || null, sha256: null, size: 0, kept: null, read: false }, temp = path.join(dir, 'apps', `${i}.part`);
      try {
        if (item.pkg) { const { out } = await shell(`pm path ${item.pkg}`, { timeout: 30_000 }), paths = out.toString('utf8').split(/\r?\n/).map(l => l.replace(/^package:/, '').trim()).filter(p => APK_PATH.test(p)); row.path = paths.find(p => p.endsWith('/base.apk')) || paths[0] || null; }
        if (!row.path) throw new Error('No file was found for it.');
        const size = Number((await shell(`stat -c %s ${quote(row.path)}`, { timeout: 20_000 })).out.toString('utf8').trim());
        if (size > MAX_COPY) throw new Error('Too large to copy.');
        await run(['-s', serial, 'pull', row.path, temp], { timeout: 240_000 });
        const data = await readFile(temp);
        Object.assign(row, { sha256: sha256(data), size: data.length, kept: `${sha256(data).slice(0, 16)}.apk.evidence` });   // the ending keeps anyone from opening it by accident
        await rename(temp, path.join(dir, 'apps', row.kept));
        const facts = await readApk(data, { name: item.file ? item.file.split('/').pop() : '' });
        row.read = true;
        if (item.pkg) apks[item.pkg] = facts; else files.push({ path: item.file, facts });
      } catch (err) { row.error = err.message; await rm(temp, { force: true }).catch(() => {}); }
      copied.push(row);
    }
  }
  onStep({ at: total - 1, of: total, what: 'Working out what it means' });
  const phone = readPhone(raw, { apks, now: now(), incident });
  phone.device.clock_off = first.device.clock_off;                     // compared at the moment it was read, not after the copying
  return { phone, commands, copied, files };
}

export const scanFolder = ref => path.join(root, 'phone-scans', ref);
export const folderExists = async p => stat(p).then(() => true, () => false);

// A whole scan as one record, ready to be saved here or sent to the server. consent: see cleanConsent in lib/scans.js.
export async function recordScan({ id, consent, incident = null, copy = true, onStep, run = adb, now = () => Date.now(), signal, folder } = {}) {
  const phones = await listPhones(run), phone = phones.find(p => p.id === id) || (id ? null : phones.length === 1 ? phones[0] : null);
  if (!phone) throw Object.assign(new Error(phones.length > 1 && !id ? 'More than one phone is connected. Leave only one on the cable.' : 'The phone is not connected any more.'), { code: 'NO_PHONE' });
  if (phone.state !== 'ready') throw Object.assign(new Error(phone.state === 'not_allowed' ? 'Unlock the phone and tap "Allow" on the question about USB debugging.' : 'The phone does not answer. Pull the cable out, put it back and try again.'), { code: 'NOT_ALLOWED' });
  const { version } = await adbStatus(run), started = new Date(now()).toISOString(), name = `${started.slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}-${phone.id.slice(0, 6)}`, dir = folder || scanFolder(name);
  const got = await scanPhone({ serial: phone.serial, incident, copy, dir, onStep, run, now, signal });
  const record = { format: 'fraud-intelligence-phone-scan/1', tool: `fraud-intelligence ${await toolVersion()}`, adb: version, started, ended: new Date(now()).toISOString(), consent, serial_hash: sha256(`${consent.owner || consent.order}|${phone.serial}`), serial_end: phone.serial.slice(-4), phone: packPhone(got.phone), commands: got.commands, copied: got.copied, files: got.files };
  await writeFile(path.join(dir, 'scan.json'), JSON.stringify(record));
  return { record, dir };
}
const toolVersion = async () => { try { return JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')).version; } catch { return ''; } };
