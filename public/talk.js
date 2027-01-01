// The companion page. The talk lives in this tab only; with the person's tick it is also kept in this browser for 30 days.
// Everything shown comes from /api/help and is set as text, never as HTML.
import { h, clear, api, safeUrl } from './ui.js';
import { LANGS, LANG_NAMES, UI, say } from './help-text.js';
import { PAGE } from './talk-text.js';
import { PHONE_UI } from './phone-text.js';
import { savedLang, saveLang, htmlLang, listenButton, lines } from './explain.js';

const $ = id => document.getElementById(id), KEY = 'ifcm-talk', DAYS = 30, me = { state: null, lang: savedLang() || (/^hi/i.test(navigator.language || '') ? 'hi' : 'en'), ticks: new Set(), last: null, desk: false, busy: false, aloud: false, keep: false, story: false };
const T = k => say(PAGE[k], me.lang), U = k => say(UI[k], me.lang), log = $('log'), ask = $('ask'), text = $('text');
const store = { get() { try { const v = JSON.parse(localStorage.getItem(KEY)); return v && Date.now() - v.at < DAYS * 864e5 ? v : null; } catch { return null; } }, set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* it still works for this visit */ } }, drop() { try { localStorage.removeItem(KEY); } catch { /* nothing kept */ } } };
const remember = () => { if (me.keep && me.state) store.set({ at: Date.now(), state: me.state, ticks: [...me.ticks], lang: me.lang }); };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const show = el => { log.append(el); return el; }, bubble = (words, cls = '') => show(h('div', { class: `m ${cls}`.trim(), text: words }));
const down = () => ask.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
function aloud(els) { if (me.aloud && els.length) listenButton(me.lang, () => els).click(); }
const copy = get => { const b = h('button', { class: 'btn small line', type: 'button', text: T('copy'), onclick: async () => { try { await navigator.clipboard.writeText(get()); b.textContent = U('copied'); } catch { b.textContent = '1930'; } } }); return b; };
const dial = n => h('a', { class: 'btn small primary', href: `tel:${n}`, text: U('call').replace('{n}', n) });

// ---- One turn ----
async function turn(input, mine) {
  if (me.busy) return; me.busy = true;
  // The question stays in the talk, above the answer to it.
  if (mine) { const q = ask.querySelector('.q'); if (q && open?.key !== 'story') bubble(q.textContent); bubble(mine, 'me'); }
  clear(ask); const wait = bubble(T('busy'), 'wait');
  try {
    const r = await api('/api/help', { method: 'POST', body: { action: 'talk', state: me.state, input, lang: me.lang } });
    wait.remove(); me.state = r.state; me.last = r; me.desk = r.desk; remember(); await draw(r);
  } catch (err) { wait.remove(); bubble(err.status === 429 && me.lang === 'en' ? err.message : T('failed'), 'stop'); if (me.last) question(me.last); } finally { me.busy = false; tools(); }
}
async function draw(r) {
  const said = r.say.map(s => bubble(s.text, s.tone || ''));
  if (r.dial) { const b = said.at(-1) || null, a = h('p', { class: 'm quiet' }, dial(r.dial)); if (b) b.after(a); else show(a); }
  if (r.care) show(h('p', { class: 'm quiet' }, dial('14416'), ' ', dial('112')));
  if (r.script) said.push(script(r));
  if (r.plan) said.push(...plan(r.plan));
  if (r.question) { await answer(r.question, r.about); if (me.last) question({ ask: { key: 'free', text: '', free: true, options: [] } }); down(); return; }
  question(r); aloud([...said, ...ask.querySelectorAll('.q')]); down();
}
function script(r) {
  const words = h('p', { class: 'script', text: r.script }), doList = h('ul', { class: 'do-list' }, r.list.map(x => { const box = h('input', { type: 'checkbox' }); box.checked = me.ticks.has(x.key); box.addEventListener('change', () => { if (box.checked) me.ticks.add(x.key); else me.ticks.delete(x.key); remember(); }); return h('li', {}, h('label', {}, box, h('span', { text: x.text }))); }));
  show(h('div', { class: 'wide-m' }, words, h('div', { class: 'row' }, dial('1930'), copy(() => r.script), listenButton(me.lang, () => [words])), doList, r.after ? h('p', { class: 'small', text: r.after }) : null)); return words;
}
const item = x => h('li', {}, h('p', { text: x.text }), x.call || x.url || x.page ? h('div', { class: 'go' }, x.call ? dial(x.call) : null, safeUrl(x.url) ? h('a', { class: 'btn small', href: safeUrl(x.url), target: '_blank', rel: 'noopener noreferrer', text: new URL(x.url).host.replace(/^www\./, '') }) : null, x.page ? h('a', { class: 'btn small', href: x.page, text: say(PHONE_UI.walk, me.lang) }) : null) : null);
function plan(p) {
  const now = h('ol', { class: 'first' }, p.steps.now.map(item)), more = (title, ...kids) => h('details', {}, h('summary', { text: title }), ...kids), letter = p.letters?.complaint ? p.letters.complaint[me.lang === 'hi' ? 'hi' : 'en'] : null, area = letter ? h('textarea', { spellcheck: 'false', 'aria-label': U('complaint') }) : null; if (area) area.value = letter;
  show(h('div', { class: 'wide-m' }, h('h2', { text: p.situation.title }), p.care ? null : h('p', { text: p.situation.truth || p.situation.what }), h('h3', { text: U('doNow') }), now,
    h('div', { class: 'row' }, listenButton(me.lang, () => [...now.querySelectorAll('p')])),
    p.steps.next.length ? more(U('doNext'), h('ol', { class: 'rest' }, p.steps.next.map(item))) : null, p.dont.length ? more(U('dont'), h('ul', { class: 'rest' }, p.dont.map(d => h('li', { text: d })))) : null, p.keep.length ? more(U('keep'), h('ul', { class: 'rest' }, p.keep.map(d => h('li', { text: d })))) : null,
    p.rules.length ? more(U('rule'), ...p.rules.map(r => h('p', {}, r.text, ' ', safeUrl(r.url) ? h('a', { href: safeUrl(r.url), target: '_blank', rel: 'noopener noreferrer', text: r.source }) : null)), p.self_paid ? h('p', { text: p.self_paid }) : null) : null,
    area ? more(U('complaint'), area, h('div', { class: 'row' }, copy(() => area.value))) : null, h('p', {}, h('a', { href: '/help', text: T('full') }))));
  return [...now.querySelectorAll('p')];
}
// A question in the person's own words. The answer is written by the AI when one is set up, and checked sentence by sentence on the server.
async function answer(q, about) {
  const el = bubble('', ''), wait = h('p', { text: U('explaining') }); el.append(wait); let source = '';
  try {
    for await (const m of lines({ action: 'explain', kind: 'situation', situation: about, text: me.state.text, answers: me.state.answers, question: q, lang: me.lang }, null, undefined)) {
      if (m.type === 'text') { wait.remove(); el.append(h('p', { text: m.t })); down(); } else if (m.type === 'restart') { clear(el); el.append(wait); } if (m.source) source = m.source; if (m.type === 'error') throw new Error(m.error);
    }
    wait.remove(); if (source === 'care') el.classList.add('care'); if (source === 'ai') el.append(h('p', { class: 'src', text: U('byAi') })); aloud([...el.children].filter(x => !x.classList.contains('src')));
  } catch { clear(el).append(h('p', { text: T('failed') })); }
}

// ---- The question that is open now ----
let open = null, picked = new Set();
function question(r) {
  open = r.ask; picked = new Set(); clear(ask); if (!open) return;
  const as = open.as || open.key, one = o => turn({ kind: 'pick', key: as, value: o.value }, o.label);
  const opts = open.options.map(o => { const b = h('button', { class: 'opt', type: 'button', text: o.label, ...(open.many ? { 'aria-pressed': 'false' } : {}) }); b.addEventListener('click', () => { if (!open.many) return one(o); if (picked.has(o.value)) picked.delete(o.value); else picked.add(o.value); b.setAttribute('aria-pressed', String(picked.has(o.value))); go.disabled = !picked.size; }); return b; });
  const go = h('button', { class: 'btn primary', type: 'button', disabled: true, text: open.next || T('send'), onclick: () => turn({ kind: 'pick', key: open.key, value: [...picked] }, open.options.filter(o => picked.has(o.value)).map(o => o.label).join(', ')) });
  const skip = open.skip ? h('button', { class: `opt quiet`, type: 'button', text: open.skip, onclick: () => turn(open.many ? { kind: 'pick', key: open.key, value: [] } : { kind: 'skip', key: open.key }, open.skip) }) : null;
  ask.append(...[open.text ? h('p', { class: 'q', text: open.text }) : null, opts.length || skip ? h('div', { class: 'opts' }, opts, skip) : null, open.many ? h('div', { class: 'row' }, go) : null].filter(Boolean));
  $('box').hidden = false; text.inputMode = open.number ? 'numeric' : 'text';
}
$('box').addEventListener('submit', e => { e.preventDefault(); const v = text.value.trim(); if (!v || me.busy) return; stopMic(); text.value = ''; grow(); turn({ kind: 'text', key: open?.free ? open.key : '', value: v }, v); });
text.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('box').requestSubmit(); } });
const grow = () => { text.rows = Math.min(7, Math.max(2, text.value.split('\n').length + Math.floor(text.value.length / 60))); }; text.addEventListener('input', grow);

// ---- Speaking. The browser may send the voice to its maker, so it asks first ----
const Heard = window.SpeechRecognition || window.webkitSpeechRecognition; let mic = null, allowed = false;
function stopMic() { if (mic) { const m = mic; mic = null; try { m.stop(); } catch { /* it had stopped */ } } $('mic').setAttribute('aria-pressed', 'false'); $('mic').textContent = T('speak'); }
function listen() {
  const before = text.value ? `${text.value.trim()} ` : ''; mic = new Heard(); const mine = mic; mic.lang = me.lang === 'en' ? 'en-IN' : 'hi-IN'; mic.interimResults = true; mic.continuous = true;
  mic.onresult = e => { if (mic !== mine) return; text.value = before + [...e.results].map(r => r[0].transcript).join(' ').replace(/\s+/g, ' '); grow(); }; mic.onerror = e => { if (e.error !== 'no-speech' && e.error !== 'aborted') say1(T('micFail')); stopMic(); }; mic.onend = () => { if (mic === mine) stopMic(); };
  try { mic.start(); $('mic').setAttribute('aria-pressed', 'true'); $('mic').textContent = T('stopSpeak'); text.placeholder = T('hearing'); text.focus(); } catch { say1(T('micFail')); stopMic(); }
}
const say1 = words => { bubble(words, 'quiet'); down(); };
if (Heard) $('mic').hidden = false;
$('mic').addEventListener('click', () => {
  if (mic) { stopMic(); return; } if (allowed) { listen(); return; }
  const box = h('div', { class: 'panel' }, h('p', { text: T('micAsk') }), h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', text: T('micYes'), onclick: () => { allowed = true; clear($('panel')); listen(); } }), h('button', { class: 'btn', type: 'button', text: T('micNo'), onclick: () => { clear($('panel')); text.focus(); } })));
  clear($('panel')).append(box); box.scrollIntoView({ block: 'nearest' });
});

// ---- Under the talk: read aloud, remember, a person, a code ----
function tools() {
  const tick = (key, on, change) => { const box = h('input', { type: 'checkbox' }); box.checked = on; box.addEventListener('change', () => change(box.checked)); return h('label', { class: 'check' }, box, h('span', { text: T(key) })); };
  clear($('tools')).append(...[
    'speechSynthesis' in window ? tick('read', me.aloud, v => { me.aloud = v; if (!v) speechSynthesis.cancel(); }) : null,
    tick('keep', me.keep, v => { me.keep = v; if (v) remember(); else store.drop(); tools(); }),
    me.desk && me.state && (me.state.text || me.state.situation) ? h('button', { class: 'btn small', type: 'button', text: T('human'), onclick: handover }) : null,
    me.desk ? h('button', { class: 'btn small line', type: 'button', text: T('haveCode'), onclick: code }) : null,
    h('button', { class: 'btn small line', type: 'button', text: T('forget'), onclick: forget }), me.keep ? h('p', { class: 'hint', text: T('keepNote') }) : null].filter(Boolean));
}
const field = (key, label, more = {}) => { const id = `f-${key}`; return h('div', { class: 'field' }, h('label', { for: id, text: T(label) }), h('input', { id, type: 'text', autocomplete: 'off', ...more })); };
const panel = (title, ...kids) => { const p = h('section', { class: 'panel' }, h('h2', { tabindex: '-1', text: title }), ...kids); clear($('panel')).append(p); p.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' }); p.querySelector('h2').focus({ preventScroll: true }); return p; };
const bad = (form, err) => { form.querySelector('.note.bad')?.remove(); form.append(h('p', { class: 'note bad', role: 'alert', text: me.lang === 'en' && err.message ? err.message : T('failed') })); };
function handover() {
  const yes = h('input', { type: 'checkbox', id: 'f-yes' }), send = h('button', { class: 'btn primary', type: 'submit', text: T('give'), disabled: true }), form = h('form', { novalidate: true }, field('name', 'name', { maxlength: '80' }), field('contact', 'contact', { maxlength: '120' }), h('div', { class: 'field' }, h('label', { class: 'check' }, yes, h('span', { text: T('consent') }))), h('div', { class: 'row' }, send, h('button', { class: 'btn line', type: 'button', text: T('cancel'), onclick: () => clear($('panel')) })));
  yes.addEventListener('change', () => { send.disabled = !yes.checked; });
  form.addEventListener('submit', async e => { e.preventDefault(); if (!yes.checked || send.disabled) return; send.disabled = true; try { const r = await api('/api/help', { method: 'POST', body: { action: 'handover', state: me.state, consent: true, name: $('f-name').value, contact: $('f-contact').value, lang: me.lang } }); panel(T('human'), h('p', { text: T('codeIs') }), h('code', { class: 'bigcode', text: r.code }), h('div', { class: 'row' }, copy(() => r.code), dial('1930'))); } catch (err) { send.disabled = false; bad(form, err); } });
  panel(T('human'), h('p', { text: T('humanLede') }), form);
}
function code() {
  const form = h('form', { novalidate: true }, field('code', 'code', { maxlength: '20', autocapitalize: 'characters', spellcheck: 'false' }), h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'submit', text: T('check') })), h('div', { class: 'got' }));
  form.addEventListener('submit', async e => { e.preventDefault(); const value = $('f-code').value.trim(), got = form.querySelector('.got'); form.querySelector('.note.bad')?.remove(); if (value.length < 12) { $('f-code').focus(); return; } try {
    const r = await api('/api/help', { method: 'POST', body: { action: 'follow', code: value, lang: me.lang } });
    clear(got).append(h('p', { class: 'note', text: `${r.ref}. ${r.status}` }), h('h3', { class: 'block', text: T('fromDesk') }), h('p', { class: 'say-desk', text: r.message || T('noMessage') }), h('div', { class: 'row' }, h('button', { class: 'btn small danger', type: 'button', text: T('takeBack'), onclick: async () => { try { await api('/api/help', { method: 'POST', body: { action: 'takeback', code: value } }); panel(T('takeBack'), h('p', { text: T('takenBack') })); } catch (err) { bad(form, err); } } })));
  } catch (err) { clear(got); bad(form, err); } });
  panel(T('haveCode'), form); $('f-code').focus();
}
function forget() { store.drop(); stopMic(); Object.assign(me, { state: null, ticks: new Set(), last: null, keep: false }); clear(log); clear($('panel')); text.value = ''; turn({ kind: 'start' }); }

// ---- Language and leaving ----
function words() {
  document.documentElement.lang = htmlLang(me.lang); document.title = `${T('title')} | RedKross Research Foundation`;
  for (const b of $('langs').children) b.setAttribute('aria-pressed', String(b.dataset.lang === me.lang));
  $('leave').textContent = U('leave'); $('sosText').textContent = U('urgent'); $('sos1930').textContent = U('call1930'); $('title').textContent = T('title'); $('lede').textContent = T('lede'); $('textLabel').textContent = T('type'); text.placeholder = T('type'); $('send').textContent = T('send'); $('mic').textContent = T('speak'); tools();
}
for (const l of LANGS) $('langs').append(h('button', { type: 'button', lang: htmlLang(l), 'data-lang': l, 'aria-pressed': 'false', text: LANG_NAMES[l], onclick: () => { if (l === me.lang || me.busy) return; me.lang = l; saveLang(l); words(); if (!me.state?.text && !me.state?.situation) clear(log); turn({ kind: 'start' }); } }));
$('leave').addEventListener('click', () => { store.drop(); location.replace('https://www.google.com/search?q=weather+today'); });
const old = store.get(); if (old) { me.state = old.state; me.ticks = new Set(old.ticks || []); me.keep = true; if (LANGS.includes(old.lang)) me.lang = old.lang; }
words(); turn({ kind: 'start' });
