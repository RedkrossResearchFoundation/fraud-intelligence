// What the agent leaves behind: every run with its steps, what it proposed and who decided, and what people taught it.
import { randomUUID } from 'node:crypto';
import { query } from './db.js';
import { HttpError } from './http.js';
import { updateCase, reviseNarrative, bareCase } from './cases.js';
import { saveMark, log } from './intel.js';
import { redactCase } from './entities.js';
import { CASE_TYPES } from './playbooks.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, iso = v => (v instanceof Date ? v.toISOString() : v || null);
const need = (id, what) => { if (!UUID.test(String(id || ''))) throw new HttpError(404, `No ${what} has that ID.`); return id; };
export const PROPOSALS = { note: 'Add a note to the case', case_type: 'Change the kind of case', amount: 'Set the amount that was lost', identifiers: 'Add identifiers to the story', watch: 'Put an identifier on the watchlist', status: 'Change the status', checklist: 'Tick steps that are done' };

// ---- Runs ----
export const newRunRef = () => `A-${new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10).replace(/-/g, '')}-${randomUUID().slice(0, 4).toUpperCase()}`;
export async function openRun({ id, ref, case_id, who, goal, team }) { await query('insert into agent_runs (id, ref, case_id, who, goal, team, status) values ($1, $2, $3, $4, $5, $6, \'working\')', [id, ref, case_id, who, redactCase(goal || ''), team]); }
export async function closeRun(id, { status, model = null, steps = [], report = null, ms = 0 }) { await query('update agent_runs set status = $2, model = $3, steps = $4::jsonb, report = $5::jsonb, ms = $6 where id = $1', [id, status, model, JSON.stringify(steps), report ? JSON.stringify(report) : null, Math.round(ms)]); }
const runRow = r => ({ id: r.id, ref: r.ref, case_id: r.case_id, case_ref: r.case_ref, case_title: r.case_title, created_at: iso(r.created_at), who: r.who, goal: r.goal, team: r.team, model: r.model, status: r.status, ms: r.ms });
export async function listRuns({ case_id, limit = 30 } = {}) {
  const rows = await query(`select r.id, r.ref, r.case_id, r.created_at, r.who, r.goal, r.team, r.model, r.status, r.ms, c.ref as case_ref, c.title as case_title, jsonb_array_length(r.steps) as n from agent_runs r join cases c on c.id = r.case_id ${UUID.test(String(case_id || '')) ? 'where r.case_id = $2' : ''} order by r.created_at desc limit $1`, UUID.test(String(case_id || '')) ? [limit, case_id] : [limit]);
  return rows.map(r => ({ ...runRow(r), steps: Number(r.n) || 0 }));
}
export async function getRun(id) {
  const r = (await query('select r.*, c.ref as case_ref, c.title as case_title from agent_runs r join cases c on c.id = r.case_id where r.id = $1', [need(id, 'run')]))[0];
  if (!r) throw new HttpError(404, 'No run has that ID.');
  return { ...runRow(r), steps: r.steps || [], report: r.report || null, proposals: await listProposals({ run_id: id, status: 'all' }) };
}

// ---- Proposals ----
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const essence = (kind, p) => (kind === 'note' ? 'note' : kind === 'identifiers' ? String(p.text).replace(/\s+/g, ' ') : p);
export async function saveProposals(run_id, case_id, list) {
  const old = await query('select kind, payload, status from agent_proposals where case_id = $1', [case_id]); let kept = 0;
  // The newest note replaces one that nobody has decided on. Anything already waiting or decided for this case is not proposed again.
  await query('delete from agent_proposals where case_id = $1 and kind = \'note\' and status = \'waiting\'', [case_id]);
  for (const p of list.slice(0, 20)) {
    if (p.kind !== 'note' && old.some(o => o.kind === p.kind && same(essence(o.kind, o.payload), essence(p.kind, p.payload)))) continue;
    await query('insert into agent_proposals (id, run_id, case_id, kind, payload, why) values ($1, $2, $3, $4, $5::jsonb, $6)', [randomUUID(), run_id, case_id, p.kind, JSON.stringify(p.payload), p.why]); kept++;
  }
  return kept;
}
const propRow = r => ({ id: r.id, run_id: r.run_id, case_id: r.case_id, case_ref: r.case_ref, case_title: r.case_title, created_at: iso(r.created_at), kind: r.kind, title: PROPOSALS[r.kind] || r.kind, payload: r.payload, why: r.why, status: r.status, decided_by: r.decided_by, decided_at: iso(r.decided_at), reason: r.reason });
export async function listProposals({ status = 'waiting', case_id, run_id, limit = 100 } = {}) {
  const where = [], params = [limit], put = (sql, v) => { params.push(v); where.push(`${sql} $${params.length}`); };
  if (['waiting', 'approved', 'rejected'].includes(status)) put('p.status =', status);
  if (UUID.test(String(case_id || ''))) put('p.case_id =', case_id); if (UUID.test(String(run_id || ''))) put('p.run_id =', run_id);
  return (await query(`select p.*, c.ref as case_ref, c.title as case_title from agent_proposals p join cases c on c.id = p.case_id ${where.length ? `where ${where.join(' and ')}` : ''} order by p.created_at desc limit $1`, params)).map(propRow);
}
// A person decides. "text" is their corrected wording for a note or for identifiers. A correction or a reason teaches the agent.
export async function decide({ id, yes, text, reason, teach }, who) {
  const r = (await query('select p.*, c.ref as case_ref, c.title as case_title from agent_proposals p join cases c on c.id = p.case_id where p.id = $1', [need(id, 'proposal')]))[0];
  if (!r) throw new HttpError(404, 'No proposal has that ID.');
  // Claimed first, in one step, so that two people who click at the same moment cannot do it twice.
  const claimed = await query('update agent_proposals set status = $2, decided_by = $3, decided_at = now(), reason = $4 where id = $1 and status = \'waiting\' returning id', [id, yes ? 'approved' : 'rejected', who, redactCase(String(reason || '').trim().slice(0, 500)) || null]);
  if (!claimed.length) throw new HttpError(409, `This was already ${r.status === 'waiting' ? 'decided' : r.status}${r.decided_by ? ` by ${r.decided_by}` : ''}.`);
  const own = typeof text === 'string' && ['note', 'identifiers'].includes(r.kind) ? text.trim().slice(0, 1900) : '', p = own ? { ...r.payload, text: own } : r.payload;
  if (yes) {
    try {
      if (r.kind === 'note') await updateCase(r.case_id, { note: p.text });
      else if (r.kind === 'case_type') await updateCase(r.case_id, { case_type: p.case_type });
      else if (r.kind === 'amount') await updateCase(r.case_id, { amount_lost: p.amount_lost });
      else if (r.kind === 'status') await updateCase(r.case_id, { status: p.status });
      else if (r.kind === 'checklist') await updateCase(r.case_id, { checklist: Object.fromEntries(p.steps.map(s => [s, true])) });
      else if (r.kind === 'identifiers') { const c = await bareCase(r.case_id); await reviseNarrative(r.case_id, `${c.narrative}\n\n${p.text}`); }
      else if (r.kind === 'watch') await saveMark({ kind: p.kind, value: p.value, status: 'watch', note: `Proposed by the agent in case ${r.case_ref}, approved by ${who}.` });
      else throw new HttpError(400, 'That kind of proposal is not known.');
      if (own) await query('update agent_proposals set payload = $2::jsonb where id = $1', [id, JSON.stringify(p)]);
    } catch (err) { await query('update agent_proposals set status = \'waiting\', decided_by = null, decided_at = null where id = $1', [id]); throw err; }
  }
  await log(yes ? 'agent.approved' : 'agent.rejected', { kind: r.kind, case: r.case_ref });
  if (teach && String(reason || '').trim().length >= 5) await addLesson({ text: reason, about: (await bareCase(r.case_id)).case_type }, who);
  return { id, status: yes ? 'approved' : 'rejected', case_id: r.case_id };
}

// ---- Lessons ----
export const listLessons = async about => (await query(`select * from agent_lessons ${about ? 'where about in (\'all\', $1)' : ''} order by created_at desc limit ${about ? 8 : 100}`, about ? [about] : [])).map(r => ({ id: r.id, at: iso(r.created_at), who: r.who, about: r.about, about_name: r.about === 'all' ? 'All cases' : CASE_TYPES[r.about] || r.about, text: r.text }));
export async function addLesson({ text, about }, who) {
  const t = redactCase(String(text || '').replace(/[<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400)), a = about === 'all' || !about ? 'all' : about;
  if (t.length < 5) throw new HttpError(400, 'Write the lesson in a few words.');
  if (a !== 'all' && !Object.hasOwn(CASE_TYPES, a)) throw new HttpError(400, 'That case type is not known.');
  if ((await query('select count(*)::int as n from agent_lessons'))[0].n >= 200) throw new HttpError(400, 'There are already 200 lessons. Remove old ones first.');
  await query('insert into agent_lessons (id, who, about, text) values ($1, $2, $3, $4)', [randomUUID(), who, a, t]);
}
export async function removeLesson(id) { await query('delete from agent_lessons where id = $1', [need(id, 'lesson')]); }
