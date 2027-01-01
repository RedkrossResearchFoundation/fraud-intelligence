// Checks an Android phone on a USB cable, from the command line: npm run phone-scan
// Use it on a computer in the field that does not run the whole site. It writes one file, and can send it to your own site.
//
//   npm run phone-scan                                        asks a few questions, scans, writes phone-scans/<time>/scan.json
//   npm run phone-scan -- --send https://your-site.example    also sends the file to that site's forensics desk (asks for the admin token)
//   npm run phone-scan -- --send http://localhost:3000 --file phone-scans/<time>/scan.json     sends a scan made earlier
// More: --by "name" --owner "name" --order "memo no. and date" --purpose "why" --incident 2026-12-15 --no-copy
//
// It only reads. Messages, photos, contacts and call lists are not touched. The owner has to agree, or there has to be a written order.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { prepareEnv } from './dev-server.mjs';
import { adbStatus, listPhones, recordScan } from '../lib/adb.js';
import { cleanConsent, cleanRecord, judgeRecord } from '../lib/scans.js';
import { FINDINGS, PHONE_LEVELS } from '../public/phone-text.js';
import { APP_LEVELS, FAMILIES } from '../public/phone-rules.js';

export function parse(argv) {
  const o = { copy: true }, names = ['send', 'file', 'by', 'owner', 'order', 'purpose', 'incident', 'token'];
  for (let i = 0; i < argv.length; i++) { const n = argv[i].replace(/^--/, ''); if (n === 'no-copy') o.copy = false; else if (names.includes(n) && argv[i].startsWith('--')) o[n] = String(argv[++i] ?? ''); }
  return o;
}
// The token and the scan are private, so they only travel over https, or stay on this computer.
export function siteAddress(text) {
  let u; try { u = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`); } catch { throw new Error('That is not a web address.'); }
  if (u.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)) throw new Error('Use an address that starts with https, so that nobody can read the scan on the way.');
  return u.origin;
}
export async function send(site, token, scan) {
  const res = await fetch(`${siteAddress(site)}/api/admin/lab`, { method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'save', scan }) }), data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `The site answered with an error (${res.status}).`);
  return data.scan;
}

async function main() {
  prepareEnv();
  const o = parse(process.argv.slice(2));
  let rl = null;
  const ask = async q => { rl ||= createInterface({ input: process.stdin, output: process.stdout }); return (await rl.question(`  ${q}: `)).trim(); };
  try {
    let scan;
    if (o.file) scan = JSON.parse(await readFile(o.file, 'utf8'));
    else {
      console.log('\nPhone check over a USB cable\n');
      const adb = await adbStatus();
      if (!adb.found) { console.log('  adb is not on this computer. Get "SDK Platform-Tools" from https://developer.android.com/tools/releases/platform-tools,\n  unzip it into this project so that there is a folder "platform-tools", and run this again.\n'); process.exitCode = 1; return; }
      const phones = await listPhones(), ready = phones.filter(p => p.state === 'ready');
      if (!ready.length) { console.log(phones.length ? '  The phone is on the cable but has not said yes. Unlock it and tap "Allow", then run this again.\n' : '  No phone was found. On the phone: Settings, About phone, tap "Build number" seven times, then Developer options, USB debugging on.\n  Connect the cable, tap "Allow", and run this again.\n'); process.exitCode = 1; return; }
      if (ready.length > 1) { console.log('  More than one phone is connected. Leave only one on the cable.\n'); process.exitCode = 1; return; }
      console.log(`  Phone: ${ready[0].model}, number ending ${ready[0].ends}\n`);
      const consent = { by: o.by || await ask('Your name'), purpose: o.purpose || await ask('Why is it checked') };
      if (o.order) Object.assign(consent, { basis: 'order', order: o.order });
      else { consent.owner = o.owner || await ask('Name of the owner of the phone'); consent.basis = 'owner'; consent.present = consent.agreed = /^(y|yes|haan|ha)$/i.test(await ask(`Is ${consent.owner} here, and do they agree to this check? yes or no`)); }
      const incident = o.incident || await ask('Day of the fraud, as 2026-12-31 (leave empty if not known)');
      cleanConsent(consent); console.log('');
      const { record, dir } = await recordScan({ id: ready[0].id, consent, incident: /^\d{4}-\d\d-\d\d$/.test(incident) ? incident : null, copy: o.copy, onStep: s => process.stdout.write(`\r  ${String(Math.round((100 * s.at) / s.of)).padStart(3)}%  ${`${s.what}${s.sub ? ` (${s.sub})` : ''}`.slice(0, 70).padEnd(72)}`) });
      scan = record; console.log(`\r  100%  Done${' '.repeat(72)}\n\n  Kept in ${path.relative(process.cwd(), dir)}`);
    }
    const clean = cleanRecord(scan), r = judgeRecord(clean);
    console.log(`\n  Result: ${PHONE_LEVELS[r.level][0]}\n`);
    for (const f of r.findings) console.log(`  [${f.level}] ${FINDINGS[f.id].title[0]}${f.detail ? ` (${f.detail})` : ''}\n      ${FINDINGS[f.id].act[0]}`);
    for (const a of r.apps.filter(x => x.level >= 2)) console.log(`\n  ${a.label || a.package}  (${a.package})\n      ${APP_LEVELS[a.level][0]}. ${FAMILIES[a.family][0]}. Installed ${a.first || 'at an unknown time'}.`);
    if (o.send) { const token = o.token || process.env.ADMIN_TOKEN || await ask('Admin token of the site'), saved = await send(o.send, token, scan); console.log(`\n  Sent. It is on the forensics desk as ${saved.ref}.`); }
    console.log('\n  Now switch USB debugging off again on the phone.\n');
  } finally { if (rl) rl.close(); }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(err => { console.error(`\n  ${err.message}\n`); process.exit(1); });
