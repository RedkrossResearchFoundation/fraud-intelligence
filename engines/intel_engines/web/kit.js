// What the three pages of the desk share: building elements, asking the desk, signing in, the links at the top.
// Text from a case or from a tool is always set as text, never as HTML.
export const $ = id => document.getElementById(id);
export const h = (tag, props, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v; else if (k === 'text') el.textContent = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid !== null && kid !== undefined && kid !== false) el.append(kid);
  return el;
};
export const clear = el => { el.replaceChildren(); return el; };
// Fills an element anew. Parts that are false or missing are left out, so a condition can stand in the list.
export const put = (el, ...kids) => { el.replaceChildren(...kids.flat(Infinity).filter(k => k !== null && k !== undefined && k !== false)); return el; };
// The time now, as this computer's clock shows it.
export const stamp = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19);
export const many = (n, one, more = `${one}s`) => `${Number(n).toLocaleString('en-IN')} ${n === 1 ? one : more}`;
export const link = url => { try { const u = new URL(url); return ['http:', 'https:'].includes(u.protocol) ? u.href : null; } catch { return null; } };
export const when = s => { const d = new Date(String(s).replace(' ', 'T')); return Number.isNaN(d.getTime()) ? String(s || '') : d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }); };

// A file for the person to keep. data is text, a Blob, or bytes written in base64.
export function save(name, data, type = 'text/plain', base64 = false) {
  const blob = data instanceof Blob ? data : base64 ? new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type }) : new Blob([data], { type });
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// The key: the page carries the key of this computer, unless the owner switched sign-in on. Then each person types their own.
const KEY = 'engines-key';
let key = typeof document === 'undefined' ? '' : document.querySelector('meta[name=engines-token]')?.content || sessionStorage.getItem(KEY) || '';      // without a page (in a test) there is no key
export const token = () => key;

function askKey(why) {
  return new Promise(done => {
    const box = h('input', { type: 'password', autocomplete: 'off', 'aria-label': 'Your key', placeholder: 'Your key' });
    const d = h('dialog', { class: 'signin' }, h('form', { method: 'dialog', onsubmit: () => { key = box.value.trim(); sessionStorage.setItem(KEY, key); d.remove(); done(); } },
      h('h2', {}, 'Sign in'), h('p', { class: 'hint' }, why || 'This desk asks every person for their own key. The owner gives it to you on the tools page.'), box, h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'submit' }, 'Use this key'))));
    document.body.append(d); d.showModal(); box.focus();
  });
}

export async function call(path, options = {}) {
  for (let turn = 0; turn < 3; turn++) {
    if (!key) await askKey();
    let r;
    try { r = await fetch(path, { ...options, headers: { 'x-engines-token': key, ...(options.body ? { 'content-type': 'application/json' } : {}) } }); } catch { throw new Error('The desk does not answer. Is the black window still open?'); }
    if (r.status === 401) { key = ''; sessionStorage.removeItem(KEY); await askKey('This key was not accepted. Enter your own key.'); continue; }
    if (!r.ok) throw new Error((await r.json().catch(() => null))?.error || `The request failed (${r.status}).`);
    return r;
  }
  throw new Error('No key was accepted.');
}
export const get = async path => (await call(path)).json();
export const post = async (path, body) => (await call(path, { method: 'POST', body: JSON.stringify(body) })).json();

// An answer that comes line by line: each line is handed to seen as soon as it is there.
export async function lines(path, body, seen) {
  const res = await call(path, { method: 'POST', body: JSON.stringify(body) }), read = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = '';
  for (;;) {
    const { value, done } = await read.read();
    const parts = (rest + (value || '')).split('\n'); rest = done ? '' : parts.pop();
    for (const l of parts) if (l.trim()) seen(JSON.parse(l));
    if (done) break;
  }
}

// The links at the top, and who is working.
export async function top(here) {
  const state = await get('/api/state'), nav = $('nav');
  if (nav) clear(nav).append(...[['/', 'Cases'], ['/board', 'Board'], ['/tools', 'Tools, people and log']].map(([href, t]) => h('a', { href, 'aria-current': href === here ? 'page' : null }, t)));
  const who = $('who');
  if (who) who.textContent = `${state.me.name}, ${state.me.role}`;
  return state;
}
export const may = (state, right) => state.me.rights.includes(right);

// ---- Time: how long something took, and how long it may still take ----
// A length of time in plain words. about: rounded, for a guess.
export function spell(ms, about = false) {
  const s = Math.max(0, Number(ms) || 0) / 1000;
  if (s < 1) return about ? 'a second' : s < .01 ? 'under 0.01 s' : `${s < .095 ? s.toFixed(2) : s.toFixed(1)} s`;
  if (s < 60) return about ? `${Math.max(1, Math.round(s / (s < 10 ? 1 : 5)) * (s < 10 ? 1 : 5))} s` : `${s < 10 ? s.toFixed(1) : Math.round(s)} s`;
  const m = Math.floor(s / 60), rest = Math.round(s - m * 60);
  if (m < 60) return about || !rest ? `${Math.round(s / 60)} min` : `${m} min ${rest} s`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}
// How long a run like this took before on this computer: the middle of the nearest earlier runs. The desk works it out the same way.
export function usual(history, { mode, ai = false, live = false, tools = false }) {
  const ok = h => h.seconds > 0, same = history.filter(h => ok(h) && h.mode === mode && !!h.ai === !!ai && !!h.live === !!live && !!h.tools === !!tools), near = history.filter(h => ok(h) && !!h.ai === !!ai);
  const got = (same.length ? same : near).slice(0, 9).map(h => h.seconds).sort((a, b) => a - b);
  return got.length ? { seconds: got[Math.floor(got.length / 2)], runs: got.length, exact: same.length > 0 } : null;
}
// A clock for work in hand. It ticks into el, which is no live region, so a screen reader is not interrupted every second.
// step(key, done, of) tells it how far a counted step is, so that it can say how much is left of that step.
export function pace(el, guessMs = 0) {
  const t0 = performance.now(); let now = { key: '', at: t0, done: 0, of: 0 }, last = t0;
  const show = () => {
    const gone = performance.now() - t0, left = now.of && now.done && now.done < now.of ? (last - now.at) / now.done * (now.of - now.done) - (performance.now() - last) : 0;
    el.textContent = [`${spell(gone)} so far`, left > 900 ? `about ${spell(left, true)} left in this step` : guessMs > gone + 900 && !now.of ? `earlier runs like this took about ${spell(guessMs, true)}` : ''].filter(Boolean).join(', ');
  };
  const timer = setInterval(show, 500); show();
  return {
    step(key, done, of) { const t = performance.now(); if (key !== now.key) now = { key, at: last, done: 0, of }; now.done = done; now.of = of; last = t; show(); },
    stop() { clearInterval(timer); el.textContent = ''; return performance.now() - t0; },
  };
}
