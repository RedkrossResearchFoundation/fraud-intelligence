// The board: details as shapes, what connects them as lines. Every AI employee and every attached tool is one step on a detail.
// Text from a case or a tool is set as text only. Nothing here asks an outside service by itself: the desk does, with rights, limits and a log.
import { $, h, clear, put, stamp, call, get, post, lines, many, when, save, top, may, link, spell } from './kit.js';

const NS = 'http://www.w3.org/2000/svg';
const s = (tag, props, ...kids) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(props || {})) if (v !== null && v !== undefined && v !== false) el.setAttribute(k, v);
  el.append(...kids.filter(Boolean));
  return el;
};
const FAMILY = { net: ['domain', 'url', 'ip', 'asn', 'onion'], money: ['upi', 'account', 'ifsc', 'utr', 'crypto', 'txid'], contact: ['phone', 'email', 'handle'], file: ['hash', 'package', 'repo', 'cve'], office: ['gstin', 'cin', 'org'], word: ['malware', 'report', 'alias', 'note'] };
const FAMILY_NAME = { net: 'Sites and addresses', money: 'Money', contact: 'Phone, mail, handle', file: 'Files and software', office: 'Companies and registers', word: 'Names and notes' };
const GLYPH = { phone: 'tel', upi: 'UPI', account: 'a/c', ifsc: 'IFSC', utr: 'UTR', email: 'mail', url: 'link', domain: 'site', ip: 'IP', hash: 'file', crypto: 'coin', txid: 'tx', handle: 'user', cve: 'CVE', asn: 'AS', gstin: 'GST', cin: 'CIN', package: 'app', repo: 'repo', onion: 'tor', org: 'org', malware: 'mal', report: 'rep', alias: 'name', note: 'note' };
const family = kind => Object.keys(FAMILY).find(f => FAMILY[f].includes(kind)) || 'word';
const SHAPE = {
  net: () => s('circle', { r: 17 }), money: () => s('rect', { x: -16, y: -16, width: 32, height: 32, rx: 5 }), contact: () => s('polygon', { points: '0,-21 21,0 0,21 -21,0' }),
  file: () => s('polygon', { points: '19,0 9.5,16.5 -9.5,16.5 -19,0 -9.5,-16.5 9.5,-16.5' }), office: () => s('rect', { x: -22, y: -13, width: 44, height: 26, rx: 13 }), word: () => s('polygon', { points: '-20,-13 12,-13 20,-5 20,13 -20,13' }),
};
const LEVEL = ['Something found', 'Needs attention', 'Important'];
const MOST = 600, K = 120, FAR = (3.4 * K) ** 2;

let state = null, board = fresh(), sel = new Set(), view = { x: 0, y: 0, k: 1 }, lay = 'spread', undo = [], way = new Set(), wayEdges = new Set(), stopped = false, running = false, dirty = false, adviseTimer = 0, sideTurn = 0;
const ways = new Map(), els = new Map();
let kname = {}, askable = new Set(), personal = new Set();

function fresh() { return { id: 0, name: '', nodes: [], edges: [], log: [] }; }
const byId = id => board.nodes.find(n => n.id === id);
const shown = () => board.nodes.filter(n => !n.hide);
const say = t => { $('say').textContent = t; };
const guard = fn => async (...a) => { try { return await fn(...a); } catch (e) { say(e.message); } };
const short = (t, n = 24) => { t = String(t); return t.length <= n ? t : `${t.slice(0, n - 10)}…${t.slice(-8)}`; };
const level = n => n.facts.length ? Math.max(...n.facts.map(f => f.level || 0)) : -1;
const degree = id => board.edges.filter(e => e.from === id || e.to === id).length;
const note = what => { board.log.push({ at: stamp(), who: state.me.name, what }); };
const lean = () => ({ nodes: board.nodes.map(({ busy, ...n }) => n), edges: board.edges });

function snapshot() { undo.push(JSON.stringify(lean())); if (undo.length > 20) undo.shift(); $('undo').disabled = false; }
function tidy(n) { return { id: n.id || `${n.kind}:${n.value}`, kind: n.kind, value: String(n.value), label: String(n.label || n.value), x: Number.isFinite(n.x) ? n.x : null, y: Number.isFinite(n.y) ? n.y : null, pin: !!n.pin, own: !!n.own, hide: !!n.hide, flag: n.flag || '', note: n.note || '', props: n.props || {}, facts: Array.isArray(n.facts) ? n.facts : [], ran: Array.isArray(n.ran) ? n.ran : [], last: Array.isArray(n.last) ? n.last : [], refs: Array.isArray(n.refs) ? n.refs : [] }; }
function load(b, id = 0) {
  const nodes = (b.nodes || []).filter(n => n && n.kind && n.value !== undefined).map(tidy), ids = new Set(nodes.map(n => n.id));
  board = { id, name: b.name || '', nodes, edges: (b.edges || []).filter(e => ids.has(e.from) && ids.has(e.to)).map(e => ({ from: e.from, to: e.to, how: e.how || 'stands beside', by: e.by || '', at: e.at || '', state: e.state || 'candidate', seen: e.seen || String(e.by || '').split(', ').filter(Boolean) })), log: b.log || [] };
  sel = new Set(); undo = []; way = new Set(); wayEdges = new Set(); $('undo').disabled = true; $('name').value = board.name; $('drop').hidden = !board.id || !may(state, 'delete');
  arrange(nodes.some(n => n.x === null) ? lay : null); fit(); changed(false);
}

// ---- Putting things on the board ----
function place(kind, value, near) {
  const id = `${kind}:${value}`;
  if (byId(id)) return null;
  if (board.nodes.length >= MOST) { say(`The board holds ${MOST} details at most. Hide or delete some, or start a new board.`); return null; }
  const a = board.nodes.length * 2.4, r = near ? 90 + 14 * (degree(near.id) % 6) : 60 + 26 * Math.sqrt(board.nodes.length);
  const n = tidy({ kind, value, x: (near?.x ?? 0) + r * Math.cos(a), y: (near?.y ?? 0) + r * Math.sin(a) });
  board.nodes.push(n);
  return n;
}
function connect(from, to, how, by, at) {
  const e = board.edges.find(x => x.from === from && x.to === to || x.from === to && x.to === from && x.how === how);
  if (!e) { board.edges.push({ from, to, how: how || 'leads to', by, at: at || '', state: 'candidate', seen: [by] }); return; }
  if (!e.seen.includes(by)) { e.seen.push(by); e.by = e.seen.join(', '); if (e.seen.length > 1 && e.state === 'candidate') e.state = 'supported'; }
}
function merge(node, m) {
  const name = m.name || m.id;
  const took = Number.isFinite(m.ms) ? ` It took ${spell(m.ms)}.` : '';
  if (!m.ok) { node.last = [{ id: m.id, name, text: `${m.error || 'It did not answer.'}${took}`, why: m.why || '' }, ...node.last.filter(x => x.id !== m.id)].slice(0, 6); note(`${name} on ${node.label}: ${m.error}`); return []; }
  if (!node.ran.includes(m.id)) node.ran.push(m.id);
  let found = 0;
  for (const f of m.facts || []) if (f.text && !node.facts.some(x => x.text === f.text)) { node.facts.push({ text: f.text, level: f.level || 0, type: f.type || 'claim', grade: f.grade || 'possible', by: f.by || name, at: m.at }); found++; }
  Object.assign(node.props, m.props || {});
  for (const l of m.links || []) if (Array.isArray(l) && link(l[1]) && !node.refs.some(r => r[1] === l[1]) && node.refs.length < 10) node.refs.push([String(l[0] || l[1]), l[1]]);
  const made = [];
  for (const x of m.nodes || []) {
    const id = `${x.kind}:${x.value}`;
    if (id === node.id || !kname[x.kind]) continue;
    if (!byId(id)) { if (!place(x.kind, x.value, node)) continue; made.push(id); }
    connect(node.id, id, x.how, name, m.at);
  }
  const text = found || made.length ? `${many(found, 'new finding')}, ${many(made.length, 'new detail')}.` : m.status === 'clear' || !(m.facts || []).length ? 'Nothing new.' : 'Nothing new. It said what the board already holds.';
  node.last = [{ id: m.id, name, text: `${text}${took}`, why: '' }, ...node.last.filter(x => x.id !== m.id)].slice(0, 6);
  note(`${name} on ${node.label}: ${text}${took}`);
  return made;
}
async function waysFor(kind, again = false) {
  if (!askable.has(kind)) return [];
  if (again || !ways.has(kind)) ways.set(kind, (await get(`/api/ways?kind=${encodeURIComponent(kind)}`)).ways);
  return ways.get(kind);
}
async function runWays(node, ids, { sure = false, quiet = false } = {}) {
  if (!ids.length) return [];
  if (!quiet) snapshot();
  node.busy = true; mark();
  const made = [], began = performance.now();
  if (!quiet) say(`Running ${many(ids.length, 'step')} on ${short(node.label, 40)}.`);
  try { await lines('/api/transform', { kind: node.kind, value: node.value, run: ids, live: $('live').checked, own: node.own, sure }, m => { if (m.type === 'result') made.push(...merge(node, m)); }); } finally { node.busy = false; }
  if (!quiet) { if (made.length) { settle(); inView(); } changed(); say(`${many(ids.length, 'step')} on ${short(node.label, 40)} done in ${spell(performance.now() - began)}.`); }
  return made;
}
async function runMachine() {
  const m = state.machines.find(x => x.id === $('machine').value), starts = sel.size ? [...sel] : shown().filter(n => !n.own).map(n => n.id);
  if (!m || !starts.length) { say('Put a detail on the board first.'); return; }
  snapshot(); stopped = false; running = true; $('stop').hidden = false; $('runmachine').disabled = true;
  const queue = starts.map(id => [id, 0]), done = new Set();
  let steps = 0, found = 0;
  const began = performance.now(), each = [];
  try {
    while (queue.length && !stopped && steps < m.most) {
      const [id, depth] = queue.shift(), n = byId(id);
      if (done.has(id) || !n || n.own || !askable.has(n.kind)) continue;
      done.add(id);
      const ws = await waysFor(n.kind), ok = w => w && w.ready && w.allowed !== false && !w.own_only;
      let ids = m.run ? (m.run[n.kind] || []).filter(x => ok(ws.find(w => w.id === x))) : ws.filter(w => ok(w) && (w.type === 'code' || w.type === 'tool' && (m.which === 'all' || w.free))).map(w => w.id);
      if (personal.has(n.kind) && depth > 0) ids = ids.filter(x => ws.find(w => w.id === x).type !== 'tool');      // such a detail goes out only when a person started from it
      ids = ids.filter(x => !n.ran.includes(x));
      if (!ids.length) continue;
      steps++;
      const mid = each.length ? each.slice().sort((a, b) => a - b)[Math.floor(each.length / 2)] : 0, open = Math.min(m.most - steps + 1, queue.length + 1);
      $('machinesay').textContent = `Detail ${steps} of at most ${m.most}: ${short(n.label, 40)}. ${spell(performance.now() - began)} so far${mid ? `, about ${spell(mid * open, true)} for the ${many(open, 'detail')} that wait now` : ''}.`;
      const t1 = performance.now(), made = await runWays(n, ids, { quiet: true }); each.push(performance.now() - t1);
      found += made.length; settle(); draw();
      if (depth < m.depth) for (const f of made) queue.push([f, depth + 1]);
    }
  } finally { running = false; $('stop').hidden = true; $('runmachine').disabled = false; }
  $('machinesay').textContent = `${many(steps, 'detail')} followed, ${many(found, 'new detail')} found in ${spell(performance.now() - began)}.${stopped ? ' You stopped it.' : steps >= m.most ? ` It stops after ${m.most} details. Start it again to go on.` : queue.length ? '' : ' No open trace is left for this run.'}`;
  note(`${m.name}: ${many(steps, 'detail')} followed, ${many(found, 'new detail')} found in ${spell(performance.now() - began)}.`);
  fit(); changed();
}

// ---- Where things stand ----
function seed() { let i = 0; for (const n of shown()) { if (n.x === null || n.y === null) { const a = i * 2.4, r = 40 + 30 * Math.sqrt(i); n.x = r * Math.cos(a); n.y = r * Math.sin(a); } i++; } }
function settle(rounds) {
  seed();
  const ns = shown(), idx = new Map(ns.map((n, i) => [n.id, i])), es = board.edges.filter(e => idx.has(e.from) && idx.has(e.to)), N = ns.length;
  if (N < 2) return;
  rounds = rounds || (N > 300 ? 80 : N > 120 ? 160 : 260);
  const deg = new Int32Array(N); for (const e of es) { deg[idx.get(e.from)]++; deg[idx.get(e.to)]++; }
  for (let it = 0; it < rounds; it++) {
    const dx = new Float64Array(N), dy = new Float64Array(N), heat = 46 * (1 - it / rounds) + 1;
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
      let x = ns[i].x - ns[j].x, y = ns[i].y - ns[j].y;
      if (!x && !y) { x = (i - j) * .01; y = .01; }
      const d2 = x * x + y * y; if (d2 > FAR) continue;
      const f = K * K / d2;
      dx[i] += x * f; dy[i] += y * f; dx[j] -= x * f; dy[j] -= y * f;
    }
    for (const e of es) { const a = idx.get(e.from), b = idx.get(e.to), x = ns[a].x - ns[b].x, y = ns[a].y - ns[b].y, d = Math.hypot(x, y) || 1, f = d / K / Math.sqrt(Math.max(1, Math.min(deg[a], deg[b]))); dx[a] -= x * f; dy[a] -= y * f; dx[b] += x * f; dy[b] += y * f; }
    for (let i = 0; i < N; i++) {
      if (ns[i].pin) continue;
      dx[i] -= ns[i].x * .05; dy[i] -= ns[i].y * .05;
      const d = Math.hypot(dx[i], dy[i]) || 1, step = Math.min(d, heat);
      ns[i].x += dx[i] / d * step; ns[i].y += dy[i] / d * step;
    }
  }
}
function arrange(how) {
  if (!how) { seed(); return; }
  const ns = shown().sort((a, b) => family(a.kind).localeCompare(family(b.kind)) || a.kind.localeCompare(b.kind) || degree(b.id) - degree(a.id));
  if (how === 'circle') { const r = Math.max(150, ns.length * 15); ns.forEach((n, i) => { n.x = r * Math.cos(i / ns.length * 2 * Math.PI - Math.PI / 2); n.y = r * Math.sin(i / ns.length * 2 * Math.PI - Math.PI / 2); n.pin = false; }); }
  else if (how === 'kind') { const cols = Object.keys(FAMILY).filter(f => ns.some(n => family(n.kind) === f)); cols.forEach((f, c) => ns.filter(n => family(n.kind) === f).forEach((n, r) => { n.x = c * 230; n.y = r * 74; n.pin = false; })); }
  else { for (const n of ns) n.pin = false; settle(); }
}
function fit() {
  const ns = shown(), box = $('canvas').getBoundingClientRect();
  if (!ns.length || !box.width) { view = { x: box.width / 2, y: box.height / 2, k: 1 }; return apply(); }
  const x0 = Math.min(...ns.map(n => n.x)) - 90, x1 = Math.max(...ns.map(n => n.x)) + 90, y0 = Math.min(...ns.map(n => n.y)) - 40, y1 = Math.max(...ns.map(n => n.y)) + 60;
  const k = Math.max(.15, Math.min(box.width / (x1 - x0), box.height / (y1 - y0), 1.4));
  view = { k, x: box.width / 2 - (x0 + x1) / 2 * k, y: box.height / 2 - (y0 + y1) / 2 * k };
  apply();
}
function zoom(by, cx, cy) {
  const box = $('canvas').getBoundingClientRect(), x = cx ?? box.width / 2, y = cy ?? box.height / 2, k = Math.max(.15, Math.min(3, view.k * by));
  view = { k, x: x - (x - view.x) * k / view.k, y: y - (y - view.y) * k / view.k };
  apply();
}
const apply = () => { $('world').setAttribute('transform', `translate(${view.x.toFixed(1)} ${view.y.toFixed(1)}) scale(${view.k.toFixed(3)})`); $('svg').classList.toggle('far', view.k < .6); };
// After a step, new shapes may lie outside the frame. Then the whole board is shown again.
function inView() { const box = $('canvas').getBoundingClientRect(); if (shown().some(n => { const x = n.x * view.k + view.x, y = n.y * view.k + view.y; return x < 20 || y < 20 || x > box.width - 20 || y > box.height - 30; })) fit(); }

// ---- Drawing ----
function end(a, b, gap) { const x = b.x - a.x, y = b.y - a.y, d = Math.hypot(x, y) || 1; return [b.x - x / d * gap, b.y - y / d * gap]; }
function draw() {
  const q = $('find').value.trim().toLowerCase(), names = $('names').checked, vis = new Set(shown().map(n => n.id));
  els.clear();
  clear($('edges')).append(...board.edges.map((e, i) => {
    if (!vis.has(e.from) || !vis.has(e.to)) return null;
    const a = byId(e.from), b = byId(e.to), [x2, y2] = end(a, b, 26), touch = sel.has(e.from) || sel.has(e.to);
    const g = s('g', { class: `e ${e.state === 'candidate' ? 'once' : 'more'}${touch ? ' touch' : ''}${wayEdges.has(i) ? ' way' : ''}` }, s('line', { x1: a.x, y1: a.y, x2, y2, 'marker-end': 'url(#arrow)' }));
    if (names || touch || wayEdges.has(i)) { const t = s('text', { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - 5, 'text-anchor': 'middle' }); t.textContent = short(e.how, 30); g.append(t); }
    els.set(`e${i}`, g);
    return g;
  }).filter(Boolean));
  clear($('nodes')).append(...shown().map(n => {
    const lv = level(n), miss = q && !`${n.label} ${n.kind} ${kname[n.kind]} ${n.note}`.toLowerCase().includes(q);
    const g = s('g', { class: `n lv${lv}${n.own ? ' own' : ''}${sel.has(n.id) ? ' sel' : ''}${n.flag ? ` ${n.flag}` : ''}${miss ? ' dim' : ''}${way.has(n.id) ? ' way' : ''}${n.busy ? ' busy' : ''}`, transform: `translate(${n.x.toFixed(1)} ${n.y.toFixed(1)})`, tabindex: 0, role: 'button', 'data-id': n.id,
      'aria-label': `${kname[n.kind]} ${n.label}. ${n.facts.length ? `${many(n.facts.length, 'finding')}, ${LEVEL[Math.max(lv, 0)].toLowerCase()}` : 'Nothing found yet'}. ${many(degree(n.id), 'connection')}.${n.own ? ' Marked as yours.' : ''}${n.flag ? ` Marked as ${n.flag}.` : ''}`, 'aria-pressed': String(sel.has(n.id)) });
    const glyph = s('text', { class: 'gl', y: 4, 'text-anchor': 'middle' }), label = s('text', { class: 'lb', y: 36, 'text-anchor': 'middle' }), ring = SHAPE[family(n.kind)]();
    ring.setAttribute('class', 'ring'); ring.setAttribute('transform', 'scale(1.32)');
    glyph.textContent = GLYPH[n.kind] || n.kind.slice(0, 4); label.textContent = short(n.label);
    g.append(s('circle', { class: 'hit', r: 25 }), ring, SHAPE[family(n.kind)](), glyph, label);
    if (n.flag === 'suspect') { const f = s('text', { class: 'flag', x: 17, y: -13 }); f.textContent = '!'; g.append(s('circle', { class: 'flagdot', cx: 19, cy: -17, r: 8 }), f); }
    if (n.flag === 'cleared') g.append(s('line', { class: 'strike', x1: -22, y1: 22, x2: 22, y2: -22 }));
    const t = s('title'); t.textContent = `${kname[n.kind]}: ${n.label}`; g.append(t);
    els.set(n.id, g);
    return g;
  }));
  $('empty').hidden = board.nodes.length > 0;
  apply();
}
function mark() { for (const n of board.nodes) els.get(n.id)?.classList.toggle('busy', !!n.busy); }
function move(n) {
  els.get(n.id)?.setAttribute('transform', `translate(${n.x.toFixed(1)} ${n.y.toFixed(1)})`);
  board.edges.forEach((e, i) => {
    if (e.from !== n.id && e.to !== n.id) return;
    const g = els.get(`e${i}`), a = byId(e.from), b = byId(e.to); if (!g) return;
    const [x2, y2] = end(a, b, 26), l = g.firstChild, t = g.querySelector('text');
    l.setAttribute('x1', a.x); l.setAttribute('y1', a.y); l.setAttribute('x2', x2); l.setAttribute('y2', y2);
    if (t) { t.setAttribute('x', (a.x + b.x) / 2); t.setAttribute('y', (a.y + b.y) / 2 - 5); }
  });
}
function changed(touched = true) {
  if (touched) dirty = true;
  draw(); side(); table(); log();
  $('showhidden').hidden = !board.nodes.some(n => n.hide); $('showhidden').textContent = `Show the ${many(board.nodes.filter(n => n.hide).length, 'hidden detail')} again`;
  clearTimeout(adviseTimer); adviseTimer = setTimeout(guard(advise), 500);
}
function choose(ids, add = false, jump = false) {
  if (!add) sel = new Set();
  for (const id of ids) if (add && sel.has(id) && ids.length === 1) sel.delete(id); else sel.add(id);
  way = new Set(); wayEdges = new Set();
  draw(); side();
  if (jump && sel.size === 1 && matchMedia('(max-width:1100px)').matches) $('side').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });      // on a narrow screen the panel stands below the board
}

// ---- The panel of the chosen detail ----
function wayRow(node, w) {
  const done = node.ran.includes(w.id);
  if (w.type === 'tool' && !w.ready) return h('li', {}, h('span', { class: 'grow' }, h('b', {}, w.name), h('small', {}, w.about)), h('a', { class: 'btn small line', href: `/tools#t-${w.id}` }, 'Attach'));
  const off = w.allowed === false;
  return h('li', {}, h('span', { class: 'grow' }, h('b', {}, w.name), h('small', {}, off ? w.why : `${w.about}${w.type === 'tool' && w.left !== undefined ? ` ${many(w.left, 'question')} left today.` : ''}${w.live && !$('live').checked ? ' Says more with public sources switched on.' : ''}`)),
    h('button', { class: `btn small${done ? ' line' : ''}`, type: 'button', disabled: off || !may(state, 'work'), onclick: guard(() => runWays(node, [w.id])) }, done ? 'Again' : 'Run'));
}
async function side() {
  const box = $('side'), turn = ++sideTurn, ids = [...sel].filter(byId);
  if (!ids.length) { put(box, h('h2', {}, 'No detail chosen'), h('p', { class: 'hint' }, 'Click a shape to see what is known about it and what can be done with it. Hold Shift to choose several. Drag a shape to move it, drag the background to move the board, hold Ctrl and scroll to zoom.')); return; }
  if (ids.length > 1) {
    const ns = ids.map(byId);
    put(box, h('h2', {}, `${many(ns.length, 'detail')} chosen`), h('ul', { class: 'plain' }, ns.slice(0, 12).map(n => h('li', {}, `${kname[n.kind]}: ${short(n.label, 40)}`))),
      h('div', { class: 'row' },
        ns.length === 2 && h('button', { class: 'btn small primary', type: 'button', onclick: () => path(ids[0], ids[1]) }, 'Show the way between them'),
        h('button', { class: 'btn small', type: 'button', onclick: () => { snapshot(); for (const n of ns) n.hide = true; sel = new Set(); changed(); } }, 'Hide'),
        h('button', { class: 'btn small danger', type: 'button', disabled: !may(state, 'work'), onclick: () => remove(ids) }, 'Take off the board')),
      h('p', { class: 'hint', id: 'waysay' }), h('p', { class: 'hint' }, 'A run that follows traces by itself starts from the chosen details.'));
    return;
  }
  const n = byId(ids[0]), lv = level(n), near = board.edges.filter(e => e.from === n.id || e.to === n.id);
  const flag = (id, text, about) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(id === 'own' ? n.own : n.flag === id), title: about, onclick: () => { snapshot(); if (id === 'own') n.own = !n.own; else n.flag = n.flag === id ? '' : id; changed(); } }, text);
  const text = h('textarea', { rows: 2, 'aria-label': 'Your note on this detail', placeholder: 'Your note', onchange: ev => { n.note = ev.target.value.slice(0, 2000); dirty = true; table(); } }); text.value = n.note;
  const steps = h('div', { class: 'dolist' }, askable.has(n.kind) ? h('p', { class: 'hint' }, 'Looking up what can be done.') : h('p', { class: 'hint' }, 'Nothing can be asked about this kind of detail. It holds what a tool or a person said.'));
  put(box, 
    h('button', { class: 'linky back', type: 'button', onclick: () => $('canvas').scrollIntoView({ block: 'center' }) }, 'Back to the board'),
    h('p', { class: 'kindline' }, kname[n.kind], lv >= 0 && h('span', { class: `badge l${lv}` }, LEVEL[lv])),
    h('h2', { class: 'value' }, n.label),
    h('div', { class: 'row' }, h('button', { class: 'btn small line', type: 'button', onclick: guard(async () => { await navigator.clipboard.writeText(n.value); say('Copied.'); }) }, 'Copy'), flag('suspect', 'Suspect', 'Mark it as a detail of the other side'), flag('cleared', 'Cleared', 'Mark it as checked and harmless'), flag('own', 'Mine', 'Yours or the victim\'s. It is never sent out without a second yes')),
    Object.keys(n.props).length > 0 && h('dl', { class: 'props' }, Object.entries(n.props).slice(0, 14).map(([k, v]) => [h('dt', {}, k), h('dd', {}, String(v))])),
    n.last.length > 0 && h('ul', { class: 'last', 'aria-label': 'Last steps' }, n.last.map(x => h('li', { class: x.why ? 'no' : '' }, h('b', {}, `${x.name}: `), x.text, x.why === 'own' && h('button', { class: 'btn small danger', type: 'button', onclick: guard(() => runWays(n, [x.id], { sure: true })) }, `Send it to ${x.name} anyway`), x.why === 'key' && h('a', { href: `/tools#t-${x.id}` }, ' Check the key')))),
    h('h3', {}, n.facts.length ? `${many(n.facts.length, 'finding')}` : 'No findings yet'),
    n.facts.length > 0 && h('ul', { class: 'facts' }, [...n.facts].sort((a, b) => (b.level || 0) - (a.level || 0)).slice(0, 40).map(f => h('li', { class: `l${f.level || 0}` }, h('span', {}, f.text), h('small', {}, `${f.type}, ${f.grade}${f.by ? `, by ${f.by}` : ''}${f.at ? `, ${when(f.at)}` : ''}`)))),
    n.refs.length > 0 && h('p', { class: 'small' }, 'To open yourself: ', n.refs.map((r, i) => [i ? ', ' : '', h('a', { href: link(r[1]), target: '_blank', rel: 'noopener noreferrer' }, short(r[0], 40))])),
    text,
    h('h3', {}, 'What can be done'), steps,
    h('h3', {}, near.length ? many(near.length, 'connection') : 'No connections yet'),
    near.length > 0 && h('ul', { class: 'near' }, near.slice(0, 60).map(e => { const o = byId(e.from === n.id ? e.to : e.from); return h('li', {}, h('button', { class: 'linky', type: 'button', onclick: () => { o.hide = false; choose([o.id]); } }, `${e.from === n.id ? e.how : `(${e.how})`} ${short(o.label, 34)}`), h('small', {}, `${e.by || 'unknown'}${e.state === 'candidate' ? ', seen once' : `, ${e.state}`}`)); })),
    h('div', { class: 'row' }, near.length > 0 && h('button', { class: 'btn small line', type: 'button', onclick: () => choose([n.id, ...near.map(e => e.from === n.id ? e.to : e.from)]) }, 'Choose what it touches'),
      h('button', { class: 'btn small line', type: 'button', onclick: () => { snapshot(); n.hide = true; sel = new Set(); changed(); } }, 'Hide'),
      h('button', { class: 'btn small danger', type: 'button', disabled: !may(state, 'work'), onclick: () => remove([n.id]) }, 'Take off the board')));
  if (!askable.has(n.kind)) return;
  let ws; try { ws = await waysFor(n.kind, true); } catch (e) { clear(steps).append(h('p', { class: 'hint' }, e.message)); return; }
  if (turn !== sideTurn) return;
  const g = { code: ws.filter(w => w.type === 'code'), staff: ws.filter(w => w.type === 'employee'), free: ws.filter(w => w.type === 'tool' && w.ready && w.free), mine: ws.filter(w => w.type === 'tool' && w.ready && !w.free), off: ws.filter(w => w.type === 'tool' && !w.ready) };
  const ok = w => w.allowed !== false && !w.own_only, can = may(state, 'work');
  const block = (title, list, open) => list.length > 0 && h('details', { class: 'waygroup', open }, h('summary', {}, `${title} (${list.length})`), h('ul', { class: 'ways' }, list.map(w => wayRow(n, w))));
  put(steps,
    h('div', { class: 'row' },
      h('button', { class: 'btn small primary', type: 'button', disabled: !can, onclick: guard(() => runWays(n, ['PARTS', 'TEAM', ...g.free.filter(ok).map(w => w.id)])) }, 'Run every free step'),
      g.mine.filter(ok).length > 0 && h('button', { class: 'btn small', type: 'button', disabled: !can, onclick: guard(() => runWays(n, g.mine.filter(ok).map(w => w.id))) }, `Ask the ${many(g.mine.filter(ok).length, 'attached tool')}`)),
    n.own && h('p', { class: 'note warn' }, 'This detail is marked as yours. A tool outside this computer is asked about it only after a second yes.'),
    block('By code and by the whole team', g.code, true), block('One employee', g.staff, false), block('Free tools', g.free, true), block('Attached tools', g.mine, true), block('Tools that are not attached', g.off, false));
}
function remove(ids) { snapshot(); const gone = new Set(ids); board.nodes = board.nodes.filter(n => !gone.has(n.id)); board.edges = board.edges.filter(e => !gone.has(e.from) && !gone.has(e.to)); note(`${many(ids.length, 'detail')} taken off the board.`); sel = new Set(); changed(); }
function path(a, b) {
  const prev = new Map([[a, null]]), todo = [a], vis = new Set(shown().map(n => n.id));
  while (todo.length && !prev.has(b)) { const x = todo.shift(); board.edges.forEach((e, i) => { if (!vis.has(e.from) || !vis.has(e.to)) return; const o = e.from === x ? e.to : e.to === x ? e.from : null; if (o && !prev.has(o)) { prev.set(o, [x, i]); todo.push(o); } }); }
  way = new Set(); wayEdges = new Set();
  if (!prev.has(b)) { draw(); const t = $('waysay'); if (t) t.textContent = 'Nothing on the board connects these two yet.'; return; }
  const names = [];
  for (let x = b; x; x = prev.get(x)?.[0]) { way.add(x); names.unshift(short(byId(x).label, 28)); if (prev.get(x)) wayEdges.add(prev.get(x)[1]); }
  draw(); const t = $('waysay'); if (t) t.textContent = `${many(names.length - 1, 'step')}: ${names.join(' to ')}.`;
}

// ---- Under the board ----
async function advise() {
  const r = await post('/api/board/advise', { board: lean() }), box = clear($('notes'));
  box.append(h('ul', { class: 'says' }, r.says.map(x => h('li', { class: `l${x.level}` }, h('span', { class: 'grow' }, x.text), x.nodes.length > 0 && h('button', { class: 'btn small line', type: 'button', onclick: () => { choose(x.nodes.filter(byId)); $('canvas').scrollIntoView({ block: 'nearest' }); } }, 'Show')))));
  if (r.next.length) box.append(h('h3', {}, 'What to try next'), h('ul', { class: 'says' }, r.next.map(x => h('li', {}, h('span', { class: 'grow' }, x.text), h('button', { class: 'btn small', type: 'button', disabled: !may(state, 'work'), onclick: guard(async () => { const n = byId(x.node); if (n) { choose([n.id]); await runWays(n, x.run); } }) }, 'Do it')))));
}
function table() {
  const q = $('find').value.trim().toLowerCase(), rows = board.nodes.filter(n => !q || `${n.label} ${kname[n.kind]} ${n.note}`.toLowerCase().includes(q)).sort((a, b) => level(b) - level(a) || degree(b.id) - degree(a.id));
  clear($('table')).append(h('thead', {}, h('tr', {}, ['Kind', 'Detail', 'Findings', 'Rating', 'Connections', 'Marks', ''].map(t => h('th', { scope: 'col' }, t)))),
    h('tbody', {}, rows.length ? rows.map(n => h('tr', { class: n.hide ? 'off' : '' }, h('td', {}, kname[n.kind]), h('td', { class: 'val' }, n.label), h('td', {}, String(n.facts.length)), h('td', {}, level(n) >= 0 ? LEVEL[level(n)] : 'Nothing yet'), h('td', {}, String(degree(n.id))), h('td', {}, [n.own && 'mine', n.flag, n.hide && 'hidden', n.note && 'note'].filter(Boolean).join(', ')),
      h('td', {}, h('button', { class: 'btn small line', type: 'button', onclick: () => { n.hide = false; choose([n.id]); draw(); $('canvas').scrollIntoView({ block: 'nearest' }); } }, 'Show')))) : h('tr', {}, h('td', { colspan: '7' }, board.nodes.length ? 'No detail fits.' : 'The board is empty.'))));
}
function log() { clear($('log')).append(...(board.log.length ? [...board.log].reverse().slice(0, 300).map(x => h('li', {}, h('b', {}, `${when(x.at)}, ${x.who}: `), x.what)) : [h('li', {}, 'Nothing was done on this board yet.')])); }

// ---- Keeping, opening, bringing in, taking out ----
async function lists(pick = '') {
  const [b, r] = await Promise.all([get('/api/boards'), get('/api/runs')]);
  put($('open'), h('option', { value: '' }, 'A saved board or a case'),
    b.boards.length > 0 && h('optgroup', { label: 'Saved boards' }, b.boards.map(x => h('option', { value: `b${x.id}`, selected: pick === `b${x.id}` }, `${x.name} (${when(x.changed)}, ${x.by})`))),
    r.runs.length > 0 && h('optgroup', { label: 'Cases' }, r.runs.map(x => h('option', { value: `r${x.id}` }, `${x.title || x.ref || `Case ${x.id}`} (${when(x.made)})`))));
}
async function open(v) {
  if (!v) return;
  if (v[0] === 'b') { const b = await get(`/api/boards/${v.slice(1)}`); load({ name: b.name, ...b.data }, b.id); say(`Opened "${b.name}".`); }
  else { const b = await get(`/api/boards/from-run/${v.slice(1)}`); load(b); arrange('spread'); fit(); changed(); say('The details of the case stand on the board. Save it to keep your work.'); }
  $('open').value = '';
}
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function picture() {
  const ns = shown(), vis = new Set(ns.map(n => n.id)), x0 = Math.min(...ns.map(n => n.x)) - 110, y0 = Math.min(...ns.map(n => n.y)) - 50, w = Math.max(...ns.map(n => n.x)) + 110 - x0, hh = Math.max(...ns.map(n => n.y)) + 70 - y0;
  const col = { bg: css('--surface'), ink: css('--ink'), text: css('--text'), line: css('--muted'), fill: css('--raise'), lv: [css('--teal'), css('--amber'), css('--red')] };
  const shape = (n, more) => { const f = family(n.kind), a = { net: `<circle r="17" ${more}/>`, money: `<rect x="-16" y="-16" width="32" height="32" rx="5" ${more}/>`, contact: `<polygon points="0,-21 21,0 0,21 -21,0" ${more}/>`, file: `<polygon points="19,0 9.5,16.5 -9.5,16.5 -19,0 -9.5,-16.5 9.5,-16.5" ${more}/>`, office: `<rect x="-22" y="-13" width="44" height="26" rx="13" ${more}/>`, word: `<polygon points="-20,-13 12,-13 20,-5 20,13 -20,13" ${more}/>` }; return a[f]; };
  const out = [`<svg xmlns="${NS}" viewBox="${x0.toFixed(0)} ${y0.toFixed(0)} ${w.toFixed(0)} ${hh.toFixed(0)}" width="${w.toFixed(0)}" height="${hh.toFixed(0)}" font-family="Arial, sans-serif"><rect x="${x0.toFixed(0)}" y="${y0.toFixed(0)}" width="100%" height="100%" fill="${col.bg}"/>`];
  for (const e of board.edges) if (vis.has(e.from) && vis.has(e.to)) { const a = byId(e.from), b = byId(e.to); out.push(`<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="${col.line}" stroke-width="1.5"${e.state === 'candidate' ? ' stroke-dasharray="5 4"' : ''}/><text x="${((a.x + b.x) / 2).toFixed(1)}" y="${((a.y + b.y) / 2 - 5).toFixed(1)}" text-anchor="middle" font-size="10" fill="${col.text}">${esc(short(e.how, 30))}</text>`); }
  for (const n of ns) { const lv = level(n); out.push(`<g transform="translate(${n.x.toFixed(1)} ${n.y.toFixed(1)})">${shape(n, `fill="${col.fill}" stroke="${lv >= 0 ? col.lv[lv] : col.line}" stroke-width="${lv >= 0 ? 3 : 1.5}"${n.own ? ' stroke-dasharray="4 3"' : ''}`)}<text y="4" text-anchor="middle" font-size="10" font-weight="600" fill="${col.ink}">${esc(GLYPH[n.kind] || n.kind.slice(0, 4))}</text><text y="36" text-anchor="middle" font-size="11.5" fill="${col.ink}">${esc(short(n.label))}</text></g>`); }
  return { text: `${out.join('')}</svg>`, w, h: hh };
}
async function takeOut(form) {
  if (!form) return;
  if (!board.nodes.length) { say('The board is empty.'); return; }
  const name = (board.name || 'board').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'board';
  if (form === 'json') save(`${name}.board.json`, JSON.stringify({ made_by: 'RedKross engines board', name: board.name, ...lean(), log: board.log }, null, 1), 'application/json');
  else if (form === 'svg') save(`${name}.svg`, picture().text, 'image/svg+xml');
  else if (form === 'png') {
    const p = picture(), img = new Image(), url = URL.createObjectURL(new Blob([p.text], { type: 'image/svg+xml' })), k = Math.min(2, 8000 / Math.max(p.w, p.h));
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('The picture could not be drawn.')); img.src = url; });
    const c = h('canvas', { width: Math.round(p.w * k), height: Math.round(p.h * k) }); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
    save(`${name}.png`, await new Promise(ok => c.toBlob(ok, 'image/png')), 'image/png');
  } else { const r = await post('/api/board/export', { board: lean(), format: form }); save(r.name.replace(/^board/, name), r.data || r.text, r.type, !!r.data); if (r.say) say(r.say); }
  note(`Taken out as ${form}.`); log();
}
async function bringIn(file) {
  if (!file) return;
  if (file.size > 20 * 1024 * 1024) { say('This file is larger than 20 MB. Cut it down first.'); return; }
  const bytes = new Uint8Array(await file.arrayBuffer()); let bin = '';
  for (let i = 0; i < bytes.length; i += 32768) bin += String.fromCharCode(...bytes.subarray(i, i + 32768));
  const r = await post('/api/board/import', { name: file.name, data: btoa(bin) });
  snapshot(); let made = 0;
  for (const x of r.nodes) { if (byId(x.id)) continue; if (board.nodes.length >= MOST) break; board.nodes.push(tidy(x)); made++; }
  for (const e of r.edges) if (byId(e.from) && byId(e.to)) connect(e.from, e.to, e.how, e.by, e.at);
  note(`Brought in ${file.name}: ${many(made, 'new detail')}.`); say(`Read as ${r.what}. ${many(made, 'new detail')} on the board.${r.nodes.length > made && board.nodes.length >= MOST ? ` The board is full at ${MOST}.` : ''}`);
  arrange('spread'); fit(); changed();
}

// ---- Hands on the board ----
function hands() {
  const svg = $('svg'), down = new Map(); let grab = null, pinch = 0;
  svg.addEventListener('pointerdown', ev => {
    down.set(ev.pointerId, [ev.clientX, ev.clientY]);
    if (down.size === 2) { const [a, b] = [...down.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); grab = null; return; }
    const g = ev.target.closest('.n'), n = g && byId(g.dataset.id);
    grab = { n, x: ev.clientX, y: ev.clientY, moved: false, add: ev.shiftKey || ev.ctrlKey || ev.metaKey };
    svg.setPointerCapture(ev.pointerId);
  });
  svg.addEventListener('pointermove', ev => {
    if (!down.has(ev.pointerId)) return;
    const was = down.get(ev.pointerId); down.set(ev.pointerId, [ev.clientX, ev.clientY]);
    if (down.size === 2 && pinch) { const [a, b] = [...down.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), box = svg.getBoundingClientRect(); zoom(d / pinch, (a[0] + b[0]) / 2 - box.left, (a[1] + b[1]) / 2 - box.top); pinch = d; return; }
    if (!grab) return;
    const dx = ev.clientX - was[0], dy = ev.clientY - was[1];
    if (!grab.moved && Math.hypot(ev.clientX - grab.x, ev.clientY - grab.y) < 5) return;
    if (!grab.moved && grab.n) snapshot();
    grab.moved = true;
    if (grab.n) { grab.n.x += dx / view.k; grab.n.y += dy / view.k; grab.n.pin = true; move(grab.n); dirty = true; } else { view.x += dx; view.y += dy; apply(); }
  });
  const up = ev => {
    down.delete(ev.pointerId); pinch = 0;
    if (!grab || down.size) return;
    if (!grab.moved) { if (grab.n) choose([grab.n.id], grab.add, !grab.add); else if (sel.size) choose([]); }
    grab = null;
  };
  svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
  svg.addEventListener('wheel', ev => { if (!ev.ctrlKey && !ev.metaKey) return; ev.preventDefault(); const box = svg.getBoundingClientRect(); zoom(ev.deltaY < 0 ? 1.15 : 1 / 1.15, ev.clientX - box.left, ev.clientY - box.top); }, { passive: false });
  svg.addEventListener('keydown', ev => {
    const g = ev.target.closest?.('.n'), n = g && byId(g.dataset.id); if (!n) return;
    const step = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] }[ev.key];
    if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); choose([n.id], ev.shiftKey); els.get(n.id)?.focus(); }
    else if (step) { ev.preventDefault(); n.x += step[0]; n.y += step[1]; n.pin = true; move(n); dirty = true; }
  });
}

async function start() {
  try { state = await top('/board'); } catch (e) { say(e.message); return; }
  kname = Object.fromEntries(state.kinds.map(k => [k.kind, k.name])); askable = new Set(state.kinds.filter(k => k.ask).map(k => k.kind)); personal = new Set(state.kinds.filter(k => k.personal).map(k => k.kind));
  $('addkind').append(...state.kinds.map(k => h('option', { value: k.kind }, k.name)));
  $('machine').append(...state.machines.map(m => h('option', { value: m.id }, m.name)));
  const about = () => { $('machinesay').textContent = state.machines.find(m => m.id === $('machine').value)?.about || ''; }; about(); $('machine').addEventListener('change', about);
  $('svg').prepend(s('defs', {}, s('marker', { id: 'arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 9, markerHeight: 9, markerUnits: 'userSpaceOnUse', orient: 'auto-start-reverse' }, s('path', { d: 'M0 0L10 5L0 10z', class: 'arrowhead' }))));
  const fam = f => { const g = s('svg', { viewBox: '-25 -25 50 50', width: 26, height: 26, class: 'n lv-1', 'aria-hidden': 'true' }, SHAPE[f]()); return h('li', {}, g, FAMILY_NAME[f]); };
  clear($('legend')).append(...Object.keys(FAMILY).map(fam), ...LEVEL.map((t, i) => h('li', {}, h('span', { class: `k l${i}` }), t)), h('li', {}, h('span', { class: 'k dash' }), 'Yours'), h('li', {}, h('span', { class: 'k once' }), 'Connection seen once'));
  if (!may(state, 'work')) { for (const i of ['addform', 'save', 'runmachine']) $(i).querySelectorAll?.('button, input').forEach(b => { b.disabled = true; }); $('save').disabled = $('runmachine').disabled = true; say('Your role may look at boards, but not change them.'); }
  if (!may(state, 'lookup')) $('live').disabled = true;
  hands(); load(fresh()); await lists();
  const m = location.hash.match(/^#(run|board)=(\d+)$/); if (m) await guard(open)(`${m[1] === 'run' ? 'r' : 'b'}${m[2]}`);
}

$('addform').addEventListener('submit', guard(async ev => {
  ev.preventDefault();
  const text = $('add').value.trim(); if (!text) return;
  const r = await post('/api/add', { text, kind: $('addkind').value });
  if (!r.nodes.length) { say($('addkind').value ? `This could not be read as ${kname[$('addkind').value]}.` : 'No number, link, address or wallet was found in this text.'); return; }
  snapshot(); const made = r.nodes.map(x => place(x.kind, x.value, null)).filter(Boolean);
  note(`Added ${r.nodes.map(x => x.label).slice(0, 6).join(', ')}.`); $('add').value = ''; say(made.length ? `${many(made.length, 'detail')} put on the board.` : 'These details stand on the board already.');
  settle(60); fit(); changed(); choose(made.length === 1 ? [made[0].id] : r.nodes.map(x => x.id).filter(byId).slice(0, 1));
}));
$('save').addEventListener('click', guard(async () => { board.name = $('name').value.trim(); const r = await post('/api/boards', { id: board.id, name: board.name, data: { ...lean(), log: board.log } }); board.id = r.id; dirty = false; $('drop').hidden = !may(state, 'delete'); await lists(); say('Saved on this computer.'); }));
$('open').addEventListener('change', guard(ev => open(ev.target.value)));
$('filetoggle').addEventListener('click', ev => { const shut = $('filebar').classList.toggle('shut'); ev.currentTarget.setAttribute('aria-expanded', String(!shut)); });
$('new').addEventListener('click', () => { load(fresh()); say('A new, empty board.'); });
$('drop').addEventListener('click', guard(async ev => { const b = ev.currentTarget; if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Really delete?'; return; } b.dataset.sure = ''; b.textContent = 'Delete this board'; await call(`/api/boards/${board.id}`, { method: 'DELETE' }); load(fresh()); await lists(); say('The board was deleted.'); }));
$('file').addEventListener('change', guard(async ev => { await bringIn(ev.target.files[0]); ev.target.value = ''; }));
$('out').addEventListener('change', guard(async ev => { await takeOut(ev.target.value); ev.target.value = ''; }));
for (const b of document.querySelectorAll('[data-lay]')) b.addEventListener('click', () => { lay = b.dataset.lay; for (const x of document.querySelectorAll('[data-lay]')) x.setAttribute('aria-pressed', String(x === b)); snapshot(); arrange(lay); fit(); changed(); });
$('zin').addEventListener('click', () => zoom(1.25)); $('zout').addEventListener('click', () => zoom(.8)); $('fit').addEventListener('click', fit);
$('names').addEventListener('change', draw); $('live').addEventListener('change', side);
$('undo').addEventListener('click', () => { const was = undo.pop(); if (!was) return; const b = JSON.parse(was); board.nodes = b.nodes.map(tidy); board.edges = b.edges; sel = new Set([...sel].filter(byId)); $('undo').disabled = !undo.length; changed(); });
$('runmachine').addEventListener('click', guard(runMachine)); $('stop').addEventListener('click', () => { stopped = true; });
$('find').addEventListener('input', () => { draw(); table(); });
$('showhidden').addEventListener('click', () => { for (const n of board.nodes) n.hide = false; changed(); });
$('askform').addEventListener('submit', guard(async ev => {
  ev.preventDefault();
  const q = $('question').value.trim(); if (!q) return;
  const r = await post('/api/board/ask', { board: lean(), question: q }), box = clear($('answer'));
  const nodesOf = ids => [...new Set(ids.map(i => board.nodes[Number(String(i).match(/^N(\d+)\./)?.[1]) - 1]?.id).filter(Boolean))];
  box.append(r.answer.length ? h('ul', { class: 'says' }, r.answer.map(a => h('li', {}, h('span', { class: 'grow' }, a.text), nodesOf(a.facts).length > 0 && h('button', { class: 'btn small line', type: 'button', onclick: () => choose(nodesOf(a.facts)) }, 'Show')))) : '', h('p', { class: 'hint' }, r.note));
}));
for (const t of document.querySelectorAll('.tabs.under [role=tab]')) t.addEventListener('click', () => { for (const x of document.querySelectorAll('.tabs.under [role=tab]')) { x.setAttribute('aria-selected', String(x === t)); $(x.getAttribute('aria-controls')).hidden = x !== t; } });
window.addEventListener('resize', () => apply());
start();
