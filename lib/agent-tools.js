// What the agent may do. Every tool here only reads. None of them saves, sends, calls, pays or deletes anything.
// A tool returns { say, facts: [{ text, source, href? }], data? }. The run numbers the facts (F1, F2 ...), and every
// statement in the report has to point at one of those numbers.
import { rankTechniques, patternByKey, solvesOf } from './matrix.js';
import { redactCase, LINK_KINDS } from './entities.js';
import { bankRules } from './assess.js';
import { RULES } from './help-steps.js';
import { moneyTrail, paymentLine, identifiersOf, KINDS } from './evidence.js';
import { readDate, readTime } from './readers.js';
import { KIND_NAMES } from './intel.js';
import { cluesFor, isNeutral } from './clues.js';
import { FINDINGS } from '../public/phone-text.js';
import { FAMILIES, APP_LEVELS, REASONS } from '../public/phone-rules.js';

const DAY = 86400000;
export const rupees = n => `Rs ${Number(n).toLocaleString('en-IN')}`;
const cut = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).trim()}…` : t; };
export const showDay = at => { if (!at) return 'day not known'; const [d, t] = at.split('T'), x = new Date(`${d}T00:00:00Z`); return `${x.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}${t ? `, ${t.slice(0, 5)}` : ''}`; };
const indiaTime = iso => (iso ? new Date(Date.parse(iso) + 5.5 * 3600000).toISOString().slice(0, 16) : null);
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
// Working days for a bank: Sundays and the second and fourth Saturday are off. Public holidays are not known here, and the text says so.
const off = day => { const d = new Date(`${day}T00:00:00Z`), w = d.getUTCDay(), n = Math.ceil(d.getUTCDate() / 7); return w === 0 || (w === 6 && (n === 2 || n === 4)); };
export function addWorkingDays(day, n) { let d = day; while (n > 0) { d = addDays(d, 1); if (!off(d)) n--; } return d; }

// ---- Everything known about one case, ready for the tools ----
// load: the parts that need the database, so that made-up cases (lib/agent-score.js) and tests can bring their own.
export function makeContext({ c, evidence = [], scans = [], load = {}, now = Date.now() }) {
  const roles = new Map((c.marks || []).map(m => [`${m.kind}|${m.value}`, m.role])), entities = (c.entities || []).map(e => ({ ...e, role: roles.get(`${e.kind}|${e.value}`) || e.role || 'other' }));
  const year = Number(String(c.created_at || new Date(now).toISOString()).slice(0, 4)), told = readDate(c.incident_at, { year }), days = [...new Set([told, ...entities.filter(e => e.kind === 'date').map(e => readDate(e.shown || e.value, { year }))].filter(Boolean).map(d => d.slice(0, 10)))].sort();
  const full = { ...c, entities, days, year, incident: told }, money = moneyTrail(full, evidence);
  const paid = money.rows.filter(r => r.side === 'out').map(r => r.at), last = paid.length ? paid[paid.length - 1].slice(0, 10) : told ? told.slice(0, 10) : days[days.length - 1] || null;
  return { c: full, evidence, scans, money, last, now, load: { lookup: async () => ({ results: [] }), links: async () => c.links || [], network: async () => null, ...load } };
}
export async function contextFor(id) {
  const [{ getCase, linkedCases }, { listEvidence }, { getScan }, intel] = await Promise.all([import('./cases.js'), import('./evidence.js'), import('./scans.js'), import('./intel.js')]);
  const c = await getCase(id), evidence = await listEvidence(id), scans = [];
  for (const s of c.scans.slice(0, 3)) scans.push(await getScan(s.id));
  return makeContext({ c, evidence, scans, load: { lookup: intel.lookup, links: () => linkedCases(id), network: () => intel.networkForCase(id) } });
}

const lostMoney = ctx => Boolean(ctx.c.amount_lost || ctx.money.out || (['payment-fraud', 'investment-job', 'impersonation-threat', 'loan-app', 'crypto'].includes(ctx.c.case_type) && ctx.c.entities.some(e => e.kind === 'amount' || e.kind === 'txn')));
const story = ctx => `${ctx.c.title}. ${ctx.c.narrative} ${(ctx.c.notes || []).map(n => n.text).join(' ')}`;
export const wasReported = ctx => ctx.c.status !== 'open' || /\b(?:acknowledge?ment|complaint)\s*(?:number|no\.?|id)\s*(?:is|:|-)?\s*\d{6,}|\b(?:called|call kiya|reported (?:to|on|at)|complained (?:to|on))\b[^.]{0,30}\b(?:1930|cybercrime\.gov)/i.test(story(ctx));

// ---- One line of time from the story, the files and the phone ----
export function timelineOf(ctx) {
  const out = [], add = (at, text, source) => { if (at && text) out.push({ at, text: cut(text, 220), source }); };
  let day = null;
  for (const s of String(ctx.c.narrative || '').split(/(?<=[.!?।])\s+|\n+/).slice(0, 120)) {
    const at = readDate(s, { year: ctx.c.year }), t = readTime(s);
    if (at) { day = at.slice(0, 10); add(at, s, 'the story'); } else if (t && day) add(`${day}T${t}`, s, 'the story');
  }
  if (ctx.c.incident && !out.some(e => e.at.slice(0, 10) === ctx.c.incident.slice(0, 10))) add(ctx.c.incident, 'The day of the incident, as given in the case.', 'the case record');
  for (const r of ctx.money.rows) add(r.at, paymentLine(r), `${r.evidence}, bank statement`);
  for (const e of ctx.evidence) {
    if (e.facts.type === 'chat') for (const x of e.facts.events || []) add(x.at, x.what, `${e.ref}, chat`);
    if (e.facts.type === 'email') add(e.facts.at, `Email from ${e.facts.sender}: ${e.facts.subject || 'no subject'}`, `${e.ref}, email`);
  }
  for (const s of ctx.scans) for (const a of s.result.apps.filter(x => x.level >= 2).slice(0, 6)) add(a.first ? String(a.first).slice(0, 16).replace(' ', 'T') : null, `${a.label || a.package} was first installed (${APP_LEVELS[a.level][0].toLowerCase()})`, `phone scan ${s.ref}`);
  add(indiaTime(ctx.c.created_at), 'The case was opened here.', 'the case record');
  const seen = new Set();
  return out.filter(e => { const k = `${e.at}|${e.text}`; return !seen.has(k) && seen.add(k); }).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)).slice(0, 80);
}

// ---- What is still missing, most useful first ----
export function missingOf(ctx) {
  const { c, evidence, scans, money } = ctx, out = [], ask = (key, text, why) => out.push({ key, text, why }), lost = lostMoney(ctx), has = (...k) => c.entities.some(e => k.includes(e.kind) && e.role !== 'complainant'), text = story(ctx);
  if (lost && !c.amount_lost) ask('amount', 'The exact amount that was lost', 'The hold request and the complaint need it.');
  if (!c.incident && !c.days.length && !money.rows.length) ask('date', 'The date and time of each payment or call', 'Time limits and the search for calls and logins start from it.');
  if (lost && !has('txn')) ask('utr', 'The transaction number (UTR) of each payment', '1930 and the banks trace money by this number.');
  if (lost && !has('upi', 'account', 'crypto')) ask('payee', 'The payment ID or account number that got the money', 'Without it no bank knows what to hold.');
  if (lost && !money.statements) ask('statement', 'The bank statement from a week before the first payment until today', 'It shows payments the person may have forgotten.');
  if (lost && !wasReported(ctx)) ask('ack', 'The 1930 or cybercrime.gov.in complaint number', 'Banks act on this number.');
  if (!c.complainant?.contact) ask('contact', 'A phone number or email of the person who was cheated', 'You will need to ask more.');
  if (/\b(?:apk|anydesk|teamviewer|quick ?support|rustdesk|screen shar\w*|installed|install kar\w*|app (?:download|dala|dalwaya))\b/i.test(text) && !scans.length) ask('scan', 'A check of the phone', 'The story mentions an app or screen sharing. The app may still be there.');
  if (/\b(?:whatsapp|telegram|chat)\b/i.test(text) && !evidence.some(e => ['chat', 'picture'].includes(e.kind))) ask('chat', 'The chat, exported from the app, or screenshots with date and sender', 'It shows who said what and when.');
  for (const e of evidence.filter(x => x.kind === 'picture' && !x.text).slice(0, 3)) ask(`read-${e.ref}`, `What picture ${e.ref} (${e.name}) says`, 'No one has read it yet.');
  if (!c.entities.length) ask('identifiers', 'Any phone number, payment ID, account, link or name the other side used', 'Nothing in the story can be looked up yet.');
  const said = out.map(o => o.text).join(' ').toLowerCase();
  for (const q of (c.playbook?.ask || []).filter(x => !c.checklist?.[x.id]).slice(0, 8)) if (out.length < 12 && !(/transaction reference|utr/i.test(q.text) && (/utr/i.test(said) || money.rows.length)) && !(/\b1930\b/.test(q.text) && /1930/.test(said))) ask(q.id, q.text, 'From the question list for this kind of case.');
  return out;
}

// ---- Time limits ----
export function deadlinesOf(ctx) {
  const { c, last, now } = ctx, out = [], today = indiaTime(new Date(now).toISOString()).slice(0, 10), lost = lostMoney(ctx), done = wasReported(ctx);
  const add = o => out.push({ ...o, late: Boolean(o.by && o.by < today && !o.done), days: o.by ? Math.round((Date.parse(o.by) - Date.parse(today)) / DAY) : null });
  if (lost) {
    add({ key: 'n1930', what: 'Report to 1930 and cybercrime.gov.in', by: today, when: 'At once. The first hours matter most', done, url: 'https://cybercrime.gov.in', source: 'National Cybercrime Reporting Portal' });
    if (last && c.case_type !== 'crypto') {
      const rule = bankRules({ 0: 'today', 1: 'd3', 2: 'd3', 3: 'd3' }[Math.max(0, Math.round((Date.parse(today) - Date.parse(last)) / DAY))] || 'old', now), isNew = last >= '2027-01-01';
      add({ key: 'bank', what: 'The person tells their own bank in writing', by: isNew ? addDays(last, 5) : addWorkingDays(last, 3), when: isNew ? 'Within 5 days of the payment, weekends included' : 'Within 3 working days of the bank\'s message about the payment. Bank holidays are not counted here', source: RULES[isNew ? 'new' : 'old'].source, url: RULES[isNew ? 'new' : 'old'].url, rule: isNew ? 'new' : rule.includes('old') ? 'old' : 'old' });
    }
    if (c.entities.some(e => e.kind === 'upi') || ctx.money.rows.some(r => r.via === 'UPI')) add({ key: 'upi', what: 'Raise a UPI dispute in the app or with the bank', by: null, when: 'As early as you can. The receiving bank then has 15 days to answer', source: 'NPCI change of 1 August 2026' });
    if (c.entities.some(e => e.kind === 'crypto')) add({ key: 'crypto', what: 'Ask the exchange, through the police, to hold the wallet', by: today, when: 'The same day', source: 'Reporting list of the solving plans' });
  }
  if (c.case_type === 'business-incident') add({ key: 'certin', what: 'Report the incident to CERT-In', by: today, when: 'Within 6 hours of noticing it', source: 'CERT-In', url: 'https://www.cert-in.org.in' });
  if (c.entities.some(e => e.kind === 'phone' && e.role === 'other') || c.case_type === 'identity-misuse') add({ key: 'telecom', what: 'Report the number on Sanchar Saathi', by: today, when: 'The same day', source: 'Sanchar Saathi', url: 'https://sancharsaathi.gov.in' });
  if (['image-abuse', 'account-takeover', 'stalking'].includes(c.case_type)) add({ key: 'platform', what: 'Ask the platform to remove it and to keep its records', by: today, when: 'The same day. Save your own copy first', source: 'Reporting list of the solving plans' });
  return out;
}

// ---- Drafts. A person reads, corrects and sends them. The agent never sends anything ----
export function draftsOf(ctx) {
  const { c, money } = ctx, out = [], rows = money.rows.filter(r => r.side === 'out'), refs = [...new Set([...rows.map(r => r.ref), ...c.entities.filter(e => e.kind === 'txn').map(e => e.shown)].filter(Boolean))].slice(0, 6), to = [...new Set([...rows.map(r => r.upi || r.account), ...c.entities.filter(e => ['upi', 'account'].includes(e.kind) && e.role === 'other').map(e => e.shown)].filter(Boolean))].slice(0, 6);
  const amount = c.amount_lost || money.out || null, when = rows.length ? showDay(rows[0].at) : c.incident ? showDay(c.incident) : null, via = [...new Set(rows.map(r => r.via).filter(Boolean))].join(', ');
  if (lostMoney(ctx) && c.case_type !== 'frozen-account') out.push({ key: 'call', title: 'What to say to 1930', langs: {
    en: `Hello, I want to report a financial cyber fraud. ${amount ? rupees(amount) : 'Rs [amount]'} went from my account on ${when || '[date and time]'}${via ? ` by ${via}` : ''}. The transaction number is ${refs.join(', ') || '[UTR number]'}. The money went to ${to.join(', ') || '[payment ID or account]'}. My bank is [bank name]. Please register my complaint, ask the banks to hold the money, and give me the acknowledgement number.`,
    hing: `Namaste, mujhe online paise ki thagi ki complaint karni hai. ${amount ? rupees(amount) : 'Rs [amount]'} mere account se ${when || '[tareekh aur samay]'} ko gaye${via ? `, ${via} se` : ''}. Transaction number hai ${refs.join(', ') || '[UTR number]'}. Paisa yahan gaya: ${to.join(', ') || '[payment ID ya account]'}. Mera bank hai [bank ka naam]. Kripya complaint darj karein, bank ko paisa rokne ke liye kahein, aur mujhe acknowledgement number dein.`,
    hi: `नमस्ते, मुझे ऑनलाइन पैसे की ठगी की शिकायत करनी है। ${amount ? rupees(amount) : 'Rs [रकम]'} मेरे खाते से ${when || '[तारीख़ और समय]'} को गए${via ? `, ${via} से` : ''}। ट्रांज़ैक्शन नंबर है ${refs.join(', ') || '[यूटीआर नंबर]'}। पैसा यहाँ गया: ${to.join(', ') || '[पेमेंट आईडी या खाता]'}। मेरा बैंक है [बैंक का नाम]। कृपया शिकायत दर्ज करें, बैंक से पैसा रुकवाएँ, और मुझे शिकायत नंबर दें।` } });
  const table = rows.length ? `\n\nPayments found in the bank statement:\n${rows.map(r => `  - ${showDay(r.at)}: ${paymentLine(r)}`).join('\n')}` : '';
  if (c.drafts?.complaint) out.push({ key: 'complaint', title: 'Complaint for the police or the portal', langs: { en: c.drafts.complaint + table } });
  if (c.drafts?.bank_letter) out.push({ key: 'bank', title: 'Letter to the person\'s bank', langs: { en: c.drafts.bank_letter + table } });
  if (c.drafts?.hold_letter) out.push({ key: 'hold', title: 'Letter about the hold on the account', langs: { en: c.drafts.hold_letter } });
  const numbers = c.entities.filter(e => e.kind === 'phone' && e.role === 'other').map(e => e.shown).slice(0, 10);
  if (numbers.length) out.push({ key: 'telecom', title: 'Request to the telecom company', langs: { en: ['To: The Nodal Officer, [telecom company]', `Subject: Numbers used in a cyber fraud, our case ${c.ref}`, '', `These numbers were used to cheat a person${c.incident ? ` on ${showDay(c.incident)}` : ''}:`, ...numbers.map(n => `  - ${n}`), '', 'Please keep the subscriber details, call records and SIM change records of these numbers safe for the police, and check them under your own rules on misuse.', '', 'A complaint was made at 1930 or cybercrime.gov.in. Its number: [acknowledgement number].', '', '[Name, organisation, contact and date]'].join('\n') } });
  return out;
}
export const gapsIn = text => [...new Set([...String(text).matchAll(/\[([^\]\n]{3,80})\]/g)].map(m => m[1]))];

// ---- The tools ----
const F = (text, source, href) => ({ text: cut(text, 320), source, ...(href ? { href } : {}) });
const app = a => `${a.label || a.package} (${a.package})`;
const findApp = (ctx, name) => { const n = String(name || '').toLowerCase().trim(); for (const s of ctx.scans) { const a = s.result.apps.find(x => x.package.toLowerCase() === n) || s.result.apps.find(x => x.label && x.label.toLowerCase() === n); if (a) return { s, a }; } return null; };
export const TOOLS = {
  read_case: { about: 'Read the case record: what was told, amount, dates and identifiers', run: async ctx => {
    const { c } = ctx, facts = [F(`This is case ${c.ref}, recorded as: ${c.case_type_name}.`, 'the case record')], by = role => c.entities.filter(e => e.role === role && LINK_KINDS.includes(e.kind));
    facts.push(F(c.amount_lost ? `The stated loss is ${rupees(c.amount_lost)}.` : 'No loss amount is recorded.', 'the case record'));
    if (c.incident_at) facts.push(F(`The incident is dated ${c.incident_at}.`, 'the case record'));
    for (const e of by('other').slice(0, 12)) facts.push(F(`The other side used the ${KIND_NAMES[e.kind] || e.kind} ${e.shown}.`, 'the story'));
    if (by('complainant').length) facts.push(F(`These belong to the person who was cheated: ${by('complainant').map(e => e.shown).join(', ')}.`, 'the story'));
    for (const f of (c.analysis?.red_flags || []).slice(0, 6)) facts.push(F(`Warning sign: ${f.label}.`, 'the rules, from the story'));
    if (wasReported(ctx)) facts.push(F('The case says that it was reported already.', 'the case record'));
    return { say: `Read the case. ${by('other').length} identifiers of the other side.`, facts };
  } },
  timeline: { about: 'Put the story, payments, chats and app installs on one line of time', run: async ctx => {
    const t = timelineOf(ctx);
    return { say: t.length ? `${t.length} events in order.` : 'No dates to put in order.', facts: t.slice(0, 24).map(e => F(`${showDay(e.at)}: ${e.text}`, e.source)), data: { timeline: t } };
  } },
  find_patterns: { about: 'Which known fraud pattern fits, and what honest explanation there could be', run: async ctx => {
    const facts = [], list = (ctx.c.analysis?.patterns || []).filter(p => patternByKey.has(p.key)).slice(0, 3);
    for (const [i, p] of list.entries()) {
      const s = solvesOf(patternByKey.get(p.key))[0];
      facts.push(F(`${i ? 'It could also be' : p.from === 'words' ? 'The words of the story point to the pattern' : 'The story fits the pattern'} "${p.name}": ${p.description}`, 'the matrix', `/#p=${p.key}`));
      if (!i && s?.honest_explanation) facts.push(F(`An honest explanation to rule out first: ${s.honest_explanation}`, `solving plan ${s.id}`, `/solve#${s.id}`));
    }
    return { say: list.length ? `It looks like ${list[0].name}.` : 'No known pattern fits this story yet.', facts, data: { patterns: list.map(p => ({ key: p.key, name: p.name, ...(p.from ? { from: p.from } : {}) })), honest: list[0] ? solvesOf(patternByKey.get(list[0].key))[0]?.honest_explanation || '' : '' } };
  } },
  missing_info: { about: 'What is not known yet and has to be asked', run: async ctx => { const m = missingOf(ctx); return { say: m.length ? `${m.length} things are missing.` : 'Nothing important is missing.', facts: m.slice(0, 8).map(x => F(`Missing: ${x.text}${/[.?!]$/.test(x.text) ? '' : '.'}`, 'the case record')), data: { missing: m } }; } },
  search_matrix: { about: 'Find techniques in the matrix by words', args: { words: 'what to look for' }, run: async (ctx, a) => {
    const words = cut(a.words, 200); if (words.length < 3) return { say: 'No words to look for.', facts: [] };
    const hit = rankTechniques(words).slice(0, 4).map(r => r.technique);
    return { say: hit.length ? `Closest: ${hit.map(t => t.name).join(', ')}.` : 'Nothing in the matrix fits these words.', facts: hit.map(t => F(`Technique ${t.id}, ${t.name}: ${t.description}`, 'the matrix', `/#t=${t.id}`)) };
  } },
  read_evidence: { about: 'Read one file of the case', args: { ref: 'the number of the file, such as E1' }, run: async (ctx, a) => {
    const e = ctx.evidence.find(x => x.ref.toLowerCase() === String(a.ref || '').toLowerCase().trim()); if (!e) return { say: `There is no file ${cut(a.ref, 10) || ''}. Files: ${ctx.evidence.map(x => x.ref).join(', ') || 'none'}.`, facts: [], bad: true };
    const src = `${e.ref}, ${(KINDS[e.kind] || KINDS.other).toLowerCase()}`, f = e.facts, facts = [];
    if (f.type === 'statement') {
      facts.push(F(`${e.ref} is a bank statement with ${f.txns.length + (f.more || 0)} entries from ${showDay(f.from)} to ${showDay(f.to)}.`, src));
      if (f.breaks) facts.push(F(`In ${e.ref} the balance does not follow from the entry before it in ${f.breaks} place${f.breaks === 1 ? '' : 's'}. Lines may be missing, misread or changed. Get the statement from the bank itself.`, src));
      if (f.skipped) facts.push(F(`${f.skipped} lines of ${e.ref} could not be read.`, src));
    } else if (f.type === 'chat') {
      facts.push(F(`${e.ref} is a chat with ${f.messages} messages from ${showDay(f.from)} to ${showDay(f.to)}. Writers: ${f.people.map(p => `${p.name} (${p.n})`).join(', ')}.`, src));
      if (f.files?.length) facts.push(F(`Files named in ${e.ref}: ${f.files.join(', ')}.`, src));
      for (const x of (f.events || []).slice(0, 5)) facts.push(F(`${showDay(x.at)}: ${x.what}`, src));
    } else if (f.type === 'email') {
      facts.push(F(`${e.ref} is an email from ${f.from || f.sender}, ${showDay(f.at)}, subject "${f.subject}".`, src));
      for (const s of f.signs || []) facts.push(F(`${e.ref}: ${s}.`, src));
      if (!f.signs?.length) facts.push(F(`No sign of a forged sender was found in ${e.ref}. That is not proof that it is genuine.`, src));
    } else if (e.text) facts.push(F(`${e.ref} says: "${cut(e.text, 260)}"${f.read_by && f.read_by !== 'a person' ? ' (read by AI, not yet compared by a person)' : ''}`, src));
    else facts.push(F(`${e.ref} (${e.name}) has not been read. ${f.note || ''}`, src));
    if (f.also?.length) facts.push(F(`The very same file is also in ${f.also.join(', ')}.`, src));
    const known = new Set(ctx.c.entities.map(x => `${x.kind}|${x.value}`)), fresh = f.type === 'statement' ? [] : identifiersOf(e).filter(x => LINK_KINDS.includes(x.kind) && !known.has(`${x.kind}|${x.value}`) && !isNeutral(x.kind, x.value)).slice(0, 8);
    if (fresh.length) facts.push(F(`${e.ref} names identifiers that are not in the story: ${fresh.map(x => x.shown).join(', ')}.`, src));
    return { say: `Read ${e.ref}, ${e.name}.`, facts, data: { fresh: { [e.ref]: fresh } } };
  } },
  money_trail: { about: 'Follow the money in the bank statements', run: async ctx => {
    const m = ctx.money, facts = [];
    if (!m.statements) return { say: 'There is no bank statement in this case.', facts: [F('No bank statement is in this case, so the payments could not be checked.', 'the case record')], data: { money: m } };
    if (m.rows.some(r => r.side === 'out')) facts.push(F(`The statement shows ${m.rows.filter(r => r.side === 'out').length} payment${m.rows.filter(r => r.side === 'out').length === 1 ? '' : 's'} that belong to this case, together ${rupees(m.out)}.`, [...new Set(m.rows.map(r => r.evidence))].join(', ')));
    for (const t of m.to.slice(0, 5)) facts.push(F(`${rupees(t.amount)} went to ${t.to}${t.name && t.name !== t.to ? ` (${t.name})` : ''} in ${t.n} payment${t.n === 1 ? '' : 's'}.`, 'bank statement'));
    for (const r of m.rows.slice(0, 10)) facts.push(F(`${showDay(r.at)}: ${paymentLine(r)}. It counts because ${r.why}.`, `${r.evidence}, bank statement`));
    if (m.back) facts.push(F(`${rupees(m.back)} came in from the same side. Fraudsters often pay a little back to win trust.`, 'bank statement'));
    for (const r of m.maybe.slice(0, 4)) facts.push(F(`To check: ${showDay(r.at)}, ${paymentLine(r)}. It is a first payment to this place around the same day.`, `${r.evidence}, bank statement`));
    return { say: m.rows.length ? `${m.rows.length} payments of this case found, ${rupees(m.out)} out.` : 'No payment in the statement matches the story.', facts: facts.length ? facts : [F('No payment in the statement matches the amounts, days or identifiers in the story.', 'bank statement')], data: { money: m } };
  } },
  read_scan: { about: 'What the phone check found', run: async ctx => {
    if (!ctx.scans.length) return { say: 'No phone was checked in this case.', facts: [] };
    const facts = [];
    for (const s of ctx.scans) {
      const src = `phone scan ${s.ref}`, bad = s.result.apps.filter(a => a.level >= 2);
      facts.push(F(`${s.device} was checked (${s.ref}). ${bad.length ? `${bad.length} app${bad.length === 1 ? '' : 's'} need an answer.` : 'No app stood out. That is a good sign, not proof.'}`, src, '/forensics'));
      if (!s.intact) facts.push(F(`The record of ${s.ref} no longer matches its fingerprint. Do not rely on it.`, src));
      for (const f of s.result.findings.filter(x => x.level >= 1).slice(0, 7)) facts.push(F(`On the phone: ${FINDINGS[f.id].title[0]}.${f.detail ? ` (${f.detail})` : ''}`, src));
      for (const a of bad.slice(0, 6)) facts.push(F(`${app(a)}: ${APP_LEVELS[a.level][0].toLowerCase()}, looks like ${FAMILIES[a.family][0].toLowerCase()}.${a.first ? ` First installed ${showDay(String(a.first).slice(0, 16).replace(' ', 'T'))}.` : ''}`, src));
    }
    return { say: `Read ${ctx.scans.length} phone check${ctx.scans.length === 1 ? '' : 's'}.`, facts };
  } },
  look_at_app: { about: 'Look closely at one app of the checked phone', args: { app: 'the package name' }, run: async (ctx, a) => {
    const hit = findApp(ctx, a.app); if (!hit) return { say: `No such app in the phone check. Apps that stand out: ${ctx.scans.flatMap(s => s.result.apps.filter(x => x.level >= 2).map(x => x.package)).slice(0, 6).join(', ') || 'none'}.`, facts: [], bad: true };
    const { s, a: x } = hit, src = `phone scan ${s.ref}`, day = x.first ? String(x.first).slice(0, 10) : null, first = ctx.money.rows.find(r => r.side === 'out');
    const facts = [F(`${app(x)} came from ${x.installer === 'com.android.vending' ? 'the Play Store' : x.installer ? `another source (${x.installer})` : 'a file, not from a store'}.`, src), ...(x.reasons || []).slice(0, 6).map(r => F(`${x.label || x.package}: ${REASONS[r.id][1][0]}${r.detail ? ` (${r.detail})` : ''}.`, src))];
    if (day && first) { const d = Math.round((Date.parse(first.at.slice(0, 10)) - Date.parse(day)) / DAY); if (d >= 0 && d <= 14) facts.push(F(`It was installed ${d === 0 ? 'on the same day as' : `${d} day${d === 1 ? '' : 's'} before`} the first payment of this case.`, `${src} and bank statement`)); }
    return { say: `${x.label || x.package}: ${APP_LEVELS[x.level][0].toLowerCase()}.`, facts };
  } },
  find_in_scans: { about: 'Was the same app found on other phones', args: { app: 'the package name' }, run: async (ctx, a) => {
    const hit = findApp(ctx, a.app); if (!hit) return { say: 'No such app in the phone check.', facts: [], bad: true };
    const same = (hit.s.also || []).filter(x => x.package === hit.a.package);
    return { say: same.length ? `${hit.a.label || hit.a.package} is also in ${same.length} other phone checks.` : 'This app was not seen on another phone here.', facts: same.length ? [F(`${app(hit.a)} was also found in ${same.map(x => x.ref).slice(0, 6).join(', ')}${same.some(x => x.same_file) ? ', in one of them as the very same file' : ''}.`, 'other phone checks')] : [F(`${app(hit.a)} was not found in another phone check here.`, 'other phone checks')], data: { app_links: same } };
  } },
  network: { about: 'Other cases that name the same number, payment ID, account or link', run: async ctx => {
    const links = await ctx.load.links(), n = await ctx.load.network(), facts = links.slice(0, 8).map(l => F(`Case ${l.ref} (${cut(l.title, 60)}) names the same ${l.shared.map(s => `${KIND_NAMES[s.kind] || s.kind} ${s.value}`).join(', ')}.`, 'other cases'));
    if (n) facts.push(F(`These form network ${n.id} with ${n.size} cases and reports.`, 'the Intelligence desk', '/intel'));
    if (!facts.length) facts.push(F('No other case here names the same identifiers.', 'other cases'));
    return { say: links.length ? `${links.length} other case${links.length === 1 ? ' shares' : 's share'} identifiers.` : 'No other case shares identifiers.', facts, data: { links, network: n } };
  } },
  lookup_identifier: { about: 'Look up one identifier of this case', args: { value: 'a phone number, payment ID, account, link or email of this case' }, run: async (ctx, a) => {
    const v = String(a.value || '').toLowerCase().trim(), all = [...ctx.c.entities, ...ctx.evidence.flatMap(identifiersOf)], e = all.find(x => LINK_KINDS.includes(x.kind) && (x.value.toLowerCase() === v || String(x.shown).toLowerCase() === v));
    if (!e) return { say: 'Only identifiers that are in this case can be looked up.', facts: [], bad: true };
    if (e.role === 'complainant') return { say: 'That belongs to the person who was cheated.', facts: [], bad: true };
    const word = { account: 'account ', txn: 'transaction id ' }[e.kind] || '', r = (await ctx.load.lookup(word + e.value)).results?.find(x => x.kind === e.kind && x.value === e.value), clue = cluesFor(e.kind, e.value), seen = (r?.seen_in || []).filter(s => s.id !== ctx.c.id), facts = [];
    facts.push(F(seen.length ? `${e.shown} is also named in ${seen.length} other place${seen.length === 1 ? '' : 's'} here: ${seen.slice(0, 5).map(s => s.ref).join(', ')}.` : `${e.shown} is not named in any other case or report here.`, 'the Intelligence desk'));
    if (r?.record) facts.push(F(`${e.shown} is on the list as "${r.record.status}"${r.record.note ? `: ${r.record.note}` : ''}.`, 'the Intelligence desk'));
    for (const t of clue.facts.slice(0, 1)) facts.push(F(t, 'public knowledge about this kind of identifier'));
    if (clue.worry) facts.push(F(`${e.shown}: ${clue.worry}`, 'public knowledge about this kind of identifier'));
    if (clue.act) facts.push(F(`${clue.act} can act on ${e.shown}.`, 'public knowledge about this kind of identifier'));
    return { say: `Looked up ${e.shown}: ${seen.length ? `seen in ${seen.length} other place${seen.length === 1 ? '' : 's'}` : 'new here'}.`, facts, data: { seen: [{ kind: e.kind, value: e.value, n: seen.length, listed: r?.record?.status || null }] } };
  } },
  solving_plan: { about: 'How a case like this is solved, step by step', run: async ctx => {
    const p = ctx.c.solving?.[0]; if (!p) return { say: 'No solving plan fits.', facts: [] };
    const src = `solving plan ${p.id}`, href = `/solve#${p.id}`;
    return { say: `Plan ${p.id}: ${p.title}.`, facts: [F(`The plan "${p.title}" fits this case.`, src, href), ...(p.first_move ? [F(`First move: ${p.first_move}`, src, href)] : []), ...(p.tests || []).slice(0, 4).map(t => F(`Test: ${t}`, src, href)), ...(p.proof ? [F(`What proves it: ${p.proof}`, src, href)] : []), ...(p.common_mistake ? [F(`Common mistake: ${p.common_mistake}`, src, href)] : [])], data: { plan: p } };
  } },
  similar_study: { about: 'A solved case of the same kind', run: async ctx => {
    const s = ctx.c.similar?.[0]; if (!s) return { say: 'No case study fits.', facts: [] };
    return { say: `Similar: ${s.title}.`, facts: [F(`A case of the same kind: ${s.title}${s.year ? ` (${s.year})` : ''}. ${s.result || ''}`, 'case study', `/studies#${s.key}`), ...(s.lesson ? [F(`Lesson from it: ${s.lesson}`, 'case study', `/studies#${s.key}`)] : [])], data: { study: { key: s.key, title: s.title } } };
  } },
  deadlines: { about: 'Which time limits apply', run: async ctx => { const d = deadlinesOf(ctx); return { say: d.length ? `${d.length} time limits.` : 'No time limit applies.', facts: d.map(x => F(`${x.what}: ${x.when}.${x.done ? ' The case says this is done.' : x.by && x.late ? ` That day has passed (${showDay(x.by)}). Do it now anyway.` : x.by ? ` Do it by ${showDay(x.by)}.` : ''}`, x.source, x.url)), data: { deadlines: d } }; } },
  drafts: { about: 'Prepare the call, the complaint and the letters for a person to check', run: async ctx => { const d = draftsOf(ctx); return { say: d.length ? `Prepared: ${d.map(x => x.title).join(', ')}.` : 'Nothing to draft.', facts: d.map(x => { const g = gapsIn(x.langs.en); return F(`Draft ready: ${x.title}. ${g.length ? `A person still has to fill in: ${g.slice(0, 5).join('; ')}.` : 'No gaps left.'}`, 'draft') }), data: { drafts: d } }; } }
};
export const safeStory = ctx => redactCase(String(ctx.c.narrative || '')).slice(0, 2600);
