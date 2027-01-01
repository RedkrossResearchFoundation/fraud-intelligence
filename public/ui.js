// Shared by the tool pages: a tiny element builder (text is always set as text, never as HTML) and an API helper.
export const $ = id => document.getElementById(id);

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid !== null && kid !== undefined && kid !== false) el.append(kid);
  return el;
}

export const clear = el => { while (el.firstChild) el.firstChild.remove(); return el; };

// ---- How long things take -------------------------------------------------------------------------------------------
// A small clock at the corner of every page. While the site works on something it says how long that has taken so far and, when
// the same kind of work was done here before, how long it usually takes. Afterwards it says how long it took.

// A length of time in plain words. about: rounded, for a guess.
export function spell(ms, about = false) {
  const s = Math.max(0, Number(ms) || 0) / 1000;
  if (s < 1) return about ? 'a second' : s < .01 ? 'under 0.01 s' : `${s < .095 ? s.toFixed(2) : s.toFixed(1)} s`;
  if (s < 60) return about ? `${Math.max(1, Math.round(s / (s < 10 ? 1 : 5)) * (s < 10 ? 1 : 5))} s` : `${s < 10 ? s.toFixed(1) : Math.round(s)} s`;
  const m = Math.floor(s / 60), rest = Math.round(s - m * 60);
  if (m < 60) return about || !rest ? `${Math.round(s / 60)} min` : `${m} min ${rest} s`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}
export const middle = list => { const s = [...list].filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
// The name under which the time of a piece of work is remembered: what was asked, never what was typed.
export const workName = (method, path, body) => `${method} ${String(path).split('?')[0]}${body && typeof body.action === 'string' ? ` ${body.action.slice(0, 40)}` : ''}`;
const recall = name => { try { const v = JSON.parse(localStorage.getItem(`took:${name}`) || '[]'); return Array.isArray(v) ? v.filter(Number.isFinite) : []; } catch { return []; } };
const remember = (name, ms) => { try { localStorage.setItem(`took:${name}`, JSON.stringify([Math.round(ms), ...recall(name)].slice(0, 7))); } catch { /* no store: no guess next time */ } };
// A clock for counted work (employee 12 of 68). It ticks into el, which is no live region, and says what is left of the step in hand.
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
// How long a run of the AI employees like this one took here before: the middle of the nearest earlier runs.
export function usualRun(history, { mode = 'balanced', ai = false, live = false } = {}) {
  const ok = x => x.seconds > 0, same = history.filter(x => ok(x) && x.mode === mode && !!x.ai === !!ai && !!x.live === !!live && !x.tools), near = history.filter(x => ok(x) && !!x.ai === !!ai);
  const got = (same.length ? same : near).slice(0, 9).map(x => x.seconds);
  return got.length ? { seconds: middle(got), runs: got.length, exact: same.length > 0 } : null;
}
const working = new Map();
let pill = null, pillNow = null, pillSaid = null, ticker = 0, fade = 0;
function tick() {
  const first = [...working.values()][0]; if (!first) return;
  const gone = performance.now() - first.at, known = middle(recall(first.name));
  if (gone < 350) return;                                 // quick work is over before the eye finds the clock
  pill.hidden = false; pillSaid.textContent = '';
  pillNow.textContent = `Working: ${spell(gone)} so far${known > gone + 900 ? `, usually about ${spell(known, true)}` : ''}`;
}
// Starts the clock for one piece of work and returns the function that stops it. ok false: it failed, so its time is not learned from.
export function clock(name) {
  if (typeof document === 'undefined') return () => 0;
  if (!pill) { pillNow = h('span'); pillSaid = h('span', { role: 'status' }); pill = h('div', { class: 'clockpill noprint', hidden: true }, pillNow, pillSaid); document.body.append(pill); }
  const id = Symbol('work'); working.set(id, { name, at: performance.now() });
  clearTimeout(fade); if (!ticker) ticker = setInterval(tick, 500);
  return (ok = true) => {
    const w = working.get(id); if (!w) return 0;
    const ms = performance.now() - w.at; working.delete(id);
    if (ok) remember(name, ms);
    if (!working.size) {
      clearInterval(ticker); ticker = 0; pillNow.textContent = ''; pill.hidden = false;
      pillSaid.textContent = ok ? `Done in ${spell(ms)}` : `Stopped after ${spell(ms)}`;
      fade = setTimeout(() => { pill.hidden = true; }, 7000);
    }
    return ms;
  };
}

export async function api(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  const done = body !== undefined || method !== 'GET' ? clock(workName(method, path, body)) : null;   // work that was asked for is timed, loading a page is not
  let res;
  try { res = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch { done?.(false); throw new Error('Could not reach the server. Check your connection and try again.'); }
  let data = null;
  try { data = await res.json(); } catch { /* not JSON */ }
  done?.(res.ok);
  if (!res.ok) {
    const err = new Error((data && data.error) || `The request failed (${res.status}).`);
    err.status = res.status;
    throw err;
  }
  return data;
}

// Only http and https links from the data are ever made clickable.
export const safeUrl = url => { try { const u = new URL(url); return ['http:', 'https:'].includes(u.protocol) ? u.href : null; } catch { return null; } };

export const RISK_WORDS = { high: 'High risk', medium: 'Some risk', low: 'Weak signs', none: 'No known signs' };
