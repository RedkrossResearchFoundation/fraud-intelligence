// The brief of the day: what came in, what is urgent, what is waiting for a person. Plain counting and rules, no AI.
// It is worked out when somebody opens the page, and once a day by the local server, and one brief per day is kept.
import { query } from './db.js';
import { listReports } from './store.js';
import { overview, readKnown } from './intel.js';
import { deadlinesOf, makeContext, rupees, showDay } from './agent-tools.js';
import { listProposals } from './agent-store.js';
import { patternByKey } from './matrix.js';
import { CASE_TYPES } from './playbooks.js';

const iso = v => (v instanceof Date ? v.toISOString() : v || null), DAY = 86400000;
export const indiaDay = (now = Date.now()) => new Date(now + 5.5 * 3600000).toISOString().slice(0, 10);
const LOSS = { over_10l: 3, '1l_to_10l': 3, '10k_to_1l': 2, under_10k: 1 };

// How soon a new report from the public should be read, and why.
export function triage(r, known = new Map(), now = Date.now()) {
  let score = 0; const why = [], add = (n, t) => { score += n; why.push(t); }, hours = (now - Date.parse(r.created_at)) / 3600000;
  if (LOSS[r.loss_band]) { add(LOSS[r.loss_band] * 2, 'money was lost'); if (hours < 24) add(3, 'it came in less than a day ago'); }
  const seen = (r.identifiers || []).filter(i => known.get(`${i.kind}|${i.value}`) > 1); if (seen.length) add(3, `${seen[0].value} is already known here`);
  if (/\b(?:suicid\w*|kill myself|marna chaht\w*|jaan de|blackmail\w*|threat\w*|dhamki)\b/i.test(r.description || '')) add(5, 'the person may be in danger or under pressure');
  if (['image-abuse', 'sextortion', 'ai-image-blackmail', 'digital-arrest', 'coercive-group'].includes(r.pattern)) add(3, 'this kind of fraud puts people under pressure');
  if (r.level === 'high') add(1, 'the rules see a high risk');
  return { score, level: score >= 8 ? 'first' : score >= 4 ? 'today' : 'later', why: why.slice(0, 3) };
}
export const TRIAGE = { first: 'Read this first', today: 'Read today', later: 'Can wait' };

export async function makeBrief(now = Date.now()) {
  const [view, fresh, waiting, rows] = await Promise.all([overview(), listReports({ status: 'new', limit: 60 }), listProposals({ limit: 100 }), query(`select c.*, h.created_at as handed from cases c left join handovers h on h.case_id = c.id where c.status <> 'closed' order by c.created_at desc limit 200`)]);
  const known = await readKnown(), reports = fresh.reports.map(r => { const o = { id: r.id, created_at: r.created_at, description: r.description, loss_band: r.loss_band, level: r.analysis?.risk?.level || r.risk_level, pattern: r.analysis?.top_pattern || r.top_pattern || null, identifiers: known.of(r.id) }; const t = triage(o, known.counts, now); return { id: o.id, at: o.created_at, text: String(o.description || '').slice(0, 160), pattern: o.pattern ? patternByKey.get(o.pattern)?.name || null : null, ...t, label: TRIAGE[t.level] }; }).sort((a, b) => b.score - a.score || (a.at < b.at ? 1 : -1));
  const cases = rows.map(r => ({ id: r.id, ref: r.ref, title: r.title, status: r.status, narrative: r.narrative, incident_at: r.incident_at, amount_lost: r.amount_lost === null ? null : Number(r.amount_lost), case_type: r.case_type, case_type_name: CASE_TYPES[r.case_type] || r.case_type, entities: r.entities || [], analysis: r.analysis || {}, notes: r.notes || [], checklist: r.checklist || {}, created_at: iso(r.created_at), updated_at: iso(r.updated_at), handed: iso(r.handed) })), due = [];
  for (const c of cases) for (const d of deadlinesOf(makeContext({ c, now }))) if (d.by && !d.done && d.days >= -5 && d.days <= 2 && ['n1930', 'bank', 'certin'].includes(d.key)) due.push({ case_id: c.id, ref: c.ref, title: c.title, what: d.what, by: d.by, days: d.days, late: d.late });
  due.sort((a, b) => a.days - b.days);
  const handed = cases.filter(c => c.handed && c.status === 'open').map(c => ({ id: c.id, ref: c.ref, title: c.title, at: c.handed, care: c.notes.some(n => /^IMPORTANT: this person/.test(n.text)) })).sort((a, b) => b.care - a.care), quiet = cases.filter(c => now - Date.parse(c.updated_at) > 7 * DAY).slice(0, 20).map(c => ({ id: c.id, ref: c.ref, title: c.title, days: Math.floor((now - Date.parse(c.updated_at)) / DAY) }));
  const week = cases.filter(c => now - Date.parse(c.created_at) < 7 * DAY), lost = week.reduce((n, c) => n + (c.amount_lost || 0), 0), first = reports.filter(r => r.level === 'first').length, s = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const care = handed.filter(c => c.care).length, lines = [care ? `${s(care, 'person', 'people')} who asked for help may be in danger or feel hopeless. Talk to them first.` : '', `${s(week.length, 'new case')} in the last 7 days${lost ? `, with a stated loss of ${rupees(lost)}` : ''}.`, handed.length ? `${s(handed.length, 'person', 'people')} asked for a human through the help page and ${handed.length === 1 ? 'is' : 'are'} waiting.` : '', reports.length ? `${s(reports.length, 'new public report')}${first ? `, ${first} to read first` : ''}.` : 'No new public reports.', due.length ? `${s(due.length, 'time limit')} close or just passed.` : 'No time limit is close.', view.alerts.length ? `${s(view.alerts.length + view.more_alerts, 'alert')} on the Intelligence desk.` : '', waiting.length ? `${s(waiting.length, 'proposal')} of the agent ${waiting.length === 1 ? 'waits' : 'wait'} for a yes or no.` : ''].filter(Boolean);
  return { day: indiaDay(now), made_at: new Date(now).toISOString(), lines, reports: reports.slice(0, 20), handed, due: due.slice(0, 20), alerts: view.alerts.slice(0, 8), quiet, waiting: waiting.length };
}
export async function getBrief({ fresh = false, now = Date.now() } = {}) {
  const day = indiaDay(now);
  if (!fresh) { const r = (await query('select data from briefs where day = $1', [day]))[0]; if (r && now - Date.parse(r.data.made_at) < 20 * 60000) return r.data; }
  const data = await makeBrief(now);
  await query('insert into briefs (day, data) values ($1, $2::jsonb) on conflict (day) do update set data = excluded.data', [day, JSON.stringify(data)]);
  return data;
}
// For the local server: makes the brief once a day, even when nobody opens the page.
export async function dailyBrief(now = Date.now()) { if (!(await query('select 1 from briefs where day = $1', [indiaDay(now)])).length) return getBrief({ fresh: true, now }); return null; }
export const briefText = b => [`BRIEF OF ${showDay(b.day).toUpperCase()}`, '', ...b.lines.map(l => `- ${l}`), ...(b.due.length ? ['', 'TIME LIMITS', ...b.due.map(d => `- ${d.ref}: ${d.what}, by ${showDay(d.by)}${d.late ? ' (late)' : ''}`)] : []), ...(b.alerts.length ? ['', 'ALERTS', ...b.alerts.map(a => `- ${a.title}. ${a.text}`)] : [])].join('\n');
