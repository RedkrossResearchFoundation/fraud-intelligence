// The public phone check: a walk through the phone's own settings, and a check of an app file. Nothing is stored or sent.
// Only "Explain simply" sends something: the facts found in the app file, never the file.
import { LANGS, LANG_NAMES, UI, say } from './help-text.js';
import { $, h, clear } from './ui.js';
import { explainBox, savedLang, saveLang, htmlLang } from './explain.js';
import { CHECKS, CHECK_ANSWERS, PHONE_UI, PHONE_LEVELS } from './phone-text.js';
import { fileBox, appCard } from './apk-view.js';

const state = { lang: savedLang() || (/^hi\b/i.test(navigator.language || '') ? 'hi' : 'en'), view: 'start', phone: /iPhone|iPad/.test(navigator.userAgent) ? 'iphone' : 'android', answers: {}, facts: null, installed: false };
const t = k => say(PHONE_UI[k], state.lang), tr = v => say(v, state.lang), view = $('view');

function go(name) { state.view = name; try { history.pushState({ view: name }, ''); } catch { /* the page works without it */ } render(true); }
addEventListener('popstate', e => { state.view = e.state?.view || 'start'; if (state.view === 'app' && !state.facts) state.view = 'file'; render(true); });

function render(move) {
  document.documentElement.lang = document.querySelector('main').lang = htmlLang(state.lang);
  document.title = `${t('page')} | RedKross Research Foundation`;
  for (const b of $('langs').children) b.setAttribute('aria-pressed', String(b.dataset.lang === state.lang));
  $('leave').textContent = say(UI.leave, state.lang); $('sosText').textContent = t('sos'); $('sos1930').textContent = say(UI.call1930, state.lang); $('credit').textContent = t('credit');
  clear(view).append(...{ start, walk, file, app }[state.view]().filter(Boolean));
  if (move) { scrollTo(0, 0); view.querySelector('h1')?.focus({ preventScroll: true }); }
}
const title = text => h('h1', { tabindex: '-1', text });
const back = to => h('p', { class: 'backline noprint' }, h('button', { class: 'btn small line', type: 'button', text: t('back'), onclick: () => go(to) }));

function start() {
  const tile = (key, to) => h('button', { class: 'tile big', type: 'button', text: t(key), onclick: () => go(to) });
  return [title(t('title')), h('p', { class: 'lede', text: t('lede') }), h('div', { class: 'tiles two-tiles' }, tile('walk', 'walk'), tile('file', 'file')), h('p', { class: 'note warn', text: t('safe') })];
}

// ---- The walk through the settings ----
function walk() {
  const list = CHECKS[state.phone], a = state.answers, sum = h('section', { class: 'sec sumbox', 'aria-live': 'polite' });
  const pick = h('fieldset', { class: 'noprint' }, h('legend', { text: t('which') }), h('div', { class: 'opts' }, ['android', 'iphone'].map(p => {
    const i = h('input', { type: 'radio', name: 'phone', value: p, onchange: () => { state.phone = p; state.answers = {}; render(); } }); i.checked = state.phone === p;
    return h('label', { class: 'opt' }, i, h('span', { text: t(p) }));
  })));
  const items = h('ol', { class: 'walk' }, list.map(c => {
    const row = h('li', { class: a[c.key] || null }), act = h('p', { class: 'act-line', hidden: a[c.key] !== 'yes', text: tr(c.act) });
    row.append(...[h('h2', { text: tr(c.ask) }), h('p', { class: 'where' }, h('b', { text: `${t('look')}: ` }), tr(c.where)), c.code ? h('p', { class: 'noprint' }, h('a', { class: 'btn small', href: `tel:${encodeURIComponent(c.code)}`, text: `${t('dial')} ${c.code}` })) : null,
      h('div', { class: 'opts', role: 'group', 'aria-label': tr(c.ask) }, ['yes', 'no', 'unsure'].map(v => {
        const i = h('input', { type: 'radio', name: `q-${c.key}`, value: v, onchange: () => { a[c.key] = v; row.className = v; act.hidden = v !== 'yes'; total(); } }); i.checked = a[c.key] === v;
        return h('label', { class: 'opt' }, i, h('span', { text: tr(CHECK_ANSWERS[v]) }));
      })), act].filter(Boolean));
    return row;
  }));
  function total() {
    const done = list.filter(c => a[c.key]), bad = done.filter(c => a[c.key] === 'yes').sort((x, y) => y.weight - x.weight), now = bad.filter(c => c.weight === 3), rest = bad.filter(c => c.weight < 3), unsure = done.filter(c => a[c.key] === 'unsure'), left = list.length - done.length;
    const level = bad.length ? bad[0].weight : 0, steps = arr => h('ol', { class: 'first' }, arr.map(x => h('li', {}, h('p', {}, x.ask ? h('small', { text: tr(x.ask) }) : null, x.ask ? tr(x.act) : x))));
    clear(sum).append(...[
      !done.length ? h('p', { class: 'small', text: t('sum0') }) : h('div', { class: `verdict ${['none', 'low', 'medium', 'high'][level]}` }, h('p', { class: 'say', text: bad.length ? tr(PHONE_LEVELS[level]) : t('sumOk') }), left ? h('p', { class: 'small', text: `${left} ${t('left')}` }) : null),
      now.length ? h('div', {}, h('h2', { text: t('sumBad') }), steps([t('bankFirst'), ...now]), h('p', { class: 'note warn', text: t('safe') })) : null,
      rest.length ? h('div', {}, h('h2', { text: t('sumMid') }), steps(rest)) : null,
      unsure.length ? h('div', {}, h('p', { class: 'note' }, t('unsure')), h('ul', { class: 'pts' }, unsure.map(c => h('li', { text: tr(c.ask) })))) : null,
      done.length ? h('div', { class: 'act noprint' }, bad.length ? h('a', { class: 'btn primary', href: '/help', text: t('help') }) : null, h('button', { class: 'btn', type: 'button', text: t('print'), onclick: () => print() }), h('button', { class: 'btn line', type: 'button', text: t('again'), onclick: () => { state.answers = {}; render(true); } })) : null
    ].filter(Boolean));
  }
  total();
  return [back('start'), title(t('walk')), pick, h('p', { class: 'hint', text: t('walkHint') }), items, sum];
}

// ---- One app file ----
function file() { return [back('start'), title(t('file')), fileBox(state.lang, facts => { state.facts = facts; state.installed = false; go('app'); })]; }
function app() {
  const f = state.facts, explain = h('div', { class: 'noprint' }, explainBox(() => ({ kind: 'apk', facts: f, installed: state.installed }), { lang: () => state.lang, title: PHONE_UI.explain }), h('p', { class: 'hint', text: t('sent') }));
  return [back('file'), title(t('file')), appCard(f, state.lang, { installed: state.installed, onInstalled: v => { state.installed = v; render(); }, extra: [explain] }),
    h('div', { class: 'act noprint' }, h('a', { class: 'btn primary', href: '/help', text: t('help') }), h('button', { class: 'btn', type: 'button', text: t('another'), onclick: () => go('file') }), h('button', { class: 'btn line', type: 'button', text: t('print'), onclick: () => print() }))];
}

for (const l of LANGS) $('langs').append(h('button', { type: 'button', 'data-lang': l, lang: htmlLang(l), text: LANG_NAMES[l], onclick: () => { state.lang = l; saveLang(l); render(); } }));
// Someone may be looking over their shoulder: one tap leaves for a plain page, and Back does not return here.
$('leave').addEventListener('click', () => { state.answers = {}; state.facts = null; clear(view); location.replace('https://www.google.com/search?q=weather+today'); });
if (/^#(walk|file)$/.test(location.hash)) state.view = location.hash.slice(1);
try { history.replaceState({ view: state.view }, ''); } catch { /* the page works without it */ }
render(false);
