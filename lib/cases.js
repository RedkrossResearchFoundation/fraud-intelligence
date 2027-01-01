// The case desk: a private working record for each complaint a help desk takes in.
// A case holds what the complainant said, what the rules found in it, the identifiers named in it,
// a checklist of what to do, and the caseworker's notes. It is reached only through the admin API.
//
// What this does not do: it does not look up people, it asks no outside service, and it does not decide who is guilty.
// Comparing the other side's identifiers with earlier cases is done on this database only (lib/intel.js).
// It organises the complaint so that the right report reaches the bank, the portal and the police quickly.
import { randomUUID, randomInt } from 'node:crypto';
import { query } from './db.js';
import { analyse, MAX_CHARS } from './engine.js';
import { readStory, situationByKey } from './assess.js';
import { extractEntities, redactCase, largestAmount, LINK_KINDS } from './entities.js';
import { CASE_TYPES, suggestType, playbookFor, stepIds, draftComplaint, draftBankLetter, draftHoldLetter } from './playbooks.js';
import { aiCaseNotes, aiConfigured, aiIsLocal } from './ai.js';
import { modelFor } from './models.js';
import { scansOfCase } from './scans.js';
import { activeRules, CHANNELS } from './store.js';
import { readRoles, networkForCase } from './intel.js';
import { isNeutral } from './clues.js';
import { matrix, briefTechnique, patternByKey, techniqueById, studyByKey, studyOfPattern, briefStudy, solvesOf, briefSolve, solveById } from './matrix.js';
import { HttpError, currentPerson } from './http.js';

export const CASE_STATUSES = ['open', 'reported', 'waiting', 'closed'];
const NARRATIVE_MAX = 12000;

const iso = v => (v instanceof Date ? v.toISOString() : v ? new Date(v).toISOString() : null);
const text = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const isUuid = v => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const need = id => { if (!isUuid(id)) throw new HttpError(400, 'That case ID is not valid.'); };

// Whether case text may be sent to the AI. A model on this computer: yes. A hosted model: only if CASE_AI_CLOUD=1 says so.
export const NOT_READY = { switched_off: 'The AI is switched off for investigation work. Change it on the forensics desk, under "AI model".', not_running: 'Ollama is not running on this computer. Start it and try again.', cannot_see: 'No installed model can look at pictures. gemma3:4b and gemma4 can. Download one on the forensics desk, or type the text yourself.', no_model: 'No AI model is installed in Ollama yet.', off: 'No AI model is set up.' };
export function caseAiAllowed(env = process.env) {
  if (!aiConfigured(env)) return { ok: false, reason: 'No AI model is set up. The rules and the checklist work without one.' };
  if (aiIsLocal(env) || env.CASE_AI_CLOUD === '1') return { ok: true };
  return { ok: false, reason: 'Case text is only sent to an AI model that runs on this computer. Set up Ollama, or set CASE_AI_CLOUD=1 to allow a hosted model.' };
}

function cleanComplainant(v) {
  const src = v && typeof v === 'object' ? v : {};
  return { name: text(src.name, 80), contact: text(src.contact, 80), place: text(src.place, 80) };
}

function cleanAmount(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = typeof v === 'number' ? v : Number.parseFloat(String(v).replace(/[,\s₹]/g, ''));
  if (!Number.isFinite(n) || n < 0 || n > 1e12) throw new HttpError(400, 'The amount lost must be a number of rupees, or left empty.');
  return Math.round(n * 100) / 100;
}

// Checks what a caseworker typed for a new case. Throws HttpError(400) with a plain message.
export function cleanCase(body) {
  const raw = typeof body.narrative === 'string' ? body.narrative.replace(/\r\n?/g, '\n').trim() : '';
  if (raw.length < 30) throw new HttpError(400, 'Write what happened in at least 30 characters.');
  if (raw.length > NARRATIVE_MAX) throw new HttpError(400, `The write-up is too long. Keep it under ${NARRATIVE_MAX} characters and put the rest in notes.`);
  if (body.case_type !== undefined && body.case_type !== '' && !Object.hasOwn(CASE_TYPES, body.case_type)) throw new HttpError(400, 'That case type is not known.');
  return {
    raw, title: text(body.title, 120), complainant: cleanComplainant(body.complainant), incident_at: text(body.incident_at, 80) || null,
    channel: CHANNELS.includes(body.channel) ? body.channel : 'other', amount_lost: cleanAmount(body.amount_lost),
    case_type: body.case_type || null
  };
}

// What the rules make of a write-up: risk, warning signs, matrix patterns and techniques, and the identifiers named in it.
// The identifiers are read from the text as typed; the stored text then has card numbers, Aadhaar, PAN and codes removed.
export async function assess(raw) {
  let customRules = [];
  try { customRules = await activeRules(); } catch { /* the built-in rules still run */ }
  const full = analyse(raw, { customRules });
  const entities = extractEntities(raw);
  // The rules above read scam messages. A person who tells their own story, often in Hindi or Hinglish, uses other words, so when no
  // pattern was found the word lists of the help page are asked. Such a pattern is marked "words": it is a direction, not a finding.
  if (!full.patterns.length) {
    const key = readStory(raw, { customRules }).situations.find(k => k !== 'debit' && k !== 'other'), p = key && patternByKey.get(situationByKey.get(key).patterns[0]);
    if (p) full.patterns = [{ key: p.key, name: p.name, crime: p.crime, crime_name: matrix.crimes[p.crime], description: p.description, steps: p.steps.map(id => { const t = techniqueById.get(id); return { id: t.id, name: t.name, tactic_name: briefTechnique(t).tactic_name }; }), from: 'words' }];
  }
  const analysis = {
    engine: full.meta.engine, truncated: raw.length > MAX_CHARS,
    risk: full.risk, red_flags: full.red_flags.slice(0, 12),
    patterns: full.patterns.map(p => ({ ...(p.from ? { from: p.from } : {}), key: p.key, name: p.name, crime: p.crime, crime_name: p.crime_name, description: p.description, steps: p.steps.map(s => ({ id: s.id, name: s.name, tactic_name: s.tactic_name })) })),
    techniques: full.techniques.map(t => ({ id: t.id, name: t.name, tactic_name: t.tactic_name, detection: t.detection, mitigation: t.mitigation, law: t.law })),
    top_pattern: full.patterns[0]?.key || null
  };
  return { analysis, entities, narrative: redactCase(raw), suggested_type: suggestType(full) };
}

const newRef = (now = new Date()) => {
  const day = now.toISOString().slice(0, 10).replace(/-/g, '');
  const tail = Array.from({ length: 4 }, () => '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[randomInt(32)]).join('');
  return `C-${day}-${tail}`;
};

function row(r) {
  const type = Object.hasOwn(CASE_TYPES, r.case_type) ? r.case_type : 'other';
  return {
    id: r.id, ref: r.ref, created_at: iso(r.created_at), updated_at: iso(r.updated_at), status: r.status, title: r.title,
    narrative: r.narrative, complainant: r.complainant || {}, incident_at: r.incident_at, channel: r.channel,
    amount_lost: r.amount_lost === null || r.amount_lost === undefined ? null : Number(r.amount_lost),
    case_type: type, case_type_name: CASE_TYPES[type], analysis: r.analysis || {}, entities: r.entities || [],
    ai_notes: r.ai_notes || null, desk_message: r.desk_message || null, checklist: r.checklist || {}, notes: r.notes || []
  };
}

// Whose each identifier is gets worked out from the words around it; what a caseworker has set by hand is kept.
async function saveEntities(id, entities, narrative, complainant) {
  const kept = new Map((await query(`select kind, value, role from case_entities where case_id = $1 and role_by = 'person'`, [id])).map(r => [`${r.kind}|${r.value}`, r.role]));
  await query(`delete from case_entities where case_id = $1`, [id]);
  const seen = new Set();
  for (const e of entities) {
    const key = `${e.kind}|${e.value}`;
    if (!LINK_KINDS.includes(e.kind) || seen.has(key)) continue;
    seen.add(key);
    await query(`insert into case_entities (case_id, kind, value, role, role_by) values ($1, $2, $3, $4, $5) on conflict do nothing`, [id, e.kind, e.value, kept.get(key) || 'other', kept.has(key) ? 'person' : 'auto']);
  }
  await readRoles(id, narrative, entities, complainant || {});
}

// Other cases that name the same number, payment ID, account, link, email, wallet, handle or transaction reference.
// The complainant's own identifiers never count, and neither does a large public service that many honest messages name.
export async function linkedCases(id) {
  const rows = await query(
    `select c.id, c.ref, c.title, c.status, c.created_at, e.kind, e.value
       from case_entities mine
       join case_entities e on e.kind = mine.kind and e.value = mine.value and e.case_id <> mine.case_id
       join cases c on c.id = e.case_id
      where mine.case_id = $1 and mine.role = 'other' and e.role = 'other'
      order by c.created_at desc limit 200`, [id]);
  const byCase = new Map();
  for (const r of rows) {
    if (isNeutral(r.kind, r.value)) continue;
    if (!byCase.has(r.id)) byCase.set(r.id, { id: r.id, ref: r.ref, title: r.title, status: r.status, created_at: iso(r.created_at), shared: [] });
    byCase.get(r.id).shared.push({ kind: r.kind, value: r.value });
  }
  return [...byCase.values()].slice(0, 20);
}

// A case with everything the desk page shows: the playbook, progress, matching cases and the draft letters.
// A solved or studied case of the same kind, so the caseworker can see what worked. It follows the patterns the rules found;
// when they found none, it follows the kind of case. A case that is not yet clear gets none, because a wrong example misleads.
const TYPE_STUDY = {
  'payment-fraud': 'jamtarac', 'impersonation-threat': 'oswal', 'investment-job': 'hyd712', 'account-takeover': 'ghostcase',
  'identity-misuse': 'aepsclone', 'loan-app': 'loanhyd', 'image-abuse': 'sextortc', stalking: 'bullibai',
  'business-incident': 'aiims', crypto: 'bitfinexc', 'frozen-account': 'freezecase'
};
export function similarStudies(c) {
  const found = [], seen = new Set();
  for (const p of (c.analysis && c.analysis.patterns) || []) {
    const s = patternByKey.has(p.key) ? studyOfPattern(patternByKey.get(p.key)) : null;
    if (s && !seen.has(s.key)) { seen.add(s.key); found.push(s); }
  }
  if (!found.length && Object.hasOwn(TYPE_STUDY, c.case_type)) {
    const s = studyByKey(TYPE_STUDY[c.case_type]);
    found.push({ ...briefStudy(s), relation: 'closest', noticed: s.sensitive ? null : s.noticed, investigation: s.investigation, result: s.result, lesson: s.lesson });
  }
  return found.slice(0, 2);
}

// Solving plans for the caseworker: by the patterns found, else by the kind of case.
const TYPE_SOLVE = {
  'payment-fraud': 25, 'impersonation-threat': 1, 'investment-job': 120, 'account-takeover': 186, 'identity-misuse': 197, 'loan-app': 21,
  'image-abuse': 20, stalking: 200, 'business-incident': 185, crypto: 176, 'frozen-account': 28, other: 25
};
export function solvingPlans(c) {
  const found = new Map();
  for (const p of (c.analysis && c.analysis.patterns) || []) if (patternByKey.has(p.key)) for (const s of solvesOf(patternByKey.get(p.key))) found.set(s.id, s);
  if (!found.size) { const s = solveById(TYPE_SOLVE[c.case_type] || TYPE_SOLVE.other); found.set(s.id, s); }
  return [...found.values()].slice(0, 3).map(briefSolve);
}

async function full(c) {
  const playbook = playbookFor(c.case_type);
  const ids = stepIds(c.case_type);
  const done = [...ids].filter(id => c.checklist[id] === true).length;
  const marks = await query(
    `select e.kind, e.value, e.role, e.role_by, i.status, i.note from case_entities e left join indicators i on i.kind = e.kind and i.value = e.value where e.case_id = $1`, [c.id]);
  return {
    ...c, playbook, progress: { done, total: ids.size }, links: await linkedCases(c.id), network: await networkForCase(c.id), scans: await scansOfCase(c.id), handover: await handoverOf(c.id),
    marks: marks.map(m => ({ kind: m.kind, value: m.value, role: m.role, by: m.role_by, listed: m.status || null, note: m.status ? m.note : null })), similar: similarStudies(c), solving: solvingPlans(c),
    drafts: { complaint: draftComplaint(c), bank_letter: ['payment-fraud', 'impersonation-threat', 'investment-job', 'identity-misuse'].includes(c.case_type) ? draftBankLetter(c) : null, hold_letter: c.case_type === 'frozen-account' ? draftHoldLetter(c) : null },
    ai: caseAiAllowed()
  };
}

export async function createCase(clean) {
  const a = await assess(clean.raw);
  const id = randomUUID();
  const type = clean.case_type || a.suggested_type;
  const title = clean.title || text(clean.raw, 70) + (clean.raw.length > 70 ? '…' : '');
  const amount = clean.amount_lost ?? null;
  await query(
    `insert into cases (id, ref, title, narrative, complainant, incident_at, channel, amount_lost, case_type, analysis, entities)
     values ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10::jsonb, $11::jsonb)`,
    [id, newRef(), redactCase(title), a.narrative, JSON.stringify(clean.complainant), clean.incident_at, clean.channel, amount, type, JSON.stringify(a.analysis), JSON.stringify(a.entities)]);
  await saveEntities(id, a.entities, a.narrative, clean.complainant);
  const made = await getCase(id);
  // The largest amount named in the text is offered as a hint; the caseworker confirms the real loss.
  return { ...made, amount_hint: amount === null ? largestAmount(a.entities) : null };
}

async function load(id) {
  need(id);
  const rows = await query(`select * from cases where id = $1`, [id]);
  if (!rows.length) throw new HttpError(404, 'No case has that ID.');
  return row(rows[0]);
}

export const getCase = async id => full(await load(id));
export const bareCase = load;                       // the record alone, for the agent
async function handoverOf(id) { const r = (await query(`select created_at, lang, contact, seen_at from handovers where case_id = $1`, [id]))[0]; return r ? { at: iso(r.created_at), lang: r.lang, contact: r.contact, seen_at: iso(r.seen_at) } : null; }

export async function listCases({ status, q, limit = 25, offset = 0 } = {}) {
  const where = [], params = [];
  if (CASE_STATUSES.includes(status)) { params.push(status); where.push(`status = $${params.length}`); }
  const term = text(q, 80);
  if (term) {
    params.push(`%${term.replace(/[%_\\]/g, m => `\\${m}`)}%`);
    const n = params.length;
    where.push(`(title ilike $${n} or ref ilike $${n} or narrative ilike $${n} or exists (select 1 from case_entities e where e.case_id = cases.id and e.value ilike $${n}))`);
  }
  const clause = where.length ? `where ${where.join(' and ')}` : '';
  const rows = await query(
    `select id, ref, created_at, updated_at, status, title, case_type, amount_lost, analysis->'risk'->>'level' as level, analysis->>'top_pattern' as top_pattern
       from cases ${clause} order by created_at desc limit $${params.length + 1} offset $${params.length + 2}`, [...params, limit, offset]);
  const total = await query(`select count(*)::int as n from cases ${clause}`, params);
  const counts = await query(`select status, count(*)::int as n from cases group by status`);
  return {
    total: total[0].n, by_status: Object.fromEntries(counts.map(r => [r.status, r.n])),
    cases: rows.map(r => ({
      id: r.id, ref: r.ref, created_at: iso(r.created_at), updated_at: iso(r.updated_at), status: r.status, title: r.title,
      case_type: r.case_type, case_type_name: CASE_TYPES[r.case_type] || CASE_TYPES.other,
      amount_lost: r.amount_lost === null ? null : Number(r.amount_lost), level: r.level || 'none',
      top_pattern: r.top_pattern ? (patternByKey.get(r.top_pattern)?.name || r.top_pattern) : null
    }))
  };
}

// Changes the fields a caseworker edits. Only the keys present in `changes` are touched.
export async function updateCase(id, changes) {
  const c = await load(id);
  const set = [], params = [id];
  const put = (column, value, cast = '') => { params.push(value); set.push(`${column} = $${params.length}${cast}`); };

  if (changes.status !== undefined) {
    if (!CASE_STATUSES.includes(changes.status)) throw new HttpError(400, `Status must be one of: ${CASE_STATUSES.join(', ')}.`);
    put('status', changes.status);
  }
  if (changes.case_type !== undefined) {
    if (!Object.hasOwn(CASE_TYPES, changes.case_type)) throw new HttpError(400, 'That case type is not known.');
    put('case_type', changes.case_type);
  }
  if (changes.title !== undefined) { const t = text(changes.title, 120); if (!t) throw new HttpError(400, 'The title cannot be empty.'); put('title', redactCase(t)); }
  if (changes.incident_at !== undefined) put('incident_at', text(changes.incident_at, 80) || null);
  if (changes.amount_lost !== undefined) put('amount_lost', cleanAmount(changes.amount_lost));
  if (changes.channel !== undefined) put('channel', CHANNELS.includes(changes.channel) ? changes.channel : 'other');
  if (changes.complainant !== undefined) put('complainant', JSON.stringify(cleanComplainant(changes.complainant)), '::jsonb');
  if (changes.checklist !== undefined) {
    if (!changes.checklist || typeof changes.checklist !== 'object') throw new HttpError(400, 'The checklist must be a set of step IDs.');
    const next = { ...c.checklist };
    for (const [step, done] of Object.entries(changes.checklist)) if (/^[feq]\d{1,2}$/.test(step)) { if (done === true) next[step] = true; else delete next[step]; }
    put('checklist', JSON.stringify(next), '::jsonb');
  }
  if (changes.note !== undefined) {
    const note = typeof changes.note === 'string' ? changes.note.trim().slice(0, 2000) : '';
    if (note.length < 2) throw new HttpError(400, 'The note is empty.');
    if (c.notes.length >= 200) throw new HttpError(400, 'This case already has 200 notes.');
    put('notes', JSON.stringify([...c.notes, { at: new Date().toISOString(), text: redactCase(note), ...(currentPerson() ? { by: currentPerson().name } : {}) }]), '::jsonb');
  }
  // Shown to the person who handed the case over from the help page, when they come back with their code.
  if (changes.desk_message !== undefined) put('desk_message', redactCase(String(changes.desk_message || '').trim().slice(0, 1500)) || null);
  if (!set.length) throw new HttpError(400, 'Nothing to change.');
  await query(`update cases set ${set.join(', ')}, updated_at = now() where id = $1`, params);
  // A contact number added later may be the complainant's own number in the write-up.
  if (changes.complainant !== undefined) await readRoles(id, c.narrative, c.entities, cleanComplainant(changes.complainant));
  return getCase(id);
}

// Runs the rules again on a corrected write-up. Notes and the checklist are kept.
export async function reviseNarrative(id, narrative) {
  const before = await load(id);
  const clean = cleanCase({ narrative });
  const a = await assess(clean.raw);
  await query(`update cases set narrative = $2, analysis = $3::jsonb, entities = $4::jsonb, ai_notes = null, updated_at = now() where id = $1`,
    [id, a.narrative, JSON.stringify(a.analysis), JSON.stringify(a.entities)]);
  await saveEntities(id, a.entities, a.narrative, before.complainant);
  return getCase(id);
}

// Asks the AI for a summary, a timeline and questions to put to the complainant. The reply is checked before it is kept.
export async function addAiNotes(id, { generate } = {}) {
  const c = await load(id);
  const allowed = generate ? { ok: true } : caseAiAllowed();
  if (!allowed.ok) throw new HttpError(409, allowed.reason);
  const chosen = generate ? null : await modelFor('investigate');
  if (chosen && !chosen.ready) throw new HttpError(503, NOT_READY[chosen.how] || 'The AI is not ready.');
  let notes;
  try { notes = await aiCaseNotes(c.narrative, c.analysis, { generate, model: chosen?.name || undefined }); }
  catch (err) { throw new HttpError(502, `The AI could not help with this case: ${err.message}`); }
  const ai_notes = {
    at: new Date().toISOString(), model: generate ? 'test' : chosen.label, summary: notes.summary, timeline: notes.timeline, questions: notes.questions,
    patterns: notes.patterns.map(k => ({ key: k, name: patternByKey.get(k).name })),
    techniques: notes.techniques.map(t => ({ id: t, name: techniqueById.get(t).name })),
    dropped: notes.dropped
  };
  await query(`update cases set ai_notes = $2::jsonb, updated_at = now() where id = $1`, [id, JSON.stringify(ai_notes)]);
  return getCase(id);
}

export async function deleteCase(id) {
  need(id);
  const rows = await query(`delete from cases where id = $1 returning id`, [id]);
  if (!rows.length) throw new HttpError(404, 'No case has that ID.');
  await query(`delete from case_entities where case_id = $1`, [id]);
  await query(`update phone_scans set case_id = null where case_id = $1`, [id]);
  for (const t of ['evidence_log', 'evidence', 'agent_proposals', 'agent_runs', 'handovers']) await query(`delete from ${t} where case_id = $1`, [id]);
  return true;
}
