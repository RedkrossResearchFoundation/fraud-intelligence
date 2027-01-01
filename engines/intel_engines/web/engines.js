// The engines page. Text from a case is always set as text, never as HTML.
import { $, h, clear, call, many, link, save, top, may, spell, usual, pace } from './kit.js';

let state = null, files = [], running = false, shown = null;
const off = new Set();                                  // fields that are switched off
const squares = new Map();

// ---- The wall ----
function wall() {
  const box = clear($('wall'));
  for (const g of state.groups) {
    box.append(h('div', {}, h('h3', {}, g), h('ol', {}, state.engines.filter(e => e.group === g).map(e => {
      const b = h('button', { type: 'button', class: 'sq', title: `${e.title}: ${e.about}`, 'aria-label': `${e.no}, ${e.title}`, onclick: () => open(e.no) }, String(e.no));
      squares.set(e.no, b);
      return h('li', {}, b);
    }))));
  }
}
const STATUS = { ran: 'found', clear: 'looked, nothing found', no_material: 'nothing to work on', needs_live: 'needs live lookups', needs_library: 'needs a library', refused: 'did not do it', failed: 'stopped with an error' };
function paint(no, status, level = 0) {
  const b = squares.get(no), e = state.engines.find(x => x.no === no);
  if (!b) return;
  b.className = `sq ${status === 'ran' ? `l${level}` : { clear: 'clear', needs_live: 'wait', needs_library: 'wait', failed: 'bad' }[status] || 'none'}`;
  b.setAttribute('aria-label', `${no}, ${e.title}: ${STATUS[status]}`);
}
const reset = () => { for (const [no, b] of squares) b.className = `sq${off.has(state.engines.find(e => e.no === no).group) ? ' off' : ''}`; };

function open(no) {
  const d = document.getElementById(`e${no}`);
  if (d) { d.hidden = false; d.open = true; d.scrollIntoView({ block: 'start', behavior: 'smooth' }); d.querySelector('summary').focus({ preventScroll: true }); return; }
  const e = state.engines.find(x => x.no === no);
  $('say').textContent = `${e.no}. ${e.title}: ${e.about}`;
}

// ---- Files ----
function showFiles() {
  clear($('filelist')).append(...files.map((f, i) => h('li', {}, h('span', {}, `${f.name} (${Math.max(1, Math.round(f.size / 1024)).toLocaleString('en-IN')} KB)`), h('button', { type: 'button', 'aria-label': `Remove ${f.name}`, onclick: () => { files.splice(i, 1); showFiles(); } }, 'Remove'))));
}
const add = list => { files.push(...list); showFiles(); };
const base64 = async f => { const b = new Uint8Array(await f.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); };

// ---- A finding with its proof ----
const TYPE = { fact: 'fact', observation: 'observation', claim: 'what a source claims', inference: 'worked out', hypothesis: 'an explanation to test', choice: 'a choice' };
const VERDICT = { supported: 'The AI agrees', weak: 'The AI finds the proof weak', contradicted: 'The AI disagrees', cannot_tell: 'The AI cannot judge this from words' };
function find(f, r, { code = true, grade = true } = {}) {
  const src = r.sources.find(s => s.id === f.source)?.name;
  return h('li', { class: `find l${f.level}`, id: null },
    h('p', {}, f.text),
    h('div', { class: 'meta' }, grade && h('span', { class: `grade ${f.grade}` }, f.grade), grade && h('span', { class: `kind ${f.type}` }, TYPE[f.type] || f.type), h('span', {}, f.id),
      code && h('a', { class: 'ref', href: `#e${f.no}`, onclick: ev => { ev.preventDefault(); open(f.no); } }, f.engine),
      f.by === 'ai' && h('span', {}, 'found by the AI'), f.dispute && h('span', { class: 'no' }, 'the AI disagrees')),
    h('details', {}, h('summary', {}, 'Proof and checks'), h('div', { class: 'proof' },
      f.quote ? h('p', {}, h('q', {}, f.quote), src ? `, from ${src}` : '') : h('p', {}, src ? `Worked out from ${src}.` : 'Worked out from the whole material.'),
      f.sources.length > 1 && h('p', {}, `Also stands in: ${f.sources.filter(s => s !== f.source).join(', ')}. ${f.witnesses > 1 ? `${many(f.witnesses, 'of them is', 'of them are')} independent of the others.` : 'They are not independent of one another, so they count as one.'}`),
      f.via && h('p', {}, `${f.via} found this detail and handed it to this employee.`),
      f.checks.map(c => h('p', {}, h('span', { class: c.ok ? 'yes' : 'no' }, c.ok ? 'Passed: ' : 'Failed: '), c.what, c.why ? `. ${c.why}` : '', '.')),
      f.ai ? h('p', {}, h('span', { class: f.ai.verdict === 'supported' ? 'yes' : f.ai.verdict === 'contradicted' ? 'no' : null }, VERDICT[f.ai.verdict]), f.ai.why ? `: ${f.ai.why}` : '.', f.ai.settle ? ` What would settle it: ${f.ai.settle}` : '') : h('p', {}, 'No AI has looked at this one.'),
      f.also.length > 0 && h('p', {}, `Other employees on the same detail: ${f.also.join(', ')}.`))));
}


// ---- The team of this case ----
function team(r) {
  const plan = r.plan, n = plan.departments.reduce((a, d) => a + d.teams.reduce((b, t) => b + t.staff.length, 0), 0);
  const dept = d => h('div', { class: 'dept' },
    h('h3', {}, d.name),
    h('p', { class: 'hint' }, `${d.manager}. ${d.mission}`),
    d.teams.map(t => h('div', { class: 'teamrow' },
      h('b', {}, t.lead),
      h('ul', { class: 'plain' }, t.staff.map(x => h('li', {}, h('a', { class: 'ref', href: `#e${x.no}`, onclick: ev => { ev.preventDefault(); open(x.no); } }, x.code), ` ${x.why}`))))));
  const handed = x => `${x.from} found ${x.what} and gave it to ${x.to}. ${x.found.length ? `${many(x.found.length, 'new finding')} came of it.` : 'Nothing new came of it.'}`;
  return h('details', { class: 'org' },
    h('summary', {}, `Who worked on this case: ${plan.chief}, ${many(plan.departments.length, 'department')}, ${many(n, 'employee')}`),
    h('div', { class: 'in' },
      plan.departments.map(dept),
      plan.stayed.length > 0 && h('p', { class: 'hint' }, `${many(plan.stayed.length, 'employee')} had nothing to work on here: ${plan.stayed.slice(0, 12).map(x => x.code).join(', ')}${plan.stayed.length > 12 ? ' and more' : ''}.`),
      r.handovers.length > 0 && h('div', {}, h('h3', {}, 'What was handed over'), h('ul', { class: 'plain' }, r.handovers.map(x => h('li', {}, handed(x)))))));
}

// ---- The graph ----
const KIND = { upi: 'money', account: 'money', ifsc: 'money', utr: 'money', crypto: 'money', payment: 'money', phone: 'person', email: 'person', handle: 'person', domain: 'web', url: 'web', ip: 'web' };
function picture(g) {
  if (!g.nodes.length) return null;
  const W = 1000, H = 540, PX = 120, PY = 54, at = n => [PX + n.x * (W - 2 * PX), PY + n.y * (H - 2 * PY)];
  const pos = new Map(g.nodes.map(n => [n.id, at(n)]));
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [k, v] of Object.entries({ viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'graph', role: 'img', 'aria-label': `A picture of ${many(g.nodes.length, 'detail')} and how they are connected` })) svg.setAttribute(k, v);
  const ns = 'http://www.w3.org/2000/svg';
  const make = (tag, props, text) => { const e = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(props)) e.setAttribute(k, v); if (text !== undefined) e.textContent = text; return e; };
  for (const e of g.edges) {
    const [x1, y1] = pos.get(e.from), [x2, y2] = pos.get(e.to);
    const l = make('line', { x1, y1, x2, y2, class: `edge ${e.state}` });
    l.append(make('title', {}, `${e.relation}${e.first ? `, first on ${e.first.slice(0, 10)}` : ''} (${e.state}, ${e.sources.join(', ')})`));
    svg.append(l);
  }
  for (const n of g.nodes) {
    const [x, y] = pos.get(n.id), gr = make('g', { class: `node k${n.level}${n.own ? ' own' : ''} ${KIND[n.kind] || 'other'}` });
    gr.append(make('circle', { cx: x, cy: y, r: n.own ? 13 : 9 + n.level * 2 }));
    const side = x < W * .18 ? 'start' : x > W * .82 ? 'end' : 'middle';
    const t = make('text', { x: side === 'start' ? x - 12 : side === 'end' ? x + 12 : x, y: y - 16, 'text-anchor': side }, n.label.length > 26 ? `${n.label.slice(0, 24)}…` : n.label);
    gr.append(t, make('title', {}, `${n.what}: ${n.label}${n.own ? ' (yours)' : ''}`));
    svg.append(gr);
  }
  return h('div', {}, h('h2', {}, 'How it hangs together'), h('div', { class: 'graphbox' }, svg),
    h('p', { class: 'legend' }, h('span', {}, h('i', { class: 'ln verified' }), 'two independent sources'), h('span', {}, h('i', { class: 'ln supported' }), 'one source, more than once'), h('span', {}, h('i', { class: 'ln candidate' }), 'seen once'), h('span', {}, h('i', { class: 'k l2' }), 'your own details are ringed')),
    g.left_out > 0 ? h('p', { class: 'hint' }, `${many(g.left_out, 'further detail')} is not drawn, so that the picture stays readable. All of them are in knowledge.json.`) : '');
}

// ---- When it happened ----
function when(t) {
  if (!t.events.length) return null;
  const day = s => new Date(s).toLocaleString('en-IN', { dateStyle: 'medium', ...(s.endsWith('T00:00:00') ? {} : { timeStyle: 'short' }) });
  return h('div', {}, h('h2', {}, 'What happened when'),
    h('ol', { class: 'when' }, t.events.map(e => h('li', { class: e.kind }, h('time', { datetime: e.at }, e.clock ? day(e.at) : day(e.at).split(',')[0]), h('span', {}, e.what), h('span', { class: 'src' }, e.source)))),
    t.left_out > 0 ? h('p', { class: 'hint' }, `${many(t.left_out, 'further event')} is in timeline.csv.`) : '');
}

// ---- JARVIS ----
function jarvis(r, refs) {
  const box = h('div', { class: 'jarvis' }, r.jarvis.map(a => h('div', { class: 'qa' }, h('b', {}, a.question), h('p', {}, a.answer, a.facts.length ? refs(a.facts) : ''))));
  const field = h('input', { type: 'text', maxlength: '500', placeholder: 'Ask about this case, for example: where did the money go?', 'aria-label': 'Ask about this case' });
  const out = h('div', { class: 'answer', role: 'status' });
  const ask = async () => {
    const q = field.value.trim();
    if (!q || !r.id) { if (!r.id) clear(out).append(h('p', {}, 'This report was not kept, so questions cannot be answered about it.')); return; }
    clear(out).append(h('p', {}, 'Looking.'));
    try {
      const a = await (await call('/api/ask', { method: 'POST', body: JSON.stringify({ id: r.id, question: q }) })).json();
      clear(out).append(a.answer.length ? h('ul', { class: 'plain' }, a.answer.map(s => h('li', {}, s.text, refs(s.facts)))) : h('p', {}, a.note), a.answer.length && a.note ? h('p', { class: 'hint' }, a.note) : '');
    } catch (e) { clear(out).append(h('p', {}, e.message)); }
  };
  return h('div', {}, h('h2', {}, 'What the team can tell you'), box,
    r.id ? h('div', { class: 'askbox noprint' }, field, h('button', { type: 'button', class: 'btn small', onclick: ask }, 'Ask')) : '', out);
}

// ---- The report ----
// Where the time of a run went: each step with its share, the slowest employees and tools.
function times(t) {
  const bar = (ms, of) => h('meter', { min: '0', max: String(Math.max(of, 1)), value: String(ms), 'aria-hidden': 'true' });
  const row = (name, ms, of, more = '') => h('li', {}, h('span', { class: 'what' }, name), bar(ms, of), h('span', { class: 'took' }, `${spell(ms)}${more}`));
  const all = t.seconds * 1000;
  return h('details', { class: 'more times' }, h('summary', {}, `Where the ${spell(all)} went`),
    h('ul', { class: 'timelist' }, t.steps.filter(s => s.seconds >= .001).map(s => row(s.what, s.seconds * 1000, all))),
    t.slowest.length > 0 && h('p', { class: 'small' }, `Slowest employees: ${t.slowest.map(x => `${x.code} ${spell(x.ms)}`).join(', ')}.`),
    t.tools.length > 0 && h('p', { class: 'small' }, `Slowest tools: ${t.tools.map(x => `${x.tool} ${spell(x.ms)} for ${many(x.questions, 'question')}`).join(', ')}.`));
}

function report(r) {
  const by = new Map(r.findings.map(f => [f.id, f])), box = clear($('report')), refs = ids => ids.map(i => [' ', h('a', { class: 'ref', href: `#e${by.get(i)?.no}`, onclick: ev => { ev.preventDefault(); open(by.get(i).no); } }, i)]);
  box.hidden = false;
  const ai = r.ai, notes = ai.ready ? `${ai.model} (${ai.where}) judged ${many(ai.check_judged, 'finding')}.${ai.check_failed_tests ? ` It gave ${many(ai.check_failed_tests, 'wrong answer')} to test questions, and those rounds were not counted.` : ''}${ai.check_left ? ` ${many(ai.check_left, 'finding')} it did not read.` : ''}${ai.check_why ? ` ${ai.check_why}` : ''}` : `Checked by code only. ${ai.why}`;
  box.append(h('div', { class: `verdict ${['low', 'medium', 'high'][r.level]}` }, h('span', { class: 'tag' }, ['Nothing alarming', 'Something to look at', 'Important findings'][r.level]), h('p', { class: 'say' }, r.lead), h('p', { class: 'small' }, `${notes} ${r.live ? 'Public sources were asked.' : 'No public source was asked.'} It took ${spell(r.seconds * 1000)}.`)));
  if (r.timing?.steps?.length) box.append(times(r.timing));
  shown = r;
  box.append(h('div', { class: 'task' }, h('p', {}, h('b', {}, 'Task: '), r.plan.objective), h('p', { class: 'small' }, `${r.mode.say} ${r.plan.policy.why || ''} The work ended because: ${r.stop.say[0].toLowerCase()}${r.stop.say.slice(1)}`),
    h('ul', { class: 'plain small' }, r.plan.policy.limits.map(x => h('li', {}, x))),
    r.changed ? h('p', { class: 'small' }, `Since the last run of this case: ${many(r.changed.new.length, 'new finding')}, ${many(r.changed.gone.length, 'finding')} gone, ${r.changed.same} unchanged.`) : ''));
  box.append(jarvis(r, refs));
  const out = r.outside || { asked: [], skipped: [], kept_back: [] };
  if (out.asked.length || out.skipped.length) box.append(h('div', { class: 'task' }, h('p', {}, h('b', {}, 'Tools that were asked: '), out.asked.length ? out.asked.map(x => `${x.tool} (${many(x.questions, 'question')}, by ${x.by})`).join('; ') : 'none'),
    out.skipped.map(x => h('p', { class: 'small' }, `${x.tool}: ${x.why}`)), out.kept_back.length > 0 && h('p', { class: 'small' }, 'Phone numbers, mailboxes and payment details were not sent to outside services. Ask about them on the board, one by one.'),
    h('p', { class: 'small' }, 'What a tool says is a claim. It is marked as such and never counts as a fact by itself.')));
  if (r.next.length) box.append(h('h2', {}, 'What to do next'), h('ol', { class: 'next' }, r.next.map(x => h('li', {}, h('b', {}, /[.!?]$/.test(x.what) ? x.what : `${x.what}.`), ' ', x.why))));
  if (r.review.length) box.append(h('h2', {}, 'What a person has to check'), h('ul', { class: 'plain warnlist' }, r.review.map(x => h('li', {}, x))));
  if (r.summary.length) box.append(h('h2', {}, 'In short'), h('div', { class: 'said' }, r.summary.map(s => h('p', {}, s.text, refs(s.facts)))), r.summary_dropped ? h('p', { class: 'hint' }, `${many(r.summary_dropped, 'sentence')} of the AI could not be confirmed and ${r.summary_dropped === 1 ? 'was' : 'were'} left out.`) : '');
  if (r.top.length) box.append(h('h2', {}, 'Read this first'), h('ul', { class: 'finds' }, r.top.map(i => find(by.get(i), r))));
  if (r.choices.length) box.append(h('h2', {}, 'What can be decided now'), h('ul', { class: 'finds' }, r.choices.map(i => find(by.get(i), r, { code: false, grade: false }))), h('p', { class: 'hint' }, 'These are choices, not orders. A person decides.'));
  if (r.keys.length) box.append(h('h2', {}, 'Numbers and addresses that stand out'), h('table', { class: 'keys' }, h('thead', {}, h('tr', {}, ['Detail', 'Employees', 'Why'].map(t => h('th', { scope: 'col' }, t)))), h('tbody', {}, r.keys.slice(0, 20).map(k => h('tr', {}, h('td', {}, k.value), h('td', {}, k.engines.slice(0, 5).join(', '), k.engines.length > 5 ? ` and ${k.engines.length - 5} more` : ''), h('td', {}, k.why[0]))))));
  if (r.risks.length) box.append(h('h2', {}, 'Dangers, the greatest first'), h('ul', { class: 'plain' }, r.risks.map(i => h('li', {}, by.get(i).text))));
  const pic = picture(r.graph), tl = when(r.timeline);
  if (tl) box.append(tl);
  if (pic) box.append(pic);
  box.append(team(r));
  box.append(h('details', { class: 'sure' }, h('summary', {}, 'How sure this work is'), h('div', { class: 'in' },
    h('ul', { class: 'plain' }, r.supervisors.quality.concat(r.supervisors.rules).map(x => h('li', {}, x))),
    r.independence.length > 0 && h('div', {}, h('h3', {}, 'Are the sources independent of one another?'), h('ul', { class: 'plain' }, r.independence.map(p => h('li', {}, `${p.a} and ${p.b}: ${p.state}, ${p.why}.`)))),
    h('h3', {}, 'To run it again'), h('ul', { class: 'plain' }, [`Version ${r.replay.version} on Python ${r.replay.python}, mode ${r.replay.mode}.`, `AI: ${r.replay.model || 'none'}.`, `The story has the fingerprint ${r.replay.story_sha256.slice(0, 16)}… and the findings by code ${r.replay.result_sha256.slice(0, 16)}….`, r.replay.lookups.length ? `${many(r.replay.lookups.length, 'lookup')} on the internet.` : 'No lookup on the internet.'].map(x => h('li', {}, x))))));
  if (r.needs.length) box.append(h('h2', {}, 'What would help next'), h('ul', { class: 'plain' }, r.needs.slice(0, 8).map(n => h('li', {}, n))));

  // Every engine, also those that found nothing.
  const list = h('div', {}), word = h('input', { type: 'search', placeholder: 'Search employees and findings', 'aria-label': 'Search employees and findings', oninput: () => filter() }), pick = { v: 'ran' };
  const chips = h('div', { class: 'chips' }, [['ran', `Found something (${r.counts.ran})`], ['clear', `Nothing found (${r.counts.clear})`], ['no_material', `Nothing to work on (${r.counts.no_material})`], ['rest', `Could not finish (${r.counts.needs_live + r.counts.needs_library + r.counts.failed + r.counts.refused})`], ['', `All ${r.engines.length}`]].map(([v, t]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(v === pick.v), onclick: ev => { pick.v = v; for (const c of chips.children) c.setAttribute('aria-pressed', String(c === ev.currentTarget)); filter(); } }, t)));
  const rows = r.engines.map(e => {
    const info = state.engines.find(x => x.no === e.no), fs = e.facts.map(i => by.get(i)).filter(Boolean), lv = Math.max(0, ...fs.map(f => f.level));
    const el = h('details', { class: 'eng', id: `e${e.no}` },
      h('summary', {}, h('span', { class: 'n' }, String(e.no)), h('b', {}, info.title), info.name.toLowerCase() !== info.title.toLowerCase() && h('span', { class: 'nm' }, info.name), h('span', { class: `st${e.status === 'ran' ? ` l${lv}` : ''}` }, e.status === 'ran' ? many(fs.length, 'finding') : STATUS[e.status])),
      h('div', { class: 'in' }, h('p', { class: 'about' }, info.about),
        fs.length > 0 && h('ul', { class: 'finds' }, fs.map(f => find(f, r, { code: false }))),
        e.looked.map(t => h('p', {}, t)), e.refused && h('p', { class: 'note warn' }, e.refused), e.error && h('p', { class: 'note bad' }, `This employee stopped: ${e.error}`),
        e.blocked.length > 0 && h('p', { class: 'hint' }, `Not looked up: ${e.blocked.join('; ')}.`),
        e.needs.length > 0 && h('div', {}, h('h3', {}, 'This would help'), h('ul', { class: 'plain' }, e.needs.map(n => h('li', {}, n)))),
        e.links.length > 0 && h('ul', { class: 'links' }, e.links.map(([t, u]) => link(u) && h('li', {}, h('a', { href: link(u), target: '_blank', rel: 'noopener noreferrer' }, t)))),
        e.limit && h('p', { class: 'hint' }, `Limit: ${e.limit}`)));
    paint(e.no, e.status, lv);
    return { el, e, words: `${e.no} ${info.title} ${info.name} ${info.about} ${fs.map(f => f.text).join(' ')}`.toLowerCase() };
  });
  const none = h('p', { class: 'hint', hidden: true }, 'No employee fits.');
  function filter() {
    const q = word.value.trim().toLowerCase(); let n = 0;
    for (const x of rows) { const ok = (!pick.v || x.e.status === pick.v || pick.v === 'rest' && ['needs_live', 'needs_library', 'failed', 'refused'].includes(x.e.status)) && (!q || x.words.includes(q)); x.el.hidden = !ok; n += ok; }
    none.hidden = n > 0;
  }
  list.append(...rows.map(x => x.el), none);
  box.append(h('h2', {}, 'Employee by employee'), h('div', { class: 'tools noprint' }, word, chips), list);
  filter();

  if (r.id) box.append(h('div', { class: 'row noprint' }, h('a', { class: 'btn primary', href: `/board#run=${r.id}` }, 'Follow the traces on the board')));
  const down = [h('button', { type: 'button', class: 'btn small', onclick: async () => { try { save('report.md', await (await call(`/api/runs/${r.id}.md`)).text(), 'text/markdown'); } catch (e) { $('say').textContent = e.message; } } }, 'Report as text'), h('button', { type: 'button', class: 'btn small', onclick: () => save('report.json', JSON.stringify(r, null, 1), 'application/json') }, 'Report as data (JSON)'), h('button', { type: 'button', class: 'btn small', onclick: () => print() }, 'Print')];
  box.append(h('h2', { class: 'noprint' }, 'Take it with you'), h('div', { class: 'row noprint' }, r.id ? down : down.slice(1), Object.entries(r.exports).map(([n, t]) => h('button', { type: 'button', class: 'btn small line', onclick: () => save(n, t) }, n))), h('p', { class: 'hint' }, r.limits));
}

// ---- Running ----
// Before a run: how long one like it took on this computer before.
function guess() {
  if (!state) return null;
  const u = usual(state.history || [], { mode: $('mode').value, ai: $('useai').checked && state.ai.ready, live: $('live').checked, tools: $('tools').checked });
  $('guess').textContent = u ? `${u.exact ? 'A run like this' : 'The nearest earlier runs'} took about ${spell(u.seconds * 1000, true)} on this computer (${many(u.runs, 'earlier run')}). ${$('useai').checked && state.ai.ready ? 'Most of that is the AI reading the findings.' : 'Without an AI the checks are done by code and are quick.'}`
    : `No earlier run on this computer to learn from yet. ${$('useai').checked && state.ai.ready ? 'With a model on this computer a case can take some minutes, by code alone it takes seconds.' : 'By code alone a case takes seconds.'} The time is shown while it runs.`;
  return u;
}

async function run(ev) {
  ev.preventDefault();
  if (running) return;
  const text = $('text').value.trim();
  if (!text && !files.length) { $('say').textContent = 'Write what happened, or add a file.'; $('text').focus(); return; }
  running = true; $('go').disabled = true; $('report').hidden = true; reset();
  const say = $('say'), u = guess(), tick = pace($('clock'), u ? u.seconds * 1000 : 0);
  try {
    say.textContent = 'Reading the files.';
    const body = { text, title: '', question: $('question').value.trim(), own: $('own').value.split(/[,;]+/).map(s => s.trim()).filter(Boolean), mode: $('mode').value, live: $('live').checked, tools: $('tools').checked, ai: $('useai').checked, all: $('all').checked, deep: $('deep').checked, engines: off.size ? state.engines.filter(e => !off.has(e.group)).map(e => String(e.no)) : [], files: await Promise.all(files.map(async f => ({ name: f.name, data: await base64(f) }))) };
    const res = await call('/api/run', { method: 'POST', body: JSON.stringify(body) }), read = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let rest = '', done = null;
    for (;;) {
      const { value, done: end } = await read.read();
      if (end) break;
      const lines = (rest + value).split('\n'); rest = lines.pop();
      for (const l of lines) {
        if (!l.trim()) continue;
        const m = JSON.parse(l);
        if (m.type === 'engine') { paint(m.no, m.status, 0); say.textContent = `Employee ${m.done} of ${m.of}`; tick.step('engine', m.done, m.of); }
        else if (m.type === 'tool') { say.textContent = `Asking ${m.tool}`; tick.step('tool', 0, 0); }
        else if (m.type === 'ask') { say.textContent = `The AI looks for itself: ${m.done} of ${m.of}`; tick.step('ask', m.done, m.of); }
        else if (m.type === 'ai') { say.textContent = `The AI checks the findings: ${m.done} of ${m.of}`; tick.step('ai', m.done, m.of); }
        else if (m.type === 'error') throw new Error(m.error);
        else if (m.type === 'done') done = m.report;
      }
    }
    if (!done) throw new Error('The run stopped before it was finished.');
    report(done); say.textContent = `Done in ${spell(done.seconds * 1000)}.`;
    state.history = [{ seconds: done.seconds, mode: done.mode.name, ai: done.ai.ready, live: done.live, tools: (done.outside?.asked || []).length, employees: done.counts.engines }, ...(state.history || [])]; guess();
    if (done.id) history.replaceState(null, '', `#run=${done.id}`);
    $('report').scrollIntoView({ block: 'start', behavior: 'smooth' });
    past();
  } catch (e) { say.textContent = e.message; } finally { tick.stop(); running = false; $('go').disabled = false; }
}

async function past() {
  try {
    const { runs } = await (await call('/api/runs')).json();
    $('pastbox').hidden = !runs.length;
    clear($('past')).append(...runs.slice(0, 20).map(r => h('li', {}, h('span', { class: 'grow' }, `${new Date(r.made).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}${r.ref ? `, case ${r.ref}` : ''}${r.title ? `, ${r.title}` : ''}`), h('button', { type: 'button', class: 'btn small line', onclick: () => load(r.id) }, 'Open'), h('button', { type: 'button', class: 'btn small danger', onclick: async ev => { const b = ev.currentTarget; if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Really delete?'; return; } await call(`/api/runs/${r.id}`, { method: 'DELETE' }); past(); } }, 'Delete'))));
  } catch { /* the list is not needed for work */ }
}
async function load(id) {
  try { reset(); report(await (await call(`/api/runs/${id}`)).json()); history.replaceState(null, '', `#run=${id}`); $('report').scrollIntoView({ block: 'start' }); } catch (e) { $('say').textContent = e.message; }
}

async function start() {
  try { state = await top('/'); } catch (e) { $('ai').textContent = e.message; return; }
  if (!may(state, 'work')) { $('go').disabled = true; $('say').textContent = 'Your role may read reports, but not run a case.'; }
  if (!may(state, 'lookup')) for (const i of ['live', 'tools']) { $(i).checked = false; $(i).disabled = true; }
  $('toolsay').textContent = `Also ask the tools that are attached (${state.tools_ready} usable now). Each employee asks its own tools about links, sites, addresses, files and wallets. Phone numbers, mailboxes and payment details are not sent from here`;
  try { $('tools').checked = !$('tools').disabled && localStorage.getItem('engines-ask-tools') === '1'; } catch { /* no store, so the box starts empty */ }
  $('tools').addEventListener('change', () => { try { localStorage.setItem('engines-ask-tools', $('tools').checked ? '1' : '0'); } catch { /* the choice lasts for this visit only */ } });
  const a = state.ai, miss = state.libraries.filter(l => !l.here);
  clear($('ai')).append(...(a.ready ? ['AI check by ', h('b', {}, a.model), ` ${a.where}.`] : [h('b', {}, 'Checked by code only. '), a.why]), miss.length ? ` Not installed: ${miss.map(l => `${l.name} (${l.for})`).join(', ')}.` : '');
  clear($('mode')).append(...state.modes.map(m => h('option', { value: m.name, selected: m.name === 'balanced' }, m.say)));
  if (!a.ready) for (const i of ['useai', 'all', 'deep']) { $(i).checked = false; $(i).disabled = true; }
  for (const i of ['mode', 'useai', 'live', 'tools']) $(i).addEventListener('change', guess);
  guess();
  wall();
  $('groups').append(...state.groups.map(g => h('button', { type: 'button', class: 'chip', 'aria-pressed': 'true', onclick: ev => { off.has(g) ? off.delete(g) : off.add(g); ev.currentTarget.setAttribute('aria-pressed', String(!off.has(g))); reset(); const n = state.engines.filter(e => !off.has(e.group)).length; $('go').textContent = off.size ? `Run ${many(n, 'employee')}` : 'Give the case to the team'; $('go').disabled = !n; } }, g)));
  $('hosts').append(...state.hosts.map(x => h('li', {}, h('code', {}, x.host), `: ${x.for}`)));
  past();
  const m = /^#run=(\d+)$/.exec(location.hash);
  if (m) load(m[1]);
}

$('form').addEventListener('submit', run);
$('files').addEventListener('change', ev => { add(ev.target.files); ev.target.value = ''; });
for (const t of ['dragover', 'dragleave', 'drop']) $('drop').addEventListener(t, ev => { ev.preventDefault(); $('drop').classList.toggle('over', t === 'dragover'); if (t === 'drop') add(ev.dataTransfer.files); });
$('sample').addEventListener('click', async () => {
  try {
    const s = await (await fetch('sample.json')).json();
    $('text').value = s.text; $('question').value = s.question; files = s.files.map(f => new File([f.text], f.name)); showFiles();
    $('say').textContent = 'A made-up case is filled in. Press the button to run the engines.';
  } catch { $('say').textContent = 'The sample could not be loaded.'; }
});
start();
