// The solving page. The matrix opens it with one button: /solve#T0401 for a technique, #p=<key> for an attack pattern,
// #case=<key> for a real case, #S17 for one plan. With nothing after the # it shows all plans.
// The data files are loaded before this one as plain scripts. Text is always set as text, never as HTML.
const el = id => document.getElementById(id);
function node(tag, props, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(kid);
  return n;
}

// Ticks: {"17": ["c0", "t2"]}. A convenience for the reader; the page works without storage.
const TICKS = 'ifcm-solve-v1';
let ticks = {};
try { ticks = JSON.parse(localStorage.getItem(TICKS) || '{}') || {}; } catch { ticks = {}; }
const isTicked = (n, id) => Array.isArray(ticks[n]) && ticks[n].includes(id);
function tick(n, id, on) {
  const set = new Set(Array.isArray(ticks[n]) ? ticks[n] : []);
  if (on) set.add(id); else set.delete(id);
  if (set.size) ticks[n] = [...set]; else delete ticks[n];
  try { localStorage.setItem(TICKS, JSON.stringify(ticks)); } catch { /* optional */ }
}

const nameOfTechnique = new Map(T.map(t => [t[0], t]));
const column = new Map(TACTICS.map((t, i) => [t[0].slice(2), i]));
const stepsOf = new Map(SOLVES.map(p => [p[0], []]));
for (const [id, plans] of Object.entries(SOLVE_OF)) for (const n of plans.split(' ')) stepsOf.get(Number(n)).push(id);
for (const list of stepsOf.values()) list.sort((a, b) => column.get(a.slice(0, 2)) - column.get(b.slice(0, 2)) || a.localeCompare(b));

function checks(n, kind, items) {
  return node(kind === 't' ? 'ol' : 'ul', { class: 'ticks' }, items.map((text, i) => {
    const id = kind + i, box = node('input', { type: 'checkbox', id: `${kind}-${n}-${i}` });
    box.checked = isTicked(n, id);
    box.addEventListener('change', () => { tick(n, id, box.checked); progress(n); });
    return node('li', {}, box, node('label', { for: box.id, text }));
  }));
}

function planText(p) {
  const [n, group, , title, signal, first, pull, tests, honest, proof, mistake, report] = p;
  return [`HOW TO SOLVE: ${title} (S${n}, ${SOLVE_GROUPS[group]})`, '', `How it reaches you: ${signal}`, '', `FIRST MOVE: ${first}`, '',
    'PULL THIS DATA', ...pull.map(x => `[ ] ${x}`), '', 'RUN THESE TESTS', ...tests.map((x, i) => `[ ] ${i + 1}. ${x}`), '',
    `HONEST EXPLANATION TO RULE OUT: ${honest}`, '', `WHAT PROVES IT: ${proof}`, '', `COMMON MISTAKE: ${mistake}`, '',
    'REPORT TO', ...report.split(' ').map(c => `- ${SOLVE_REPORT[c][0]}: ${SOLVE_REPORT[c][1]}`), '',
    'Source: RedKross India Financial Crime Attack Matrix. General guidance, not legal advice.'].join('\n');
}

const reportRow = c => {
  const [name, when, what, label, url] = SOLVE_REPORT[c];
  return node('div', { class: 'due' }, node('b', { text: name }), node('span', { class: 'when', text: when }), node('p', {}, what, ' ', node('a', { href: url, target: '_blank', rel: 'noopener noreferrer', text: label })));
};

// The long part is built when a card is first opened, so the page stays light with 200 plans.
function body(p) {
  const [n, , , , , first, pull, tests, honest, proof, mistake, report, study] = p;
  const steps = stepsOf.get(n), shown = steps.slice(0, 12);
  const said = node('span', { class: 'count', 'aria-live': 'polite' });
  const copy = async (text, done) => {
    try { await navigator.clipboard.writeText(text); said.textContent = done; }
    catch { said.textContent = 'Copying is blocked here. Select the text and copy it.'; }
  };
  return node('div', { class: 'study-body' },
    explainSlot({ kind: 'solve', ref: `S${n}` }),
    node('p', { class: 'note first' }, node('b', { text: 'First move: ' }), first),
    node('div', { class: 'two' },
      node('div', {}, node('h3', { text: 'Pull this data' }), checks(n, 'c', pull)),
      node('div', {}, node('h3', { text: 'Run these tests' }), checks(n, 't', tests))),
    node('div', { class: 'two' },
      node('div', {}, node('h3', { text: 'Honest explanation to rule out' }), node('p', { text: honest })),
      node('div', {}, node('h3', { text: 'What proves it' }), node('p', { text: proof }))),
    node('p', { class: 'note warn' }, node('b', { text: 'Common mistake: ' }), mistake),
    node('h3', { text: 'Report to' }), node('div', { class: 'dues' }, report.split(' ').map(reportRow)),
    study ? [node('h3', { text: 'A related real case' }), node('p', {}, node('a', { href: `/studies#${study}`, text: STUDIES[study][2] }), ` · ${STUDIES[study][3]} · ${STUDY_STATUS[STUDIES[study][5]]}`)] : null,
    shown.length ? [node('h3', { text: `Steps of the matrix it helps with (${steps.length})` }),
      node('div', { class: 'chain' }, shown.map(id => node('a', { href: `/#T${id}` }, node('b', { text: `T${id}` }), ` ${nameOfTechnique.get(id)[1]}`)), steps.length > shown.length ? node('span', { class: 'small', text: `and ${steps.length - shown.length} more` }) : null)] : null,
    node('div', { class: 'row' },
      node('button', { class: 'btn small', type: 'button', text: 'Copy this plan', onclick: () => copy(planText(p), 'Plan copied') }),
      node('button', { class: 'btn small', type: 'button', text: 'Copy link', onclick: () => copy(`${location.origin}/solve#S${n}`, 'Link copied') }),
      node('button', { class: 'btn small', type: 'button', text: 'Clear ticks', onclick: () => { delete ticks[n]; tick(n, '', false); for (const b of cards.get(n).card.querySelectorAll('input[type=checkbox]')) b.checked = false; progress(n); } }), said));
}

const cards = new Map();
function progress(n) {
  const p = solvePlan(n), done = (ticks[n] || []).length, all = p[6].length + p[7].length, b = cards.get(n).done;
  b.textContent = done ? `${done} of ${all} done` : '';
  b.hidden = !done;
}
for (const p of SOLVES) {
  const [n, group, starts, title, signal] = p, done = node('span', { class: 'badge s-C', hidden: true });
  const card = node('details', { class: 'study', id: `S${n}` }, node('summary', {},
    node('span', { class: 'meta', text: `S${n} · ${SOLVE_GROUPS[group]}` }), node('span', { class: 'name', text: title }), node('span', { class: 'gist keep', text: signal }), node('span', { class: 'tags' }, done)));
  card.addEventListener('toggle', () => { if (card.open && card.childElementCount === 1) card.append(body(p)); });
  cards.set(n, { card, done, group, starts, text: [title, signal, p[5], ...p[6], ...p[7], p[8], p[9], p[10], SOLVE_GROUPS[group]].join(' ').toLowerCase(), title: title.toLowerCase() });
  progress(n);
}

const sections = new Map();
for (const [code, name] of Object.entries(SOLVE_GROUPS)) {
  const head = node('h2', { class: 'block', text: name }), box = node('div', { class: 'studies' });
  sections.set(code, { head, box });
  el('list').append(head, box);
  el('group').append(node('option', { value: code, text: `${name} (${SOLVES.filter(p => p[1] === code).length})` }));
}

const pick = { q: '', group: '', start: '' };
let focused = [];
function layout() {
  const words = pick.q.toLowerCase().split(/\s+/).filter(Boolean);
  const inFocus = new Set(focused);
  el('focusList').append(...focused.map(n => cards.get(n).card));
  for (const n of focused) cards.get(n).card.hidden = false;
  let shown = 0;
  for (const [code, { head, box }] of sections) {
    let any = 0;
    const rows = [...cards].filter(([n, c]) => c.group === code && !inFocus.has(n));
    // With a search, plans whose title holds the words come first.
    if (words.length) rows.sort((a, b) => words.every(w => b[1].title.includes(w)) - words.every(w => a[1].title.includes(w)) || a[0] - b[0]);
    for (const [, c] of rows) {
      const on = (!pick.group || pick.group === code) && (!pick.start || c.starts.includes(pick.start)) && words.every(w => c.text.includes(w));
      c.card.hidden = !on;
      box.append(c.card);
      if (on) any++;
    }
    head.hidden = box.hidden = !any;
    shown += any;
  }
  const total = SOLVES.length - focused.length;
  el('count').textContent = shown ? `${shown} of ${total} ${focused.length ? 'other plans' : 'plans'}` : 'No plan matches. Try fewer words.';
  for (const b of el('starts').children) b.setAttribute('aria-pressed', String(b.dataset.start === pick.start));
}

// What the link asks for: a heading, the plans to show first, and the way back.
function target() {
  let hash = '';
  try { hash = decodeURIComponent(location.hash.slice(1)); } catch { return null; }
  const t = /^T?(\d{4})(?:\.\d{3})?$/i.exec(hash), key = /^(p|case)=([a-z0-9-]+)$/.exec(hash);
  if (t && nameOfTechnique.has(t[1])) {
    const row = nameOfTechnique.get(t[1]), ta = TACTICS.find(x => x[0].slice(2) === t[1].slice(0, 2)), g = STUDY_GUIDE[ta[0]];
    return { meta: `T${t[1]} · ${ta[1]}`, name: row[1], desc: row[2], stage: `At this stage the question is: ${g[0]} Collect first: ${g[1]}`, plans: solvesFor(t[1]).map(p => p[0]), back: `/#T${t[1]}` };
  }
  if (key && key[1] === 'p') {
    const c = CHAINS.find(x => x[0] === key[2]);
    if (c && SOLVE_PATTERN[c[0]]) return { meta: `Attack pattern · ${CRIMES[c[2]]}`, name: c[1], desc: c[3], plans: SOLVE_PATTERN[c[0]].split(' ').map(Number), back: '/' };
  }
  if (key && key[1] === 'case' && Object.hasOwn(STUDIES, key[2])) {
    const s = STUDIES[key[2]], score = new Map();
    for (const p of SOLVES) if (p[12] === key[2]) score.set(p[0], 5);
    for (const [id, [cases, how]] of Object.entries(STUDY_OF)) {
      const at = cases.split(' ').indexOf(key[2]);
      if (at >= 0) solvesFor(id).forEach((p, i) => score.set(p[0], (score.get(p[0]) || 0) + (at ? 0.5 : how === 'D' ? 2 : 1) - (i ? 0.25 : 0)));
    }
    return { meta: `Real case · ${s[3]} · ${s[4]}`, name: s[2], desc: s[9], plans: [...score].sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0]), back: `/#case=${key[2]}` };
  }
  return null;
}
function show() {
  const f = target(), one = /^#S(\d{1,3})$/i.exec(location.hash);
  focused = f ? f.plans : [];
  el('focus').hidden = !f;
  el('findTitle').textContent = f ? 'Find another case' : 'Find your case';
  if (f) {
    el('fMeta').textContent = f.meta; el('fName').textContent = f.name; el('fDesc').textContent = f.desc;
    el('fStage').hidden = !f.stage; el('fStage').textContent = f.stage || '';
    el('fBack').href = f.back;
  }
  clearPick();
  if (f && focused.length) cards.get(focused[0]).card.open = true;
  if (one && cards.has(Number(one[1]))) { const c = cards.get(Number(one[1])).card; c.open = true; c.scrollIntoView({ block: 'start' }); }
}
function clearPick() {
  Object.assign(pick, { q: '', group: '', start: '' });
  el('q').value = ''; el('group').value = '';
  layout();
}

el('total').textContent = `${SOLVES.length} kinds of case`;
el('checked').textContent = SOLVE_CHECKED;
for (const [code, name] of Object.entries(SOLVE_START)) el('starts').append(node('button', { class: 'chip', type: 'button', 'data-start': code, 'aria-pressed': 'false', text: name, onclick: () => { pick.start = pick.start === code ? '' : code; layout(); } }));
el('methodBody').append(node('ol', { class: 'steps-list' }, SOLVE_METHOD.map(m => node('li', {}, node('b', { text: `${m[0]}. ` }), m[1]))),
  ...SOLVE_FACTS.map(f => node('p', { class: 'note' }, node('b', { text: `${f[0]}. ` }), f[1], ' ', node('a', { href: f[3], target: '_blank', rel: 'noopener noreferrer', text: f[2] }))));
el('limitsBody').append(node('div', { class: 'dues' }, Object.keys(SOLVE_REPORT).map(reportRow)));
el('q').addEventListener('input', e => { pick.q = e.target.value; layout(); });
el('group').addEventListener('change', e => { pick.group = e.target.value; layout(); });
el('reset').addEventListener('click', clearPick);
el('fClear').addEventListener('click', () => { history.replaceState(null, '', location.pathname); show(); });
el('form').addEventListener('submit', e => e.preventDefault());
addEventListener('hashchange', show);
show();
