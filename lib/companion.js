// The companion on /talk: one question at a time, in English, Hindi or Hinglish.
// The page keeps the talk and sends it along each time, so nothing is stored here. Only when the person says yes is it handed to the desk.
// All words are written by hand. Questions in the person's own words go to "Explain simply" (lib/explain.js), whose AI sentences are checked.
import { createHash, randomInt, randomUUID } from 'node:crypto';
import { assess, readStory, cleanAnswers, cleanLang, inCrisis, situationByKey, TEXT_MAX } from './assess.js';
import { redactCase } from './entities.js';
import { CARE } from './help-faq.js';
import { SITUATIONS, QUESTIONS, say } from '../public/help-text.js';
import { TALK, CALL_LIST, DESK_STATUS } from '../public/talk-text.js';
import { HttpError, rateLimit, ipHash } from './http.js';
import { query, dbConfigured } from './db.js';

const list = v => (Array.isArray(v) ? v : []), short = (v, n) => redactCase(String(v ?? '').replace(/[<>\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, n);
const CALL_ITEMS = ['bank', 'utr', 'to', 'time'], ASK = { bank: 'askBank', utr: 'askUtr', to: 'askTo', time: 'askTime' };
export function cleanState(s) {
  const v = s && typeof s === 'object' ? s : {}, call = v.call && typeof v.call === 'object' ? v.call : {};
  return {
    text: typeof v.text === 'string' ? v.text.slice(0, TEXT_MAX) : '', situation: situationByKey.has(v.situation) ? v.situation : null, sure: v.sure === true, guess: list(v.guess).filter(k => situationByKey.has(k)).slice(0, 3), answers: cleanAnswers({ answers: v.answers }),
    asked: [...new Set(list(v.asked).filter(k => [...Object.keys(QUESTIONS), 'amount', 'callNow', ...CALL_ITEMS].includes(k)))], cared: v.cared === true, warned: v.warned === true, prep: v.prep === true, scripted: v.scripted === true, rest: v.rest === true,
    call: Object.fromEntries(CALL_ITEMS.map(k => [k, typeof call[k] === 'string' ? call[k].slice(0, 120) : ''])), planned: v.planned === true
  };
}
const QUESTION = /[?？]\s*$|^\s*(?:kya|kaise|kab|kyu\w*|kaun|kitn\w+|kahan|what|how|when|why|who|where|can|should|will|is|do|does|am)\b|^\s*(?:क्या|कैसे|कब|क्यों|कौन|कितन\S*|कहाँ|कहां)(?=\s)/i;
// Lines of the 1930 call with the gaps filled from what the person gave.
export function fillScript(script, call) {
  let s = String(script || ''); const put = (re, v) => { if (v) s = s.replace(re, () => v); };
  put(/\[(?:time|समय)\]/, call.time); put(/\[(?:date and time|तारीख़ और समय|tareekh aur samay|tareekh aur time)\]/, call.time);
  put(/\[(?:number|नंबर)\]/, call.utr); put(/\[(?:bank name|बैंक का नाम|bank ka naam)\]/, call.bank);
  return s;
}

// One turn. input: { kind: 'start' | 'text' | 'pick' | 'skip', key, value }. Returns { state, say, ask, script, list, plan, question, call }.
export function talk(rawState, input = {}, { lang = 'en', customRules = [], now = Date.now() } = {}) {
  const L = cleanLang(lang), t = (k, o = {}) => say(TALK[k], L).replace(/\{(\w+)\}/g, (_, x) => o[x] ?? ''), st = cleanState(rawState), out = { say: [] }, tell = (text, tone) => { if (text) out.say.push({ text, ...(tone ? { tone } : {}) }); }, option = (value, words) => ({ value, label: say(words, L) });
  const kind = ['start', 'text', 'pick', 'skip'].includes(input.kind) ? input.kind : 'start', key = String(input.key || ''), value = input.value;

  if (kind === 'text') {
    const raw = String(value ?? '').slice(0, 3000), clean = short(raw, 3000);
    if (!clean) return { ...ask(st), state: st };
    if (clean.length < raw.trim().length * 0.99 && /\[[^\]]*removed[^\]]*\]/i.test(clean)) tell(t('secret'));
    if (inCrisis(raw)) { st.text = `${st.text}\n${clean}`.trim().slice(0, TEXT_MAX); if (!st.answers.now.includes('low')) st.answers.now.push('low'); st.cared = false; st.rest = false; }
    else if (key === 'amount') { const n = Number(clean.replace(/[^\d.]/g, '')); if (n > 0 && n <= 1e11) st.answers.amount = Math.round(n); st.asked.push('amount'); }
    else if (CALL_ITEMS.includes(key)) { st.call[key] = clean.slice(0, 120); st.asked.push(key); }
    else if (st.sure && QUESTION.test(clean)) return { state: st, say: out.say, question: clean.slice(0, 400), about: st.situation || 'other' };
    else {
      st.text = `${st.text}${st.text ? '\n' : ''}${clean}`.slice(0, TEXT_MAX); if (st.sure) tell(t('noted'));
      const r = readStory(st.text, { customRules }); if (!st.sure) st.guess = r.situations.slice(0, 3);
      for (const [k, v] of Object.entries(r.answers)) if (Array.isArray(v) ? !st.answers[k].length : !st.answers[k]) st.answers[k] = v; else if (k === 'now') st.answers.now = [...new Set([...st.answers.now, ...v])];
      if (r.amount && !st.answers.amount) st.answers.amount = r.amount;
      st.planned = false;
    }
  } else if (kind === 'pick') {
    if (key === 'situation') {
      if (value === 'yes' && st.guess[0]) { st.situation = st.guess[0]; st.sure = true; } else if (situationByKey.has(value)) { st.situation = value; st.sure = true; } else if (value === 'no') st.guess = [];
    } else if (key === 'care') { st.cared = true; st.rest = value === 'stop'; }
    else if (key === 'callNow') { st.asked.push('callNow'); if (value === 'prepare') st.prep = true; if (value === 'called' && !st.answers.done.includes('c1930')) st.answers.done.push('c1930'); }
    else if (key === 'goOn') st.scripted = true;
    else if (Object.hasOwn(QUESTIONS, key)) { const next = cleanAnswers({ answers: { ...st.answers, [key]: value } }); next.amount = st.answers.amount; st.answers = next; st.asked.push(key); }
  } else if (kind === 'skip' && key) st.asked.push(key);
  st.asked = [...new Set(st.asked)];
  return { ...ask(st), state: st };

  // What comes next. The order is the order of danger, then of what decides the first steps.
  function ask(s) {
    const a = s.answers, asked = k => s.asked.includes(k), choose = (k, many) => ({ ...out, ask: { key: k, text: say(QUESTIONS[k].ask, L), many: Boolean(many), options: QUESTIONS[k].options.map(([v, w]) => option(v, w)), skip: many ? t('none') : t('skip'), next: many ? t('next') : null } });
    if (s.rest) { tell(t('careRest'), 'care'); s.rest = false; return { ...out, care: true, ask: { key: 'care', text: '', options: [option('go', TALK.careOn)] } }; }
    if (a.now.includes('low') && !s.cared) { tell(say(CARE, L), 'care'); return { ...out, care: true, ask: { key: 'care', text: t('careAsk'), options: [option('go', TALK.careOn), option('stop', TALK.careStop)] } }; }
    if (a.now.includes('danger') && !s.warned) { tell(t('danger'), 'stop'); s.warned = true; out.dial = '112'; }
    if (!s.text && !s.situation) { tell(t('hello')); tell(t('safe'), 'quiet'); return { ...out, ask: { key: 'story', text: t('pick'), free: true, options: SITUATIONS.filter(x => x.key !== 'other').slice(0, 8).map(x => option(x.key, x.name)), as: 'situation' } }; }
    if (!s.sure) {
      if (s.guess.length) return { ...out, ask: { key: 'situation', text: t('sounds', { name: say(situationByKey.get(s.guess[0]).name, L) }), options: [option('yes', TALK.yes), ...s.guess.slice(1).map(k => option(k, situationByKey.get(k).name)), option('no', TALK.no)] } };
      return { ...out, ask: { key: 'situation', text: t('unsure'), options: SITUATIONS.map(x => option(x.key, x.name)) } };
    }
    const lost = a.money === 'yes' || s.situation === 'debit', fresh = lost && ['hour', 'today', null].includes(a.when);
    if (!a.money && s.situation !== 'debit' && !asked('money')) return choose('money');
    if (lost && !a.when && !asked('when')) return choose('when');
    if (lost && ['hour', 'today', 'd3'].includes(a.when) && !a.done.includes('c1930') && !asked('callNow')) { out.dial = '1930'; return { ...out, ask: { key: 'callNow', text: t('callNow'), options: [option('prepare', TALK.prepare), option('called', TALK.called), option('later', TALK.later)] } }; }
    if (s.prep && !s.scripted) {
      if (!a.amount && !asked('amount')) return { ...out, ask: { key: 'amount', text: t('amount'), free: true, number: true, options: [], skip: t('skip') } };
      for (const k of CALL_ITEMS) if (!s.call[k] && !asked(k) && !(k === 'to' && a.paid.length === 1 && a.paid[0] === 'cash')) return { ...out, ask: { key: k, text: t(ASK[k]), free: true, options: [], skip: t('skip') } };
      const r = plan(s); tell(t('script')); out.dial = '1930';
      if (s.call.time && !r.script.includes(s.call.time)) r.script += { en: ` It went at about ${s.call.time}.`, hi: ` समय लगभग: ${s.call.time}।`, hing: ` Samay lagbhag: ${s.call.time}.` }[L];
      const to = s.call.to ? { en: ` The money went to ${s.call.to}.`, hi: ` पैसा यहाँ गया: ${s.call.to}।`, hing: ` Paisa yahan gaya: ${s.call.to}.` }[L] : '';
      return { ...out, script: `${fillScript(r.script, s.call)}${to}`, list: CALL_LIST.map(([k, w]) => ({ key: k, text: say(w, L) })), after: t('busy'), ask: { key: 'goOn', text: '', options: [option('done', TALK.goOn)] } };
    }
    if (lost && !a.amount && !asked('amount')) return { ...out, ask: { key: 'amount', text: t('amount'), free: true, number: true, options: [], skip: t('skip') } };
    if (lost && !a.paid.length && !asked('paid')) return choose('paid', true);
    if (!a.shared.length && !asked('shared')) return choose('shared', true);
    if (!asked('now') && !a.now.includes('danger')) return choose('now', true);
    if (!a.done.length && !asked('done') && (lost || fresh)) return choose('done', true);
    const p = plan(s); if (!s.planned) { tell(t('plan')); s.planned = true; }
    return { ...out, plan: p, ask: { key: 'free', text: t('more'), free: true, options: [] } };
  }
  function plan(s) { const r = assess({ situation: s.situation, text: s.text, answers: s.answers }, { lang: L, customRules, now }); return { situation: r.situation, urgency: r.urgency, steps: r.steps, dont: r.dont, keep: r.keep, rules: r.rules, self_paid: r.self_paid, script: r.script ? fillScript(r.script, s.call) : null, letters: r.letters, links: r.links, care: r.care }; }
}

// ---- Handing over to a person ----
const LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ', print = code => createHash('sha256').update(`handover|${code}`).digest('hex'), tidyCode = c => String(c || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
const EN = (k, v) => say(QUESTIONS[k].options.find(o => o[0] === v)?.[1] || ['', '', ''], 'en');
export const deskOpen = () => dbConfigured() && (process.env.ADMIN_TOKEN || '').length >= 24 && process.env.HANDOVER !== 'off';
export async function handOver(request, body) {
  if (!deskOpen()) throw new HttpError(503, 'No desk is set up on this site. Please call 1930.');
  if (body.consent !== true) throw new HttpError(400, 'Please tick the box to agree first.');
  const from = ipHash(request), st = cleanState(body.state), lang = cleanLang(body.lang), a = st.answers;
  if (!rateLimit(`handover|${from}`, 3, 60 * 60_000).ok || (await query(`select count(*)::int as n from handovers where ip_hash = $1 and created_at > now() - interval '1 day'`, [from]))[0].n >= 5) throw new HttpError(429, 'Several talks were handed over from here already. Please use the code you have.');
  if (!st.text && !st.situation) throw new HttpError(400, 'Tell a little about what happened first.');
  const s = st.situation ? situationByKey.get(st.situation) : null, row = (label, v) => (v ? `${label}: ${v}.` : null), many = k => a[k].map(v => EN(k, v)).join(', ');
  const narrative = [st.text || `The person chose: ${say(s.name, 'en')}.`, '', 'Answers on the help page:', row('Kind of trouble', s ? say(s.name, 'en') : ''), row('Did money go', a.money ? EN('money', a.money) : ''), row('When', a.when ? EN('when', a.when) : ''), row('How it was paid', many('paid')), row('Shared or done', many('shared')), row('Right now', many('now')), row('Already done', many('done')), row('Bank', st.call.bank), row('Transaction number', st.call.utr), row('Paid to', st.call.to), row('Time of the payment', st.call.time)].filter(x => x !== null).join('\n');
  const { createCase, cleanCase, updateCase } = await import('./cases.js'), contact = short(body.contact, 120), name = short(body.name, 80);
  const c = await createCase(cleanCase({ narrative, title: `From the help page: ${s ? say(s.name, 'en') : 'not clear yet'}`, complainant: { name, contact }, ...(['hour', 'today'].includes(a.when) ? { incident_at: new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10) } : {}), amount_lost: a.amount || undefined, ...(s && s.type ? { case_type: s.type } : {}) }));
  const code = Array.from({ length: 12 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
  await query('insert into handovers (id, case_id, code_hash, lang, contact, ip_hash) values ($1, $2, $3, $4, $5, $6)', [randomUUID(), c.id, print(code), lang, contact || null, from]);
  await updateCase(c.id, { note: `${a.now.includes('low') ? 'IMPORTANT: this person said that they feel hopeless. Talk to them first, before anything about money. Tele-MANAS: 14416. ' : ''}${a.now.includes('danger') ? 'IMPORTANT: this person said that they may be in physical danger. ' : ''}Handed over from the help page with the person's yes. ${contact ? 'They may be contacted.' : 'No contact was given: write to them in the field "Message to the person".'} They can read that message with their code.` });
  return { code: code.match(/.{4}/g).join('-'), ref: c.ref };
}
async function byCode(request, code) {
  if (!deskOpen()) throw new HttpError(503, 'No desk is set up on this site.');
  const from = ipHash(request), given = tidyCode(code);
  if (!rateLimit(`code|${from}`, 12, 10 * 60_000).ok) throw new HttpError(429, 'Too many tries. Please wait ten minutes.');
  const r = given.length === 12 ? (await query('select h.id, h.case_id, c.ref, c.status, c.desk_message, c.updated_at, c.notes from handovers h join cases c on c.id = h.case_id where h.code_hash = $1', [print(given)]))[0] : null;
  if (!r) throw new HttpError(404, 'This code is not known here. Please check it.');
  return r;
}
export async function follow(request, { code, lang }) {
  const r = await byCode(request, code);
  await query('update handovers set seen_at = now() where id = $1', [r.id]);
  return { ref: r.ref, status: say(DESK_STATUS[r.status] || DESK_STATUS.open, cleanLang(lang)), message: r.desk_message || null, at: r.updated_at instanceof Date ? r.updated_at.toISOString() : r.updated_at };
}
// The person may change their mind. An untouched case is deleted. If work has begun, the desk is told.
export async function takeBack(request, { code }) {
  const r = await byCode(request, code), { deleteCase, updateCase } = await import('./cases.js'), touched = r.status !== 'open' || (r.notes || []).length > 1 || r.desk_message || (await query('select 1 from evidence where case_id = $1 limit 1', [r.case_id])).length;
  if (!touched) { await deleteCase(r.case_id); return { deleted: true }; }
  await updateCase(r.case_id, { note: 'The person took back their permission. Delete this case, unless the law asks you to keep it.', complainant: {} });
  await query('delete from handovers where id = $1', [r.id]);
  return { deleted: false };
}
