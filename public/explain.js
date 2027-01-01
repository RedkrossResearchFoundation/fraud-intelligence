// The "Explain simply" box used on every page. One tap on a language gives a plain explanation of what is on screen,
// and the reader can then ask in their own words. Answers come from /api/help: written by the AI when one is set up, otherwise by hand.
// Text is always set as text, never as HTML. Nothing is kept except the chosen language, in this browser.
import { LANGS, LANG_NAMES, UI, say } from './help-text.js';
import { h, clear, clock } from './ui.js';

const KEY = 'ifcm-lang', HTML_LANG = { en: 'en', hi: 'hi', hing: 'hi-Latn' };
export function savedLang() { try { const v = localStorage.getItem(KEY); return LANGS.includes(v) ? v : null; } catch { return null; } }
export function saveLang(v) { try { localStorage.setItem(KEY, v); } catch { /* it still works for this visit */ } }
export const htmlLang = lang => HTML_LANG[lang] || 'en';

// ---- Reading aloud, with a voice that is on this device only, so the text is not sent anywhere ----
const speech = 'speechSynthesis' in window ? window.speechSynthesis : null;
function voiceFor(lang) {
  if (!speech) return null;
  const own = speech.getVoices().filter(v => v.localService), code = v => v.lang.replace('_', '-').toLowerCase();
  const pick = l => own.find(v => code(v) === `${l}-in`) || own.find(v => code(v).startsWith(l));
  return lang === 'en' ? pick('en') : lang === 'hi' ? pick('hi') : pick('hi') || own.find(v => code(v) === 'en-in') || null;
}
// Helpline numbers are read digit by digit.
const spoken = t => t.replace(/\b(1930|112|1098|181|14416|1947)\b/g, n => [...n].join(' '));
let reading = null;
function stopReading() { if (reading) { const r = reading; reading = null; speech.cancel(); r.end(); } }
addEventListener('pagehide', stopReading);
// A button that reads the given elements one after another and marks the one being read.
export function listenButton(lang, elements) {
  const b = h('button', { class: 'btn small line', type: 'button', text: say(UI.listen, lang), hidden: !voiceFor(lang) });
  if (speech && b.hidden) speech.addEventListener('voiceschanged', () => { b.hidden = !voiceFor(lang); });
  b.addEventListener('click', () => {
    if (reading && reading.button === b) { stopReading(); return; }
    stopReading();
    const list = elements(), voice = voiceFor(lang);
    if (!list.length || !voice) return;
    const mine = reading = { button: b, end() { b.textContent = say(UI.listen, lang); for (const e of list) e.classList.remove('said'); } };
    b.textContent = say(UI.stop, lang);
    const next = i => {
      if (reading !== mine) return;
      for (const [n, e] of list.entries()) e.classList.toggle('said', n === i);
      if (i >= list.length) { stopReading(); return; }
      const u = new SpeechSynthesisUtterance(spoken(list[i].textContent));
      u.voice = voice; u.lang = voice.lang; u.rate = 0.92;
      u.onend = u.onerror = () => next(i + 1);
      speech.speak(u);
    };
    next(0);
  });
  return b;
}

// Reads the answer line by line as the server sends it.
export async function* lines(body, token, signal) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const stop = clock(`POST /api/help ${String(body.action || body.kind || 'explain').slice(0, 40)}`); let ok = false;
  try {
    const res = await fetch('/api/help', { method: 'POST', headers, body: JSON.stringify(body), signal });
    if (!res.ok || !res.body) { const e = await res.json().catch(() => null); throw new Error((e && e.error) || ''); }
    const reader = res.body.getReader(), decoder = new TextDecoder();
    let held = '';
    for (;;) {
      const { value, done } = await reader.read();
      held += done ? decoder.decode() : decoder.decode(value, { stream: true });
      const parts = held.split('\n');
      held = parts.pop();
      for (const p of parts) if (p.trim()) yield JSON.parse(p);
      if (done) { if (held.trim()) yield JSON.parse(held); ok = true; return; }
    }
  } finally { stop(ok); }
}

// input: what to explain, for example { kind: 'technique', ref: 'T0401' }, or a function that returns it when the reader taps.
// lang: a function that gives the page's language; the box then shows one button instead of three. token: for the admin pages.
export function explainBox(input, { lang: pageLang, token, title } = {}) {
  const out = h('div', { class: 'xp-out', hidden: true }), buttons = new Map();
  let running = null, lang = 'en';
  const name = title || UI.explain;

  async function ask(question) {
    if (running) running.abort();
    stopReading();
    const stop = running = new AbortController(), L = lang, t = k => say(UI[k], L);
    if (!question) clear(out);
    out.hidden = false; out.lang = htmlLang(L);
    out.querySelector('.xp-more')?.remove();
    const text = h('div', { class: 'xp-text', 'aria-live': 'polite', 'aria-busy': 'true' }), wait = h('p', { class: 'xp-wait', text: t('explaining') }), after = h('div', { class: 'xp-more' });
    if (question) out.append(h('p', { class: 'xp-q' }, h('b', { text: `${t('you')}: ` }), question));
    out.append(text, wait, after);
    let slow = 0, meta = {}, source = '', any = false;
    try {
      const base = typeof input === 'function' ? input() : input;
      for await (const m of lines({ action: 'explain', ...base, lang: L, ...(question ? { question } : {}) }, token ? token() : null, stop.signal)) {
        if (!out.isConnected) { stop.abort(); return; }
        if (m.type === 'meta') { meta = m; source = m.source; if (m.source === 'ai' && m.local) slow = setTimeout(() => { if (!any) wait.textContent = `${t('explaining')} ${t('slow')}`; }, 3500); }
        else if (m.type === 'text') { any = true; text.append(h('p', { text: m.t })); }
        else if (m.type === 'restart') { clear(text); source = m.source; }
        else if (m.type === 'done') source = m.source;
        else if (m.type === 'error') throw new Error(m.error);
      }
      wait.remove();
      if (source === 'care') text.classList.add('care');
      after.append(...foot(L, meta, source, text));
    } catch (err) {
      if (stop.signal.aborted) return;
      wait.remove();
      if (!any) text.append(h('p', { class: 'xp-bad', text: err.message && L === 'en' ? err.message : t('failed') }));
      after.append(...foot(L, meta, any ? source : '', text));
    } finally { clearTimeout(slow); text.removeAttribute('aria-busy'); if (running === stop) running = null; }
  }

  // Under an answer: where it came from, listen, a few likely questions, and a box to ask another.
  function foot(L, meta, source, text) {
    const t = k => say(UI[k], L), id = `xp-${Math.random().toString(36).slice(2, 9)}`;
    const note = source === 'ai' ? `${t('byAi')}${meta.local === false ? ` ${t('cloud')}` : ''}` : source === 'hand' || source === 'care' ? t('byHand') : '';
    const box = h('input', { type: 'text', id, maxlength: '400', autocomplete: 'off' });
    const form = h('form', { class: 'xp-ask' }, h('label', { for: id, text: t('askLabel') }), h('div', { class: 'xp-line' }, box, h('button', { class: 'btn small', type: 'submit', text: t('ask') })));
    form.addEventListener('submit', e => { e.preventDefault(); const q = box.value.trim(); if (q.length < 2) { box.focus(); return; } ask(q); });
    return [
      note ? h('p', { class: 'xp-src' }, note) : null,
      h('div', { class: 'xp-tools' }, listenButton(L, () => [...text.children])),
      source === 'care' ? null : h('div', { class: 'chips' }, (meta.suggest || []).map(q => h('button', { class: 'chip', type: 'button', text: q, onclick: () => ask(q) }))),
      source === 'care' ? null : form
    ].filter(Boolean);
  }

  const bar = h('div', { class: 'xp-bar' });
  if (pageLang) {
    const b = h('button', { class: 'btn small', type: 'button', text: say(name, pageLang()), onclick: () => { lang = pageLang(); ask(); } });
    bar.append(b);
  } else {
    bar.append(h('span', { class: 'xp-name', text: say(name, 'en') }), h('span', { class: 'xp-langs' }, LANGS.map(l => {
      const b = h('button', { class: 'chip', type: 'button', lang: htmlLang(l), 'aria-pressed': 'false', text: LANG_NAMES[l], onclick: () => {
        lang = l; saveLang(l);
        for (const [k, x] of buttons) x.setAttribute('aria-pressed', String(k === l));
        ask();
      } });
      buttons.set(l, b);
      return b;
    })));
  }
  return h('section', { class: 'xp noprint', 'aria-label': say(name, pageLang ? pageLang() : 'en') }, bar, out);
}
