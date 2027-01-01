// Admin only: the forensics desk. Phone scans, app analysis and the choice of AI model.
// GET    /api/admin/lab?view=phone                     is adb here, and which phones are on the cable (only on your own computer)
// GET    /api/admin/lab?view=scans&limit=30&offset=0   saved scans
// GET    /api/admin/lab?view=scan&id=...               one scan with its findings, drafts and AI notes
// GET    /api/admin/lab?view=models                    models, choices and test marks
// POST   /api/admin/lab  {"action": ...}
//   scan   {phone, consent, incident, copy, case_id}   reads the phone on the cable and saves the scan; one JSON object per line as it goes
//   save   {scan, case_id}                             a scan file made on another computer (npm run phone-scan)
//   check  {id}                                        the AI looks at each app that stands out, then at the whole phone; one object per line
//   app    {facts}                                     the AI reads the facts of one app file
//   update {id, case_id, note}
//   choose {task, model}    test {model}    pull {model}
// DELETE /api/admin/lab?id=...                         removes a saved scan
// /api/admin/agent and /api/admin/evidence are answered here too (desk=agent, desk=evidence): see lib/agent-api.js and lib/evidence-api.js
import { json, fail, handle, methodNotAllowed, adminCheck, readJson, clampInt, sameSite, HttpError, lines } from '../../lib/http.js';
import { agentApi } from '../../lib/agent-api.js';
import { evidenceApi } from '../../lib/evidence-api.js';
import { saveScan, getScan, listScans, updateScan, deleteScan, cleanConsent, saveAiNotes } from '../../lib/scans.js';
import { modelFor, modelState, chooseModel, testModel, pullModel, TASKS } from '../../lib/models.js';
import { caseAiAllowed, NOT_READY } from '../../lib/cases.js';
import { analyseApp, readPhoneAi } from '../../lib/app-ai.js';
import { cleanFacts } from '../../public/apk.js';
import { record } from '../../lib/metrics.js';

const onHosting = () => Boolean(process.env.VERCEL);
const HERE_ONLY = 'A phone can only be read on your own computer. Run this site there with start.bat, or run "npm run phone-scan" there and add the file here.';

// The model for investigation work, or a plain reason why there is none. Case facts go to a hosted model only when CASE_AI_CLOUD=1.
async function investigator() {
  const may = caseAiAllowed();
  if (!may.ok) throw new HttpError(409, may.reason);
  const m = await modelFor('investigate');
  if (!m.ready) throw new HttpError(503, NOT_READY[m.how] || 'The AI is not ready.');
  return m;
}
const whereOf = (a, phone) => ({ phone: true, system: a.system, installer: a.installer, granted: null, near: a.near, special: { accessibility: phone.access.includes(a.package), notifications: phone.notif.includes(a.package), admin: phone.admins.includes(a.package), sms: phone.sms === a.package, keyboard: phone.keyboard === a.package } });
const bareFacts = p => ({ package: p.package, label: '', file: { name: '' }, permissions: [...new Set([...p.requested, ...p.granted])], services: [], receivers: [], mentions: [], activities: p.icon === false ? 1 : 0, launcher: p.icon !== false, target_sdk: p.target, hidden: [], oddities: [], addresses: [], hosts: [], signing: { certs: [] } });

let scanning = false;
async function scanHere(request, body) {
  if (onHosting()) return fail(400, HERE_ONLY);
  const consent = cleanConsent(body.consent), incident = /^\d{4}-\d\d-\d\d$/.test(body.incident) ? body.incident : null;
  if (scanning) return fail(409, 'A scan is already running.');
  scanning = true;
  return lines(request, async (send, signal) => {
    try {
      const { recordScan } = await import('../../lib/adb.js'), started = performance.now();
      const { record: scan, dir } = await recordScan({ id: String(body.phone || ''), consent, incident, copy: body.copy !== false, signal, onStep: step => send({ type: 'step', ...step }) });
      const saved = await saveScan(scan, { case_id: body.case_id || null });
      await record('phone_scan.completed', 1, { level: String(saved.level), from: 'cable' });
      await record('phone_scan.duration_ms', performance.now() - started, {});
      return { type: 'done', id: saved.id, ref: saved.ref, level: saved.level, folder: dir.split(/[\\/]/).slice(-2).join('/') };
    } finally { scanning = false; }
  });
}

async function checkWithAi(request, body) {
  const scan = await getScan(body.id), model = await investigator(), phone = scan.record.phone;
  const looked = scan.result.apps.filter(a => a.level >= 2).slice(0, 6), of = looked.length + 1;
  return lines(request, async (send, signal) => {
    const notes = { at: new Date().toISOString(), model: model.label, apps: [], phone: null };
    for (const [i, a] of looked.entries()) {
      if (signal.aborted) return null;
      send({ type: 'step', at: i, of, what: `Reading ${a.label || a.package}` });
      const own = phone.apps.find(x => x.package === a.package), row = { package: a.package, label: a.label };
      try { row.ai = (await analyseApp(own.apk || bareFacts(own), whereOf({ ...own, near: a.near }, phone), { model: model.name || undefined })).ai; } catch (err) { row.error = String(err.message).slice(0, 200); }
      notes.apps.push(row); send({ type: 'app', ...row });
    }
    if (signal.aborted) return null;
    send({ type: 'step', at: of - 1, of, what: 'Putting it together' });
    try { notes.phone = await readPhoneAi(scan.result, { incident: phone.incident }, { model: model.name || undefined }); } catch (err) { notes.phone = { error: String(err.message).slice(0, 200) }; }
    if (notes.phone.error && notes.apps.every(a => a.error)) throw new HttpError(502, `The AI could not read this scan: ${notes.phone.error}`);
    await saveAiNotes(scan.id, notes);
    await record('phone_scan.ai_checked', 1, { apps: String(notes.apps.length) });
    return { type: 'done', notes };
  });
}

export default {
  fetch: handle(async (request) => {
    const denied = await adminCheck(request);
    if (denied) return denied;
    if (!sameSite(request)) return fail(403, 'This endpoint only accepts requests from its own site.');
    const url = new URL(request.url), p = url.searchParams, desk = p.get('desk');
    if (desk === 'agent' || url.pathname.endsWith('/agent')) return agentApi(request, p);
    if (desk === 'evidence' || url.pathname.endsWith('/evidence')) return evidenceApi(request, p);
    if (request.method === 'GET') {
      const view = p.get('view') || 'scans';
      if (view === 'phone') {
        if (onHosting()) return json({ here: false, reason: HERE_ONLY });
        const { adbStatus, listPhones } = await import('../../lib/adb.js'), adb = await adbStatus();
        return json({ here: true, adb, scanning, phones: adb.found ? (await listPhones().catch(() => [])).map(({ serial, ...rest }) => rest) : [] });   // the full serial number stays on the server
      }
      if (view === 'scans') return json(await listScans({ limit: clampInt(p.get('limit'), 1, 100, 30), offset: clampInt(p.get('offset'), 0, 100000, 0) }));
      if (view === 'scan') return json({ scan: await getScan(p.get('id')) });
      if (view === 'models') return json(await modelState());
      return fail(400, 'That view is not known.');
    }
    if (request.method === 'DELETE') { await deleteScan(p.get('id')); return json({ deleted: true }); }
    if (request.method !== 'POST') return methodNotAllowed('GET, POST, DELETE');
    const body = await readJson(request, 4 * 1024 * 1024);
    switch (body.action) {
      case 'scan': return scanHere(request, body);
      case 'save': { const scan = await saveScan(body.scan, { case_id: body.case_id || null }); await record('phone_scan.completed', 1, { level: String(scan.level), from: 'file' }); return json({ scan }, scan.already ? 200 : 201); }
      case 'check': return checkWithAi(request, body);
      case 'app': {
        const facts = cleanFacts(body.facts);
        if (!facts) return fail(400, 'The facts about the app are missing.');
        const model = await investigator();
        try { const r = await analyseApp(facts, {}, { model: model.name || undefined }); return json({ ai: r.ai, model: model.label }); } catch (err) { return fail(502, `The AI could not read this app: ${String(err.message).slice(0, 200)}`); }
      }
      case 'update': return json({ scan: await updateScan(body.id, { ...(body.case_id !== undefined ? { case_id: body.case_id } : {}), ...(typeof body.note === 'string' ? { note: body.note } : {}) }) });
      case 'choose': await chooseModel(String(body.task || ''), body.model); return json(await modelState());
      case 'test': {
        if (onHosting()) return fail(400, 'Models are tested on the computer that runs them.');
        const name = String(body.model || '');
        return lines(request, async send => ({ type: 'done', result: await testModel(name, { onStep: s => send({ type: 'step', ...s }) }) }));
      }
      case 'pull': {
        if (onHosting()) return fail(400, 'Models can only be downloaded on the computer that runs them.');
        return lines(request, async (send, signal) => { for await (const s of pullModel(String(body.model || ''), { signal })) send({ type: 'pull', ...s }); return { type: 'done' }; });
      }
      default: return fail(400, `Action must be one of: scan, save, check, app, update, choose, test, pull. Jobs: ${Object.keys(TASKS).join(', ')}.`);
    }
  })
};
