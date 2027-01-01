// The help page: pick what happened, answer a few questions, get the first steps. Nothing is stored: the answers live in this tab
// until it is closed, and they are sent only to /api/help, which does not keep them either.
import { LANGS, LANG_NAMES, GROUPS, SITUATIONS, QUESTIONS, UI, say } from './help-text.js';
import { PHONE_UI } from './phone-text.js';
import { $, h, clear, api } from './ui.js';
import { explainBox, listenButton, savedLang, saveLang, htmlLang } from './explain.js';

const state = { lang: savedLang() || (/^hi\b/i.test(navigator.language || '') ? 'hi' : 'en'), step: 1, situation: null, text: '', guessed: [], answers: {}, amount: '', ticks: new Set(), result: null, letter: 'complaint', letterLang: null };
const t = k => say(UI[k], state.lang), tr = v => say(v, state.lang), view = $('view');
const nameOf = key => tr(SITUATIONS.find(s => s.key === key).name);
let busy = false;

// ---- Steps and the Back button. The address never says what was picked. ----
function go(step, { push = true } = {}) {
  state.step = step;
  if (push) try { history.pushState({ step }, ''); } catch { /* the page works without it */ }
  render(true);
}
addEventListener('popstate', e => {
  const step = (e.state && e.state.step) || 1;
  state.step = step === 3 && !state.result ? 2 : step === 2 && !state.situation && !state.text ? 1 : step;
  render(true);
});

function render(move) {
  document.documentElement.lang = htmlLang(state.lang);
  document.querySelector('main').lang = htmlLang(state.lang);
  document.title = `${t('help')} | RedKross Research Foundation`;
  for (const b of $('langs').children) b.setAttribute('aria-pressed', String(b.dataset.lang === state.lang));
  $('leave').textContent = t('leave'); $('sosText').textContent = t('urgent'); $('sos1930').textContent = t('call1930'); $('sos112').textContent = t('call112'); $('note').textContent = t('note');
  $('sos').hidden = state.step === 3;
  clear(view).append(...(state.step === 3 && state.result ? answer(state.result) : state.step === 2 ? questions() : start()).flat().filter(Boolean));
  if (move) { scrollTo(0, 0); view.querySelector('h1')?.focus({ preventScroll: true }); }
}
const title = text => h('h1', { tabindex: '-1', text });
const trouble = () => h('p', { class: 'note bad', role: 'alert', text: t('failed') });

// ---- 1. What happened ----
function start() {
  const box = h('textarea', { id: 'own', maxlength: '4000', placeholder: t('ownPlace') }), msg = h('p', { class: 'note bad', role: 'alert', hidden: true });
  box.value = state.text;
  box.addEventListener('input', () => { state.text = box.value; });
  const next = h('button', { class: 'btn primary', type: 'submit', text: t('next') });
  const form = h('form', { class: 'panel own', novalidate: true }, h('label', { for: 'own', text: t('own') }), box, h('p', { class: 'hint', text: t('ownHint') }), h('div', { class: 'row' }, next), msg);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (busy) return;
    if (state.text.trim().length < 6) { msg.textContent = t('pickFirst'); msg.hidden = false; box.focus(); return; }
    busy = true; next.disabled = true; next.textContent = t('working');
    try {
      const r = await api('/api/help', { method: 'POST', body: { action: 'read', text: state.text, lang: state.lang } });
      state.guessed = r.situations.map(s => s.key); state.situation = state.guessed[0] || 'other'; state.answers = { ...r.answers }; state.amount = r.amount || '';
      busy = false;
      if (r.care) { await finish(); return; }          // no more questions for someone in that state: straight to the answer
      go(2);
    } catch { busy = false; next.disabled = false; next.textContent = t('next'); msg.textContent = t('failed'); msg.hidden = false; }
  });
  const pick = key => { state.situation = key; state.guessed = []; state.answers = key === 'debit' ? { money: 'yes' } : {}; state.amount = ''; go(2); };
  return [
    title(t('title')), h('p', { class: 'lede', text: t('lede') }), h('p', { class: 'talk-link' }, h('a', { class: 'btn', href: '/talk', text: t('talk') }), h('span', { text: t('talkNote') })),
    ...GROUPS.map(g => h('section', { class: 'group' }, h('h2', { text: tr(g.name) }), h('div', { class: 'tiles' }, SITUATIONS.filter(s => s.group === g.key).map(s =>
      h('button', { class: 'tile', type: 'button', 'aria-pressed': String(state.situation === s.key), text: tr(s.name), onclick: () => pick(s.key) }))))),
    form
  ];
}

// ---- 2. A few questions ----
function questions() {
  const a = state.answers, form = h('form', { novalidate: true });
  const field = key => {
    const q = QUESTIONS[key], many = q.many;
    return h('fieldset', { 'data-q': key }, h('legend', { text: tr(q.ask) }), h('div', { class: 'opts' }, q.options.map(([v, name]) => {
      const input = h('input', { type: many ? 'checkbox' : 'radio', name: key, value: v });
      input.checked = many ? (a[key] || []).includes(v) : a[key] === v;
      input.addEventListener('change', () => {
        if (many) a[key] = input.checked ? [...(a[key] || []), v] : a[key].filter(x => x !== v); else a[key] = v;
        if (key === 'money') more.hidden = v !== 'yes';
      });
      return h('label', { class: 'opt' }, input, h('span', { text: tr(name) }));
    })));
  };
  const sum = h('input', { type: 'text', id: 'sum', inputmode: 'numeric', autocomplete: 'off', maxlength: '16' });
  sum.value = state.amount;
  sum.addEventListener('input', () => { state.amount = sum.value; });
  const more = h('div', { hidden: a.money !== 'yes' }, field('when'), field('paid'), h('div', { class: 'field sum' }, h('label', { for: 'sum', text: t('amount') }), sum));
  const show = h('button', { class: 'btn primary', type: 'submit', text: t('showPlan') }), msg = h('div');
  const held = state.situation === 'frozen';
  form.append(...[held ? null : field('money'), held ? null : more, field('shared'), field('now'), held ? null : field('done')].filter(Boolean),
    h('div', { class: 'act' }, show, h('button', { class: 'btn', type: 'button', text: t('back'), onclick: () => history.back() })), msg);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (busy) return;
    show.disabled = true; show.textContent = t('working'); clear(msg);
    if (!(await finish())) { show.disabled = false; show.textContent = t('showPlan'); msg.append(trouble()); }
  });
  const others = state.guessed.filter(k => k !== state.situation);
  return [
    title(t('fewQ')), h('p', { class: 'lede', text: t('skip') }),
    h('div', { class: 'kind' }, h('b', { text: state.guessed.length ? `${t('readAs')}: ${nameOf(state.situation)}` : nameOf(state.situation) }), h('button', { class: 'btn small line', type: 'button', text: t('change'), onclick: () => history.back() })),
    others.length ? h('div', { class: 'chips' }, others.map(k => h('button', { class: 'chip', type: 'button', text: nameOf(k), onclick: () => { state.situation = k; render(); } }))) : null,
    form
  ];
}

async function finish() {
  if (busy) return false;
  busy = true;
  try {
    state.result = await api('/api/help', { method: 'POST', body: { action: 'assess', situation: state.situation, text: state.text, lang: state.lang, answers: { ...state.answers, amount: state.amount } } });
    state.ticks = new Set(); state.letter = 'complaint'; state.letterLang = null;
    if (state.step !== 3) go(3); else render(false);
    return true;
  } catch { return false; } finally { busy = false; }
}

// ---- 3. What to do ----
const words = x => (x.more ? `${x.text} ${x.more}` : x.text);
const sec = (name, ...kids) => h('section', { class: 'sec' }, h('h2', { text: name }), ...kids);
const dial = s => (s.call ? h('a', { class: 'btn primary', href: `tel:${s.call}`, text: t('call').replace('{n}', s.call) }) : null);
const inside = s => (s.page ? h('a', { class: 'btn', href: s.page, target: '_blank', text: say(PHONE_UI.walk, state.lang) }) : null);
const site = s => (s.url ? h('a', { class: 'btn', href: s.url, target: '_blank', rel: 'noopener noreferrer', text: t('open').replace('{n}', new URL(s.url).hostname.replace(/^www\./, '')) }) : null);
// Gaps the person has to fill in are marked, so they are not read out as they stand.
const gaps = text => text.split(/(\[[^\]]+\])/).map(p => (p.startsWith('[') ? h('mark', { text: p }) : p));
function copyButton(get) {
  const b = h('button', { class: 'btn small', type: 'button', text: t('copy') });
  b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(get()); b.textContent = t('copied'); setTimeout(() => { b.textContent = t('copy'); }, 2500); }
    catch { const area = document.querySelector('.draft'); if (area) { area.focus(); area.select(); } }
  });
  return b;
}

function answer(r) {
  const s = r.situation, told = h('div', { class: 'told' }), L = state.lang;
  told.append(...[s.what && h('p', { text: s.what }), s.truth && h('p', { class: 'key' }, h('span', { text: s.truth })), s.next && h('p', { text: s.key === 'other' ? s.next : `${t('theyMay')}: ${s.next}` }), h('p', { text: t('notFault') })].filter(Boolean));
  const say1930 = r.script ? h('p', { class: 'say' }, ...gaps(r.script)) : null;
  const care = r.urgency.key === 'care';
  return [
    title(care ? t('careNote') : s.title || t('help')),
    r.also.length || s.read ? h('div', { class: 'chips noprint' }, r.also.map(k => h('button', { class: 'chip', type: 'button', text: `${t('alsoLike')}: ${k.name}`, onclick: () => { state.situation = k.key; finish(); scrollTo(0, 0); } }))) : null,
    care ? careBox(r) : h('p', { class: `urg ${r.urgency.level}`, text: r.urgency.text }),
    sec(t('doNow'), h('ol', { class: 'first' }, r.steps.now.filter(x => !(care && x.key === 'support')).map(x => h('li', {}, h('p', { text: words(x) }), x.call || x.url || x.page ? h('div', { class: 'go noprint' }, dial(x), site(x), inside(x)) : null)))),
    s.key !== 'other' || !care ? sec(t('whatHappened'), told, h('div', { class: 'row noprint' }, listenButton(L, () => [...told.children])),
      explainBox(() => ({ kind: 'situation', situation: s.key, text: state.text, answers: { ...state.answers, amount: state.amount } }), { lang: () => state.lang })) : null,
    say1930 ? sec(t('sayThis'), say1930, h('div', { class: 'row noprint' }, h('a', { class: 'btn small primary', href: 'tel:1930', text: t('call1930') }), copyButton(() => r.script), listenButton(L, () => [say1930]))) : null,
    r.steps.next.length || r.steps.done.length ? sec(t('doNext'), r.steps.next.length ? h('p', { class: 'hint noprint', text: t('tick') }) : null,
      h('ul', { class: 'then' }, r.steps.next.map(x => {
        const box = h('input', { type: 'checkbox' });
        box.checked = state.ticks.has(x.key);
        box.addEventListener('change', () => { if (box.checked) state.ticks.add(x.key); else state.ticks.delete(x.key); });
        return h('li', {}, h('label', {}, box, h('span', { text: words(x) })), x.call ? h('a', { class: 'noprint', href: `tel:${x.call}`, text: t('call').replace('{n}', x.call) }) : null, x.page ? h('a', { class: 'noprint', href: x.page, target: '_blank', text: say(PHONE_UI.walk, state.lang) }) : null, x.url ? h('a', { class: 'noprint', href: x.url, target: '_blank', rel: 'noopener noreferrer', text: t('open').replace('{n}', new URL(x.url).hostname.replace(/^www\./, '')) }) : null);
      })),
      r.steps.done.length ? h('ul', { class: 'done', 'aria-label': t('alreadyDone') }, r.steps.done.map(x => h('li', { text: `${t('alreadyDone')}: ${x.text}` }))) : null) : null,
    sec(t('atRisk'), h('ul', { class: 'risks' }, [...r.exposure].sort((a, b) => b.level - a.level).map(e => h('li', { class: e.level ? null : 'none' }, h('b', { text: e.name }), h('span', { class: `lv l${e.level}`, text: e.label }), h('span', { class: 'why', text: e.why }))))),
    h('div', { class: 'two' }, sec(t('dont'), h('ul', { class: 'pts' }, r.dont.map(x => h('li', { text: x })))), sec(t('keep'), h('ul', { class: 'pts' }, r.keep.map(x => h('li', { text: x }))))),
    r.rules.length ? sec(t('rule'), ...r.rules.map(x => h('p', { class: 'rule' }, x.text, h('small', {}, `${t('source')}: `, h('a', { href: x.url, target: '_blank', rel: 'noopener noreferrer', text: x.source })))), r.self_paid ? h('p', { class: 'rule', text: r.self_paid }) : null) : null,
    r.letters.complaint ? sec(t('complaint'), letters(r)) : null,
    r.links.matrix || r.links.study ? sec(t('more'), h('ul', { class: 'read noprint' },
      r.links.study ? h('li', {}, `${t('realCase')}: `, h('a', { href: r.links.study.href, text: r.links.study.name })) : null,
      r.links.matrix ? h('li', {}, h('a', { href: r.links.matrix.href, text: t('seeMatrix') })) : null,
      r.links.solve ? h('li', {}, h('a', { href: r.links.solve.href, text: t('forStaff') })) : null,
      h('li', {}, h('a', { href: '/report', text: t('reportUs'), onclick: () => { if (state.text) try { sessionStorage.setItem('report-draft', state.text); } catch { /* optional */ } } })))) : null,
    h('div', { class: 'act noprint' }, h('button', { class: 'btn', type: 'button', text: t('print'), onclick: () => print() }), h('button', { class: 'btn', type: 'button', text: t('back'), onclick: () => history.back() }), h('button', { class: 'btn line', type: 'button', text: t('again'), onclick: reset })),
    h('p', { class: 'foot2', text: t('note') })
  ];
}
function careBox(r) {
  const step = [...r.steps.now, ...r.steps.next].find(x => x.key === 'support');
  return h('div', { class: 'care' }, h('p', { text: r.care || (step ? step.text : r.urgency.text) }), h('div', { class: 'btns noprint' }, h('a', { class: 'btn primary', href: 'tel:14416', text: t('call').replace('{n}', '14416') }), h('a', { class: 'btn', href: 'tel:112', text: t('call').replace('{n}', '112') })));
}

// The complaint and the bank letter, in English or Hindi, to edit, copy or print.
function letters(r) {
  if (!state.letterLang) state.letterLang = state.lang === 'hi' ? 'hi' : 'en';
  const box = h('div'), area = h('textarea', { class: 'draft', 'aria-label': t('complaint'), spellcheck: 'false' }), paper = h('div', { class: 'printonly draftprint' });
  const fill = () => { area.value = r.letters[state.letter][state.letterLang]; area.lang = state.letterLang; paper.textContent = area.value; for (const b of box.querySelectorAll('[data-set]')) b.setAttribute('aria-pressed', String(b.dataset.set === state.letter || b.dataset.set === state.letterLang)); };
  const chip = (set, text, use) => h('button', { class: 'chip', type: 'button', 'data-set': set, text, onclick: () => { use(); fill(); } });
  area.addEventListener('input', () => { paper.textContent = area.value; });
  box.append(h('p', { class: 'hint', text: t('complaintHint') }), h('div', { class: 'chips noprint' },
    r.letters.bank ? [chip('complaint', t('complaintTab'), () => { state.letter = 'complaint'; }), chip('bank', t('bankLetter'), () => { state.letter = 'bank'; })] : null,
    chip('en', t('english'), () => { state.letterLang = 'en'; }), chip('hi', t('hindi'), () => { state.letterLang = 'hi'; })), area, paper, h('div', { class: 'row noprint' }, copyButton(() => area.value)));
  fill();
  return box;
}

function reset() {
  Object.assign(state, { situation: null, text: '', guessed: [], answers: {}, amount: '', result: null, ticks: new Set() });
  go(1);
}

// Wipes what is on screen first, then replaces this page in the history, so the Back button of the browser does not bring it back.
$('leave').addEventListener('click', () => { reset(); clear(view); location.replace('https://www.google.com/search?q=weather+today'); });

for (const l of LANGS) $('langs').append(h('button', { type: 'button', lang: htmlLang(l), 'data-lang': l, 'aria-pressed': 'false', text: LANG_NAMES[l], onclick: async () => {
  if (l === state.lang) return;
  state.lang = l; state.letterLang = null; saveLang(l);
  if (state.step === 3) { const ticks = state.ticks; if (await finish()) { state.ticks = ticks; render(false); } } else render(false);
} }));

// Another page can send someone here with their own words, through this tab's storage, never through the address.
try { const from = sessionStorage.getItem('help-draft'); if (from) { sessionStorage.removeItem('help-draft'); state.text = from.slice(0, 4000); } } catch { /* optional */ }
try { history.replaceState({ step: 1 }, ''); } catch { /* optional */ }
render(false);
