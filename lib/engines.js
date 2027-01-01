// The bridge to the AI employees: the Python engines in the folder engines/. They run beside this site, on the same computer. start.bat and start.sh
// start both; start-engines.bat and start-engines.sh start the engines alone. A case goes to them and nowhere else: only an address on this computer is accepted.
import { readFile as readDisk } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { HttpError } from './http.js';
import { bareCase } from './cases.js';
import { listEvidence, fileOf } from './evidence.js';
import { modelFor } from './models.js';
import { log } from './intel.js';

const KEY_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../engines/.local/token');
const HOW = 'Start everything with start.bat (Windows) or start.sh (Mac and Linux), and leave that window open.';

export function enginesUrl(env = process.env) {
  let u; try { u = new URL(String(env.ENGINES_URL || '').trim() || `http://127.0.0.1:${env.ENGINES_PORT || 8140}`); } catch { return null; }
  return ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname) && u.protocol === 'http:' ? u.origin : null;
}
const key = async (env = process.env) => String(env.ENGINES_TOKEN || await readDisk(KEY_FILE, 'utf8').catch(() => '')).trim();

// A person who signed in on this site with a key of their own keeps their name and role with the engines. The owner's token stays the owner.
export const asHeader = p => p && p.id && p.name && ['viewer', 'investigator', 'lead'].includes(p.role) ? { 'x-engines-as': `${encodeURIComponent(String(p.name).slice(0, 80))}|${p.role}` } : {};

async function ask(where, options = {}, person = null) {
  const base = enginesUrl();
  if (process.env.VERCEL) throw new HttpError(400, 'The engines run only on your own computer.');
  if (!base) throw new HttpError(400, 'ENGINES_URL must be an address on this computer.');
  let r;
  try { r = await fetch(base + where, { ...options, headers: { 'x-engines-token': await key(), ...asHeader(person), ...(options.body ? { 'content-type': 'application/json' } : {}) } }); }
  catch (err) { if (err.name === 'AbortError') throw err; throw new HttpError(503, `The engines are not running. ${HOW}`); }
  if (r.status === 401) throw new HttpError(503, 'The engines use another key. Close both windows and start both again from the same folder.');
  if (!r.ok) throw new HttpError(r.status === 409 ? 409 : 502, (await r.json().catch(() => null))?.error || 'The engines answered with an error.');
  return r;
}

// Are they there, which AI do they use, and which reports of this case do they keep?
export async function enginesState(case_id) {
  try {
    const c = await bareCase(case_id), signal = AbortSignal.timeout(6000), [s, r] = await Promise.all([ask('/api/state', { signal }).then(x => x.json()), ask(`/api/runs?ref=${encodeURIComponent(c.ref)}`, { signal }).then(x => x.json())]);
    return { ready: true, page: enginesUrl(), engines: s.engines.length, ai: s.ai, history: (s.history || []).slice(0, 40).map(x => ({ seconds: Number(x.seconds) || 0, mode: String(x.mode || ''), ai: !!x.ai, live: !!x.live, tools: !!x.tools })), missing: s.libraries.filter(l => !l.here).map(l => `${l.name} (${l.for})`), runs: r.runs.slice(0, 5) };
  } catch (err) { if (err.status === 404) throw err; return { ready: false, why: err.status ? err.message : `The engines did not answer. ${HOW}` }; }
}

// What the desk shows. The whole report stays with the engines.
export function brief(r) {
  const by = new Map(r.findings.map(f => [f.id, f])), slim = i => { const f = by.get(i); return f && { id: f.id, engine: f.engine, no: f.no, text: f.text, grade: f.grade, type: f.type, state: f.state, level: f.level, quote: f.quote, source: r.sources.find(s => s.id === f.source)?.name || '', by: f.by, via: f.via, dispute: f.dispute, ai: f.ai, checks: f.checks }; };
  return {
    id: r.id, made: r.made, seconds: r.seconds, live: r.live, level: r.level, lead: r.lead, counts: r.counts,
    ai: { ready: r.ai.ready, model: r.ai.model, why: r.ai.why, judged: r.ai.check_judged, left: r.ai.check_left },
    objective: r.plan.objective, mode: r.mode.say, stop: r.stop.say, limits: r.plan.policy.limits, policy: r.plan.policy.why,
    team: { chief: r.plan.chief, departments: r.plan.departments.length, staff: r.plan.departments.reduce((a, d) => a + d.teams.reduce((b, t) => b + t.staff.length, 0), 0), stayed: r.plan.stayed.length, handovers: r.handovers.map(x => `${x.from} gave ${x.what} to ${x.to}`) },
    jarvis: r.jarvis, next: r.next.slice(0, 5), review: r.review, sure: r.supervisors.quality.concat(r.supervisors.rules),
    summary: r.summary, top: r.top.map(slim).filter(Boolean), choices: r.choices.map(slim).filter(Boolean),
    keys: r.keys.slice(0, 12).map(k => ({ value: k.value, engines: k.engines, why: k.why[0] })), needs: r.needs.slice(0, 6),
    changed: r.changed || null, page: `${enginesUrl()}/#run=${r.id}`, board: `${enginesUrl()}/board#run=${r.id}`,
    outside: { asked: (r.outside?.asked || []).map(x => ({ tool: String(x.tool), questions: Number(x.questions) || 0, by: String(x.by || '') })), kept_back: (r.outside?.kept_back || []).length > 0 },
    // where the time went: step by step, and the slowest employees
    timing: r.timing ? { steps: (r.timing.steps || []).map(x => ({ what: String(x.what), seconds: Number(x.seconds) || 0 })), slowest: (r.timing.slowest || []).slice(0, 5).map(x => ({ code: String(x.code), ms: Number(x.ms) || 0 })) } : null
  };
}

export async function enginesReport(id) { return brief(await (await ask(`/api/runs/${Number(id) || 0}`)).json()); }

// Sends the story and the files, and passes on each step. The last step is the brief report.
export async function* runEngines(case_id, { who, person = null, live = false, ai = true, all = false, mode = 'balanced', signal } = {}) {
  const c = await bareCase(case_id), list = await listEvidence(c.id), m = await modelFor('investigate').catch(() => null), files = [];
  for (const e of list) {
    const f = await fileOf(e.id, who, 'read by the engines'); files.push({ name: f.name, data: f.bytes.toString('base64') });
    // What a person or the AI read from a picture goes along as text, under a name that says so.
    if (e.kind === 'picture' && e.text) files.push({ name: `${e.ref} text read from ${f.name}.txt`, data: Buffer.from(e.text).toString('base64') });
  }
  const own = [...c.entities.filter(e => e.role === 'complainant').map(e => e.value), c.complainant?.contact].filter(Boolean);
  const res = await ask('/api/run', { method: 'POST', signal, body: JSON.stringify({ text: c.narrative, title: c.title, ref: c.ref, own, files, mode, live: live === true, ai: ai !== false && m?.how !== 'switched_off', all: all === true, model: m?.ready && m.local ? m.name : null }) }, person);
  const reader = res.body.getReader(), decoder = new TextDecoder(); let held = '';
  for (;;) {
    const { value, done } = await reader.read(); held += done ? decoder.decode() : decoder.decode(value, { stream: true });
    const parts = held.split('\n'); held = done ? '' : parts.pop();
    for (const p of parts) {
      if (!p.trim()) continue;
      const x = JSON.parse(p);
      if (x.type === 'error') throw new HttpError(502, x.error);
      if (x.type === 'done') { await log('engines.run', { case: c.ref, findings: x.report.counts.findings, engines: x.report.counts.engines, live: x.report.live }); yield { type: 'done', report: brief(x.report) }; return; }
      yield x;
    }
    if (done) throw new HttpError(502, 'The engines stopped before they were finished.');
  }
}
