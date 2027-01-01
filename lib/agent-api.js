// /api/admin/agent : the agent desk.
// GET  ?view=today | proposals | runs[&case=ID] | run&id=ID | lessons | score | engines&case=ID | engines-report&id=N
// POST {action: 'run', case_id, goal, team: 'team'|'one', ai: 'auto'|'off'}   one JSON object per line as it works; closing the connection stops it
//      {action: 'decide', id, yes, text, reason, teach}   {action: 'lesson', text, about}   {action: 'forget', id}
//      {action: 'message', case_id, text}   a message for the person who handed the case over
//      {action: 'score', ai: 'auto'|'off'}   {action: 'brief'}
//      {action: 'engines', case_id, live, ai, all}   sends the case to the Python engines on this computer (lib/engines.js)
import { randomUUID } from 'node:crypto';
import { json, fail, methodNotAllowed, requireRole, caller, readJson, clampInt, lines, HttpError } from './http.js';
import { work } from './agent.js';
import { openRun, closeRun, saveProposals, listRuns, getRun, listProposals, decide, listLessons, addLesson, removeLesson, newRunRef } from './agent-store.js';
import { bareCase, updateCase } from './cases.js';
import { CASE_TYPES } from './playbooks.js';
import { modelFor } from './models.js';
import { getBrief, briefText } from './brief.js';
import { score, scores, VERSION } from './agent-score.js';
import { log } from './intel.js';
import { enginesState, enginesReport, runEngines } from './engines.js';
import { record } from './metrics.js';

const busy = new Set();
async function runNow(request, body) {
  const who = caller(request).name, c = await bareCase(body.case_id), team = body.team === 'one' ? 'one' : 'team', id = randomUUID(), ref = newRunRef();
  if (busy.has(c.id)) return fail(409, 'The agent is already working on this case.');
  busy.add(c.id);
  return lines(request, async (send, signal) => {
    const steps = []; let end = null, model = null; const began = Date.now();
    try {
      await openRun({ id, ref, case_id: c.id, who, goal: String(body.goal || '').slice(0, 400), team });
      send({ type: 'run', id, ref });
      for await (const e of work(c.id, { goal: body.goal, team, model: body.ai === 'off' ? 'off' : 'auto', signal, ref, lessons: await listLessons(c.case_type) })) {
        if (e.type === 'start') model = e.model; if (e.type === 'step') steps.push(e); if (e.type === 'done' || e.type === 'stopped') { end = e; break; }
        send(e);
      }
      if (!end || end.type === 'stopped' || signal.aborted) { await closeRun(id, { status: 'stopped', model, steps, ms: Date.now() - began }); return { type: 'stopped', id }; }
      await closeRun(id, { status: 'done', model, steps, report: { ...end.report, mode: end.mode }, ms: end.ms }); await saveProposals(id, c.id, end.proposals);
      await log('agent.run', { case: c.ref, run: ref, steps: steps.length, model: model || 'rules' }); await record('agent.finished', 1, { mode: end.mode, team }); await record('agent.duration_ms', end.ms, { mode: end.mode });
      return { type: 'done', run: await getRun(id) };
    } catch (err) { await closeRun(id, { status: 'failed', model, steps, ms: Date.now() - began }).catch(() => {}); throw err; } finally { busy.delete(c.id); }
  });
}
export async function agentApi(request, p) {
  const who = caller(request).name;
  if (request.method === 'GET') {
    const view = p.get('view') || 'today', case_id = p.get('case') || undefined;
    if (view === 'today') { const b = await getBrief(); return json({ brief: b, text: briefText(b), model: await modelFor('agent') }); }
    if (view === 'proposals') return json({ proposals: await listProposals({ status: p.get('status') || 'waiting', case_id }) });
    if (view === 'runs') return json({ runs: await listRuns({ case_id, limit: clampInt(p.get('limit'), 1, 100, 30) }), ...(case_id ? { proposals: await listProposals({ case_id }) } : {}), model: await modelFor('agent') });
    if (view === 'run') return json({ run: await getRun(p.get('id')) });
    if (view === 'lessons') return json({ lessons: await listLessons(), types: CASE_TYPES });
    if (view === 'score') return json({ scores: await scores(), version: VERSION, model: await modelFor('agent') });
    if (view === 'engines') return json(await enginesState(case_id));
    if (view === 'engines-report') return json({ report: await enginesReport(p.get('id')) });
    return fail(400, 'That view is not known.');
  }
  if (request.method !== 'POST') return methodNotAllowed('GET, POST');
  const body = await readJson(request, 32 * 1024);
  switch (body.action) {
    case 'run': return runNow(request, body);
    case 'engines': {
      const c = await bareCase(body.case_id);
      return lines(request, async (send, signal) => { for await (const e of runEngines(c.id, { who, person: caller(request), live: body.live === true, ai: body.ai !== false, all: body.all === true, mode: ['fast', 'balanced', 'everyone', 'verification', 'local'].includes(body.mode) ? body.mode : 'balanced', signal })) { if (e.type === 'done') return e; send(e); } return null; });
    }
    case 'decide': return json(await decide({ ...body, yes: body.yes === true }, who));
    case 'lesson': await addLesson(body, who); return json({ lessons: await listLessons() }, 201);
    case 'forget': { const no = requireRole(request, 'lead'); if (no) return no; await removeLesson(body.id); return json({ lessons: await listLessons() }); }
    case 'message': return json({ case: await updateCase(body.case_id, { desk_message: body.text }) });
    case 'brief': { const b = await getBrief({ fresh: true }); return json({ brief: b, text: briefText(b) }); }
    case 'score': {
      if (process.env.VERCEL && body.ai !== 'off') throw new HttpError(400, 'Models are scored on the computer that runs them.');
      return lines(request, async (send, signal) => { let last = null; for await (const e of score({ model: body.ai === 'off' ? 'off' : 'auto', signal })) { if (e.type === 'done') last = e; else send(e); } return last ? { type: 'done', scores: await scores() } : { type: 'stopped' }; });
    }
    default: return fail(400, 'Action must be one of: run, engines, decide, lesson, forget, message, brief, score.');
  }
}
