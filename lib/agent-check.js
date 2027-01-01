// The checker. It reads what the other agents wrote and looks for mistakes. It is plain code, not another AI, so it cannot be talked round.
//   checkSentence   one sentence of the AI: it must point at facts, and every name and figure in it must stand in those facts
//   checkReport     the whole report: do the parts agree with each other, and what must a person look at before using it
import { line } from './app-ai.js';
import { tidy } from './ai.js';
import { gapsIn, rupees, showDay } from './agent-tools.js';

const ACCUSE = /\b(?:is|are|was|were|must be|clearly|definitely|surely)\s+(?:(?:the|a|an)\s+)?(?:\w+\s+){0,2}(?:guilty|criminals?|fraudsters?|scammers?|thie(?:f|ves)|culprits?|cheats?|liars?)\b|\b(?:committed|proves? (?:that )?(?:he|she|they|him|her))\b|\blying\b/i;
const SMALL = new Set('about after again also been before being between both case cases could does each from have here into just like made make more most much need only other over same should some such than that their them then there these they this those through under until very want were what when where which while will with would your person people money which paid said says fact facts shows show found went came'.split(' '));
const content = s => new Set((String(s).toLowerCase().match(/[a-z]{4,}|\d{2,}/g) || []).filter(w => !SMALL.has(w)));
const NAMES = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+|(?:\+?\d[\d\s-]{8,}\d)|\b(?:[a-z0-9-]+\.)+[a-z]{2,}\b/gi;
const bare = s => String(s).toLowerCase().replace(/[\s,-]/g, '');

// Returns { text, facts } when the sentence may stand, or { why } when it is left out. facts: Map of id -> fact.
export function checkSentence(raw, ids, facts) {
  const cited = [...new Set((Array.isArray(ids) ? ids : [ids]).map(x => String(x ?? '').toUpperCase().match(/F\d+/)?.[0]))].filter(id => facts.has(id)).slice(0, 6), text = tidy(raw, 320);
  if (text.length < 12) return { why: 'empty' };
  if (!cited.length) return { why: 'it points at no fact' };
  const source = cited.map(id => facts.get(id).text).join(' '), whole = bare(source);
  if (ACCUSE.test(text)) return { why: 'it calls someone guilty' };
  // Payment IDs, numbers and links may be named when they stand in the cited facts. They are masked for the general check, which allows none.
  let odd = false; const masked = text.replace(NAMES, m => { if (/^[\d\s-]+$/.test(m) && m.replace(/\D/g, '').length < 9) return m; if (!whole.includes(bare(m).replace(/\.$/, ''))) odd = true; return 'that identifier'; });
  if (odd) return { why: 'it names something that is not in its facts' };
  if (!line(masked, source, 320)) return { why: 'a figure or a piece of advice in it could not be confirmed' };
  // Small figures too: "3 payments" must be in the facts.
  const here = new Set(source.replace(/,/g, '').match(/\d+/g) || []); for (const n of masked.replace(/,/g, '').replace(/\b(?:1930|112)\b/g, '').match(/\d+/g) || []) if (!here.has(n)) return { why: `the figure ${n} is not in its facts` };
  const a = content(masked), b = content(source); if (![...a].some(w => b.has(w) || [...b].some(x => x.length > 5 && w.length > 5 && x.slice(0, 5) === w.slice(0, 5)))) return { why: 'it does not match the facts it points at' };
  return { text, facts: cited };
}

// level: stop (do not use it before this is settled), look (a person should look), ok
export function checkReport(ctx, report) {
  const out = [], add = (level, text) => out.push({ level, text }), { c, money, evidence } = ctx, today = new Date(ctx.now + 5.5 * 3600000).toISOString().slice(0, 10);
  if (c.amount_lost && money.out && Math.abs(c.amount_lost - money.out) >= 1) add('stop', `The case says ${rupees(c.amount_lost)} was lost, but the statement shows ${rupees(money.out)}. Settle the figure before anything is sent.`);
  else if (c.amount_lost && money.out) add('ok', `The loss in the case and the payments in the statement agree: ${rupees(money.out)}.`);
  const refs = new Set(evidence.filter(e => e.facts.type === 'statement').flatMap(e => e.facts.txns.map(t => String(t.ref).toUpperCase()).filter(Boolean)));
  for (const e of c.entities.filter(x => x.kind === 'txn' && x.role !== 'complainant')) if (refs.size && !refs.has(e.value)) add('look', `The reference ${e.shown} from the story is not in the statement. It may be mistyped, or paid from another account.`);
  if (c.incident && c.incident.slice(0, 10) > today) add('stop', `The incident is dated ${showDay(c.incident)}, which is in the future.`);
  const paid = money.rows.filter(r => r.side === 'out'); if (c.incident && paid.length && paid[0].at.slice(0, 10) < c.incident.slice(0, 10)) add('look', `The first payment (${showDay(paid[0].at)}) is before the date given for the incident (${showDay(c.incident)}). It may have started earlier.`);
  for (const e of evidence) {
    if (e.facts.type === 'statement' && e.facts.breaks) add('stop', `The balance in ${e.ref} does not add up in ${e.facts.breaks} place${e.facts.breaks === 1 ? '' : 's'}. Ask the bank for a stamped copy.`);
    if (e.facts.unsure) add('look', `In ${e.ref} it is not clear for ${e.facts.unsure} entries whether money went in or out.`);
    if (e.kind === 'picture' && !e.text) add('look', `Nobody has read picture ${e.ref} yet, so the report does not cover it.`);
    if (e.facts.read_by && e.facts.read_by !== 'a person') add('look', `The text of ${e.ref} was read by AI. Compare it with the picture.`);
  }
  for (const s of ctx.scans) if (!s.intact) add('stop', `The record of phone scan ${s.ref} was changed after it was saved. Do not use it.`);
  const p = report.patterns || []; if (p.length > 1) add('look', `The story also fits "${p[1].name}". Ask what would tell the two apart.`);
  if (p[0]?.from === 'words') add('look', `"${p[0].name}" was found only from the words of the story. Confirm it with the person.`);
  if (!p.length) add('look', 'No known pattern fits. Do not force one. Ask more first.');
  if (money.maybe.length) add('look', `${money.maybe.length} other new payment${money.maybe.length === 1 ? ' was' : 's were'} made around the same day. Ask the person about ${money.maybe.length === 1 ? 'it' : 'each'}.`);
  const gaps = (report.drafts || []).map(d => [d.title, gapsIn(d.langs.en).length]).filter(([, n]) => n); if (gaps.length) add('look', `Fill the gaps before a draft is used: ${gaps.map(([t, n]) => `${t} (${n})`).join('; ')}.`);
  for (const d of (report.deadlines || []).filter(x => x.late)) add('look', `Late: ${d.what.charAt(0).toLowerCase()}${d.what.slice(1)} (was due ${showDay(d.by)}).`);
  const known = new Set((report.facts || []).map(f => f.id)), loose = (report.summary || []).filter(s => !s.facts.length || s.facts.some(id => !known.has(id)));
  if (loose.length) add('stop', `${loose.length} sentences of the summary have no source.`); else if (report.summary?.length) add('ok', `All ${report.summary.length} sentences of the summary point at a fact.`);
  if (report.dropped?.length) add('ok', `${report.dropped.length} AI sentence${report.dropped.length === 1 ? ' was' : 's were'} left out because ${report.dropped.length === 1 ? 'it' : 'they'} could not be confirmed.`);
  const rank = { stop: 0, look: 1, ok: 2 }; return out.sort((a, b) => rank[a.level] - rank[b.level]);
}
