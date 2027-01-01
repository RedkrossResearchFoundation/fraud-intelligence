// Case study library. The data files are loaded before this one as plain scripts, the same ones the matrix uses.
// Text is always set as text, never as HTML.
const el = id => document.getElementById(id);
function node(tag, props, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else n.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(kid);
  return n;
}

const nameOfTechnique = new Map(T.map(t => [t[0], t[1]]));
const linked = new Map(Object.keys(STUDIES).map(k => [k, { seen: [], close: [], also: [] }]));
for (const [id, [, relation]] of Object.entries(STUDY_OF)) studyKeys(id).forEach((k, i) => linked.get(k)[i ? 'also' : relation === 'D' ? 'seen' : 'close'].push(id));

// Steps in the order of the matrix columns, which is the order of an attack.
const column = new Map(TACTICS.map((t, i) => [t[0].slice(2), i]));
for (const l of linked.values()) for (const ids of Object.values(l)) ids.sort((a, b) => column.get(a.slice(0, 2)) - column.get(b.slice(0, 2)) || a.localeCompare(b));

const pick = { q: '', region: '', status: '', broke: '' };
const cards = new Map();

const techLinks = ids => node('div', { class: 'chain' }, ids.map(id => node('a', { href: `/#T${id}` }, node('b', { text: `T${id}` }), ` ${nameOfTechnique.get(id)}`)));

// The long part of a card is built when it is first opened, so the page stays light.
function body(key) {
  const [checked, , , , , , what, how, steps, result, lesson] = STUDIES[key], links = linked.get(key);
  return node('div', { class: 'study-body' },
    explainSlot({ kind: 'study', ref: key }),
    node('h3', { text: 'What happened' }), node('p', { text: what }),
    node('h3', { text: 'How it came out' }), node('p', { text: how }),
    node('h3', { text: 'How it was investigated' }), node('ol', { class: 'steps-list' }, steps.map(s => node('li', { text: s }))),
    node('h3', { text: 'Result' }), node('p', { text: result }),
    node('p', { class: 'note' }, node('b', { text: 'Lesson: ' }), lesson),
    STUDY_CARE.includes(key) ? node('p', { class: 'note warn', text: 'If something like this has happened to you, it is not your fault and help is free: 1930 for cybercrime, 14416 (Tele-MANAS) to talk to someone, 112 in an emergency.' }) : null,
    links.seen.length ? [node('h3', { text: `Matrix steps seen in this case (${links.seen.length})` }), techLinks(links.seen)] : null,
    links.also.length ? [node('h3', { text: `Also linked to (${links.also.length})` }), techLinks(links.also)] : null,
    links.close.length ? [node('h3', { text: `Closest case for (${links.close.length})` }), techLinks(links.close)] : null,
    node('h3', { text: 'Sources' }),
    node('ul', { class: 'links' }, studyRefs(key).map(r => node('li', {}, node('a', { href: r[1], target: '_blank', rel: 'noopener noreferrer', text: r[0] })))),
    node('p', { class: 'small', text: checked ? `Key facts read in published sources on ${STUDY_CHECKED}.` : 'Written from published accounts and not re-read online for this version. Open a source before you quote it.' }),
    node('div', { class: 'row' }, node('a', { class: 'btn small', href: `/#case=${key}`, text: 'Show these steps in the matrix' })));
}

for (const [key, s] of Object.entries(STUDIES)) {
  const [, region, title, year, place, status, , , , result] = s;
  const card = node('details', { class: 'study', id: key },
    node('summary', {},
      node('span', { class: 'meta', text: `${year} · ${place}` }),
      node('span', { class: 'name', text: title }),
      node('span', { class: 'gist', text: result }),
      node('span', { class: 'tags' }, node('span', { class: `badge s-${status}`, text: STUDY_STATUS[status] }), node('span', { class: 'badge', text: STUDY_BREAK[s[12]] }))));
  card.addEventListener('toggle', () => {
    if (card.open && card.childElementCount === 1) card.append(body(key));
    if (card.open) history.replaceState(null, '', `#${key}`);
  });
  cards.set(key, { card, region, status, broke: s[12], text: [title, year, place, s[6], s[7], ...s[8], result, s[10]].join(' ').toLowerCase() });
  el('list').append(card);
}

function apply() {
  const words = pick.q.toLowerCase().split(/\s+/).filter(Boolean);
  let shown = 0;
  for (const c of cards.values()) {
    const on = (!pick.region || c.region === pick.region) && (!pick.status || c.status === pick.status) && (!pick.broke || c.broke === pick.broke) && words.every(w => c.text.includes(w));
    c.card.hidden = !on;
    if (on) shown++;
  }
  el('count').textContent = shown ? `${shown} of ${cards.size} cases` : 'No case matches. Try fewer words.';
  for (const b of el('breaks').children) b.setAttribute('aria-pressed', String(b.dataset.broke === pick.broke));
}

function openFromHash() {
  const c = cards.get(decodeURIComponent(location.hash.slice(1)));
  if (!c) return;
  if (c.card.hidden) clearAll();
  c.card.open = true;
  c.card.scrollIntoView({ block: 'start' });
}

function clearAll() {
  Object.assign(pick, { q: '', region: '', status: '', broke: '' });
  el('q').value = ''; el('region').value = ''; el('status').value = '';
  apply();
}

el('total').textContent = `${cards.size} published cases`;
for (const [code, name] of Object.entries(STUDY_STATUS)) el('status').append(node('option', { value: code, text: name }));
const tally = {};
for (const c of cards.values()) tally[c.broke] = (tally[c.broke] || 0) + 1;
for (const [code, n] of Object.entries(tally).sort((a, b) => b[1] - a[1])) {
  const b = node('button', { class: 'chip', type: 'button', 'data-broke': code, 'aria-pressed': 'false', text: `${STUDY_BREAK[code]} ${n}` });
  b.addEventListener('click', () => { pick.broke = pick.broke === code ? '' : code; apply(); });
  el('breaks').append(b);
}
el('q').addEventListener('input', e => { pick.q = e.target.value; apply(); });
el('region').addEventListener('change', e => { pick.region = e.target.value; apply(); });
el('status').addEventListener('change', e => { pick.status = e.target.value; apply(); });
el('reset').addEventListener('click', clearAll);
el('form').addEventListener('submit', e => e.preventDefault());
addEventListener('hashchange', openFromHash);
apply();
openFromHash();
