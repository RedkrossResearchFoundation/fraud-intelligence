// The intelligence desk page. Everything shown here comes from complaints and lists,
// so it is always written as text, never as HTML. Identifiers are sent in the request body and never put in the address bar.
import { $, h, clear, api, safeUrl } from './ui.js';
import { explainBox } from './explain.js';

const STATUS_WORDS = { watch: 'Watch', confirmed: 'Confirmed', cleared: 'Cleared' };
const ALERT_WORDS = { watch: 'On your watchlist', network: 'Network', repeat: 'Seen again', rise: 'Rising' };
const LOG_WORDS = { save: 'Saved to the list', remove: 'Removed from the list', import: 'Brought in a list', export: 'Sent out a list', role: 'Changed whose identifier it is' };
let token = '', options = null, home = null, last = null, listAt = 0;
const view = $('view');
const plural = (n, word) => `${n.toLocaleString('en-IN')} ${word}${n === 1 ? '' : 's'}`;
const day = iso => { try { return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return ''; } };
const when = iso => { try { return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }); } catch { return iso; } };
const rupees = n => (n >= 1e7 ? `₹${+(n / 1e7).toFixed(2)} crore` : n >= 1e5 ? `₹${+(n / 1e5).toFixed(2)} lakh` : `₹${Number(n).toLocaleString('en-IN')}`);
const say = message => { $('error').textContent = message; $('error').hidden = !message; if (message) { $('done').hidden = true; $('error').scrollIntoView({ block: 'nearest' }); } };
const done = message => { $('done').textContent = message; $('done').hidden = !message; };
const call = (path = '', opts = {}) => api(`/api/admin/intel${path}`, { ...opts, token });
const act = (action, rest = {}) => call('', { method: 'POST', body: { action, ...rest } });
const btn = (text, fn, cls = 'btn small') => { const b = h('button', { class: cls, type: 'button', text }); b.addEventListener('click', () => run(fn, b)); return b; };
const table = (heads, rows) => h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, heads.map(([t, num]) => h('th', { class: num ? 'num' : null, scope: 'col', text: t })))), h('tbody', {}, rows)));

// Runs something a button started: shows its error, keeps the button from being pressed twice.
async function run(fn, button) {
  say(''); if (button) button.disabled = true;
  try { await fn(); } catch (err) { if (err.status === 401 || err.status === 429) lock(err.message); else say(err.message); } finally { if (button) button.disabled = false; }
}

// ---- Signing in, the same way as the case desk ----
const fromHash = /(?:^#|&)token=([^&]+)/.exec(location.hash);
if (fromHash) { try { token = decodeURIComponent(fromHash[1]); } catch { token = ''; } history.replaceState(null, '', location.pathname); }
else { try { token = sessionStorage.getItem('admin-token') || ''; } catch { /* storage is optional */ } }
function lock(message = '') {
  token = ''; try { sessionStorage.removeItem('admin-token'); } catch { /* storage is optional */ }
  $('app').hidden = true; $('login').hidden = false; $('token').value = ''; clear(view); say(message);
}
async function open() {
  say('');
  try {
    home = await call(); options = home.options;
    try { sessionStorage.setItem('admin-token', token); } catch { /* storage is optional */ }
    $('login').hidden = true; $('app').hidden = false;
    // The case desk hands over an identifier to look up through this tab's storage, not through the address.
    let given = ''; try { given = sessionStorage.getItem('intel-look') || ''; sessionStorage.removeItem('intel-look'); } catch { /* storage is optional */ }
    if (given) { $('text').value = given; await look(given); } else await route(true);
  } catch (err) { if ([401, 429, 503].includes(err.status)) lock(err.message); else say(err.message); }
}

// ---- Overview ----
function alertRow(a) {
  const li = h('li', {}, h('span', { class: 'why', text: ALERT_WORDS[a.type] }), h('br'), h('b', { text: a.title }), h('p', { text: a.text }), h('div', { class: 'acts' },
    a.network ? h('a', { href: `#n=${a.network}`, text: 'See the network' }) : null,
    a.mark ? btn('Look it up', () => look(a.mark.value), 'txt') : null,
    a.pattern ? h('a', { href: `/#p=${a.pattern}`, target: '_blank', rel: 'noopener', text: 'How this scam runs' }) : null,
    btn('Dismiss', async () => { await act('dismiss', { key: a.key }); li.remove(); home = null; }, 'txt quiet')));
  return li;
}
const networkRow = n => h('li', {}, h('b', {}, h('a', { href: `#n=${n.id}`, text: `${plural(n.cases, 'case')}${n.reports ? ` and ${plural(n.reports, 'report')}` : ''}${n.patterns[0] ? `: ${n.patterns[0].name}` : ''}` })),
  h('p', { text: `${n.loss ? `${rupees(n.loss)} lost. ` : ''}${day(n.first)} to ${day(n.last)}.${n.places.length ? ` ${n.places.slice(0, 4).join('; ')}.` : ''}` }),
  h('p', { class: 'small' }, 'Joined by ', h('span', { class: 'mono', text: n.hubs.map(x => x.value).join(', ') })));

const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs = {}, ...kids) => { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) el.setAttribute(k, v); el.append(...kids.filter(k => k !== null && k !== undefined)); return el; };

// Cases and reports a week, stacked. Each week can be pointed at or reached with the keyboard; the same figures are in the table below.
function weeksChart(weeks) {
  const W = 620, H = 190, base = 160, step = W / weeks.length, max = Math.max(4, ...weeks.map(w => w.cases + w.reports)), y = n => n / max * 128;
  const tip = h('p', { class: 'tip', text: 'Point at a week to see its figures.' }), label = w => { const d = new Date(w.from); return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); };
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': 'Cases and reports in each of the last 12 weeks' }, s('line', { x1: 0, x2: W, y1: base + .5, y2: base + .5 }));
  weeks.forEach((w, i) => {
    const x = i * step + step / 2 - 11, a = y(w.cases), b = y(w.reports), total = w.cases + w.reports, text = `Week from ${label(w)}: ${plural(w.cases, 'case')}, ${plural(w.reports, 'report')}.`;
    const g = s('g', { tabindex: 0, role: 'img', 'aria-label': text }, s('rect', { class: 'hit', x: i * step, y: 0, width: step, height: base }),
      w.cases ? s('path', { class: 'case', d: bar(x, base - a, 22, a, !w.reports) }) : null, w.reports ? s('path', { class: 'report', d: bar(x, base - a - b - (w.cases ? 2 : 0), 22, b, true) }) : null,
      total === Math.max(...weeks.map(q => q.cases + q.reports)) && total ? s('text', { class: 'top', x: x + 11, y: base - a - b - 9 }, String(total)) : null,
      i % 2 === 1 || weeks.length < 8 ? s('text', { x: x + 11, y: base + 19, 'text-anchor': 'middle' }, label(w)) : null);
    for (const ev of ['pointerenter', 'focus', 'click']) g.addEventListener(ev, () => { tip.textContent = text; });
    svg.append(g);
  });
  return h('div', { class: 'weeks' }, svg, h('p', { class: 'key' }, h('span', { text: 'Cases' }), h('span', { class: 'report', text: 'Public reports' })), tip);
}
const bar = (x, y, w, hgt, round) => { const r = round ? Math.min(4, hgt) : 0; return `M${x} ${y + hgt}V${y + r}${r ? `Q${x} ${y} ${x + r} ${y}` : ''}H${x + w - r}${r ? `Q${x + w} ${y} ${x + w} ${y + r}` : ''}V${y + hgt}Z`; };

async function showHome(fresh) {
  if (!home || !fresh) home = await call();
  const c = home.counts, t = home.trends;
  const parts = [h('p', { class: 'sum', text: c.cases + c.reports === 0
    ? 'Nothing to join up yet. Open cases on the case desk, or bring in a list, and links will show here by themselves.'
    : `${plural(c.identifiers, 'identifier')} read from ${plural(c.cases, 'case')} and ${plural(c.reports, 'public report')}. ${c.repeated ? `${c.repeated.toLocaleString('en-IN')} of them ${c.repeated === 1 ? 'is' : 'are'} named more than once, and they join up ${plural(c.networks, 'network')}.` : 'None is named twice so far.'} Your list has ${c.confirmed} confirmed and ${c.watch} to watch.` })];
  const left = h('div', {}, h('h2', { text: 'Needs a look' }), home.alerts.length ? h('ul', { class: 'rows' }, home.alerts.map(alertRow)) : h('p', { class: 'small', text: 'No alerts. They appear when a watched identifier turns up again, a network grows, or a scam rises.' }),
    home.more_alerts ? h('p', { class: 'small', text: `${home.more_alerts} more. Dismiss some to see them.` }) : null);
  const right = h('div', {}, h('h2', { text: 'Networks' }), home.networks.length ? h('ul', { class: 'rows' }, home.networks.slice(0, 12).map(networkRow)) : h('p', { class: 'small', text: 'No two cases share an identifier yet.' }));
  parts.push(h('div', { class: 'duo' }, left, right));
  if (c.cases + c.reports) parts.push(h('div', { class: 'duo' },
    h('div', {}, h('h2', { text: 'Last 12 weeks' }), weeksChart(t.weeks), h('details', {}, h('summary', { class: 'small', text: 'Show the figures as a table' }), table([['Week from'], ['Cases', 1], ['Reports', 1]], t.weeks.map(w => h('tr', {}, h('td', { class: 'day', text: day(w.from) }), h('td', { class: 'num', text: w.cases }), h('td', { class: 'num', text: w.reports })))))),
    h('div', {}, h('h2', { text: 'Scams in the last 28 days' }), t.patterns.length ? table([['Scam'], ['Last 28 days', 1], ['28 days before', 1]], t.patterns.map(p => h('tr', {}, h('td', {}, h('a', { href: `/#p=${p.key}`, target: '_blank', rel: 'noopener', text: p.name })), h('td', { class: 'num', text: p.count }), h('td', { class: 'num', text: p.before })))) : h('p', { class: 'small', text: 'No scam was matched in this time.' }))));
  put('', ...parts);
}

// ---- One identifier ----
function known(r) {
  if (r.band === 'none' || r.band === 'cleared') return h('div', { class: 'known' }, h('b', { text: r.band_name }));
  const fill = h('i'); fill.style.width = `${Math.max(r.score, r.score ? 3 : 0)}%`;
  return h('div', { class: 'known' }, h('b', { text: r.band_name }), h('div', { class: 'gauge', role: 'img', 'aria-label': `${r.score} out of 100` }, fill), h('span', { class: 'count', text: `${r.score} of 100` }));
}
function decide(r, after) {
  const rec = r.record || {}, id = `k${Math.random().toString(36).slice(2, 8)}`;
  const pick = (name, map, value, none) => h('select', { id: id + name }, none ? h('option', { value: '', text: none }) : null, Object.entries(map).map(([k, t]) => h('option', { value: k, text: none ? `${k}: ${t}` : t, selected: String(value ?? '') === k })));
  const f = { status: pick('s', STATUS_WORDS, rec.status || 'watch'), src: pick('g', options.source_grades, rec.source_grade, 'Not graded'), info: pick('i', options.info_grades, rec.info_grade, 'Not graded'),
    note: h('textarea', { id: `${id}n`, class: 'short', maxlength: '500', placeholder: 'What it rests on: who named it, what paper shows it' }), tags: h('input', { id: `${id}t`, type: 'text', maxlength: '200', value: (rec.tags || []).join(', '), placeholder: 'digital arrest, mule account' }) };
  f.note.value = rec.note || '';
  const field = (label, el, cls) => h('div', { class: cls || null }, h('label', { for: el.id, text: label }), el);
  const form = h('form', { class: 'keep', novalidate: true }, field('Decision', f.status), field('How reliable is the source', f.src), field('How sure is the information', f.info), field('Why (needed for Confirmed and Cleared)', f.note, 'full'), field('Tags, with commas between them', f.tags, 'full'),
    h('div', { class: 'row full' }, h('button', { class: 'btn small primary', type: 'submit', text: 'Save' }), r.record ? btn('Take off the list', async () => { await act('remove', { kind: r.kind, value: r.value }); home = null; await after(); done(`${r.value} is off the list.`); }) : null));
  form.addEventListener('submit', event => { event.preventDefault(); run(async () => {
    await act('save', { kind: r.kind, value: r.value, status: f.status.value, source_grade: f.src.value, info_grade: f.info.value, note: f.note.value, tags: f.tags.value });
    home = null; await after(); done(`${r.value} is saved as "${STATUS_WORDS[f.status.value]}".`);
  }); });
  return h('details', {}, h('summary', { text: r.record ? 'Change what we decided' : 'Put it on our list' }), form);
}
function markView(r) {
  return h('article', { class: 'mark' },
    h('div', { class: 'top' }, h('h3', { text: r.value }), h('span', { class: 'kind', text: r.kind_name }), r.record ? h('span', { class: `badge ${r.record.status === 'confirmed' ? 'high' : r.record.status === 'cleared' ? 'low' : 'medium'}`, text: STATUS_WORDS[r.record.status] }) : null),
    known(r),
    r.reasons.length ? h('ul', { class: 'points' }, r.reasons.map(x => h('li', {}, h('span', { class: 'n', text: r.band === 'none' || !x.points ? '•' : x.points > 0 ? `+${x.points}` : `−${-x.points}` }), h('span', { text: x.text })))) : null,
    r.own_in?.length ? h('p', { class: 'note warn' }, h('b', { text: 'A complainant gave this as their own' }), ' in ', r.own_in.map((c, i) => [i ? ', ' : '', h('a', { href: `/cases#case=${c.id}`, text: c.ref })]).flat(), '. It is not compared with other cases and cannot go on the list. If that is wrong, change it on the case page.') : null,
    r.band === 'none' && !r.neutral && !r.own_in?.length ? h('p', { class: 'small', text: 'No case, report or list here names it. That does not make it safe: fraudsters use new numbers and accounts every few days.' }) : null,
    r.facts.map(f => h('p', { class: 'small', text: f })),
    r.act ? h('p', { class: 'small' }, h('b', { text: 'Who can act on it: ' }), r.act, '.') : null,
    r.seen_in?.length ? h('details', { open: r.seen_in.length <= 5 }, h('summary', { text: `Named in ${plural(r.seen_in.length, 'place')}` }), table([['When'], ['Case or report'], ['Scam'], ['Loss', 1]], r.seen_in.map(memberRow))) : null,
    r.network ? h('p', { class: 'small' }, h('a', { href: `#n=${r.network.id}`, text: `See the network of ${r.network.size} it belongs to` })) : null,
    r.beside?.length ? h('details', {}, h('summary', { text: 'Named beside it' }), h('div', { class: 'chips' }, r.beside.map(b => { const c = h('button', { class: 'chip mono', type: 'button', text: b.value }); c.addEventListener('click', () => run(() => look(b.value), c)); return c; }))) : null,
    r.checks.length ? h('details', {}, h('summary', { text: 'Check it at the official places' }), h('ul', { class: 'plain' }, r.checks.map(k => { const url = safeUrl(k.url); return h('li', {}, url ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer', text: k.label }) : k.label, `. ${k.how}`); }))) : null,
    r.neutral || (r.own_in?.length && !r.record) ? null : decide(r, () => look(last)));
}
const memberRow = i => h('tr', {}, h('td', { class: 'day', text: day(i.at) }), h('td', {}, i.type === 'case' ? h('a', { href: `/cases#case=${i.id}`, text: i.title }) : h('span', { text: i.title }), h('br'), h('span', { class: 'small', text: `${i.ref}${i.place ? `, ${i.place}` : ''}` })), h('td', { text: i.pattern || 'Not matched' }), h('td', { class: 'num', text: i.amount ? rupees(i.amount) : '' }));

async function look(text) {
  const value = String(text ?? $('text').value).trim();
  if (value.length < 4) { $('text').focus(); throw new Error('Type or paste something to look up first.'); }
  const data = await act('lookup', { text: value });
  last = value; $('text').value = value;
  if (location.hash !== '#look') history.pushState(null, '', '#look');
  const seen = data.results.filter(r => r.band !== 'none' && r.band !== 'cleared').length;
  put('look', h('h2', { text: data.results.length === 1 ? 'Result' : `${plural(data.results.length, 'identifier')} read, ${seen} seen before` }),
    data.results.length ? null : h('p', { class: 'sum', text: 'No phone number, payment ID, account, link, email, wallet or chat handle was found in that. For an account number, write the word "account" before it.' }),
    ...data.results.map(markView),
    data.unread.length ? h('p', { class: 'small block', text: `Not recognised: ${data.unread.join(', ')}` }) : null,
    data.results.length ? h('p', { class: 'small block', text: data.note }) : null);
  view.scrollIntoView({ block: 'nearest' });
}

// ---- The list ----
async function showList(more) {
  const val = (id, d = '') => ($(id) ? $(id).value : d);
  const ask = { kind: val('f-kind'), status: val('f-status'), q: val('f-q'), repeat: $('f-repeat') ? $('f-repeat').checked : false };
  if (!more) listAt = 0;
  const data = await act('list', { ...ask, limit: 50, offset: listAt });
  listAt += data.marks.length;
  const rows = data.marks.map(m => h('tr', {}, h('td', {}, btn(m.value, () => look(m.kind === 'account' ? `account ${m.value}` : m.value), 'txt mono'), h('br'), h('span', { class: 'small', text: m.kind_name })), h('td', { text: m.band_name }), h('td', { class: 'num', text: m.score }), h('td', { class: 'num', text: m.cases }), h('td', { class: 'num', text: m.reports }), h('td', { class: 'day', text: m.last ? day(m.last) : '' }), h('td', { text: m.record ? STATUS_WORDS[m.record.status] : '' })));
  if (more) { view.querySelector('tbody').append(...rows); $('f-count').textContent = `${listAt} of ${data.total}`; $('f-more').hidden = listAt >= data.total; return; }
  const kind = h('select', { id: 'f-kind' }, h('option', { value: '', text: 'Every kind' }), Object.entries(options.kinds).map(([k, t]) => h('option', { value: k, text: t[0].toUpperCase() + t.slice(1), selected: k === ask.kind })));
  const status = h('select', { id: 'f-status' }, h('option', { value: '', text: 'On the list or not' }), Object.entries(STATUS_WORDS).map(([k, t]) => h('option', { value: k, text: t, selected: k === ask.status })), h('option', { value: 'none', text: 'Not on the list', selected: ask.status === 'none' }));
  const repeat = h('input', { id: 'f-repeat', type: 'checkbox', checked: ask.repeat }), q = h('input', { id: 'f-q', type: 'text', maxlength: '80', value: ask.q, placeholder: 'Part of a value, a tag or a note', 'aria-label': 'Find' });
  for (const el of [kind, status, repeat]) el.addEventListener('change', () => run(() => showList()));
  const form = h('form', { class: 'row', novalidate: true }, h('div', { class: 'grow' }, q), kind, status, h('label', { class: 'check', for: 'f-repeat' }, repeat, h('span', { text: 'Named more than once' })), h('button', { class: 'btn small', type: 'submit', text: 'Find' }));
  form.addEventListener('submit', event => { event.preventDefault(); run(() => showList()); });
  const moreBtn = btn('Show more', () => showList(true)); moreBtn.id = 'f-more'; moreBtn.hidden = listAt >= data.total;
  put('list', h('h2', { text: 'Identifiers' }), form, rows.length ? table([['Identifier'], ['How much is known'], ['Score', 1], ['Cases', 1], ['Reports', 1], ['Last seen'], ['Our list']], rows) : h('p', { class: 'sum block', text: 'Nothing matches that.' }),
    h('div', { class: 'row' }, moreBtn, h('span', { class: 'count', id: 'f-count', text: rows.length ? `${listAt} of ${data.total}` : '' })));
}

// ---- Lists in and out ----
async function download(format, which) {
  const res = await fetch(`/api/admin/intel?view=export&format=${format}&which=${which}`, { headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) { const e = new Error('The file could not be made.'); e.status = res.status; throw e; }
  const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') || '')?.[1] || `list.${format}`, url = URL.createObjectURL(await res.blob());
  const a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  done(`${name} is ready in your downloads.`);
}
function showLists() {
  const f = { source: h('input', { id: 'i-src', type: 'text', maxlength: '60', placeholder: 'State cyber cell, December 2026' }), grade: h('select', { id: 'i-grade' }, h('option', { value: '', text: 'Not graded' }), Object.entries(options.source_grades).map(([k, t]) => h('option', { value: k, text: `${k}: ${t}` }))),
    file: h('input', { id: 'i-file', type: 'file', accept: '.csv,.txt,text/csv,text/plain' }), text: h('textarea', { id: 'i-text', spellcheck: 'false', placeholder: 'value,note,tags\n+44 7700 900123,Loan caller,loan\nexample-pay@bank,Fake refund,' }) };
  const out = h('div', { class: 'block' }), field = (label, el, hint) => h('div', { class: 'field' }, h('label', { for: el.id, text: label }), el, hint ? h('p', { class: 'hint', text: hint }) : null);
  f.file.addEventListener('change', async () => { const x = f.file.files[0]; if (!x) return; if (x.size > 900_000) { say('That file is too large. Split it into parts of 2,000 rows.'); return; } f.text.value = await x.text(); });
  const bring = async commit => {
    const r = await act('import', { source: f.source.value, source_grade: f.grade.value, text: f.text.value, commit });
    const kinds = Object.entries(r.kinds).map(([k, n]) => plural(n, options.kinds[k])).join(', ');
    clear(out);
    if (r.committed) { home = null; done(`${plural(r.read, 'identifier')} brought in from "${f.source.value}". They are on your list as "Watch".`); f.text.value = ''; f.file.value = ''; return; }
    out.append(h('div', { class: 'note' }, h('p', {}, h('b', { text: `${plural(r.read, 'identifier')} can be brought in` }), kinds ? `: ${kinds}.` : '.'), h('p', { text: `${r.new} new, ${r.already} already on your list.${r.neutral ? ` ${plural(r.neutral, 'row')} left out because ${r.neutral === 1 ? 'it names' : 'they name'} a large public service.` : ''}${r.own ? ` ${plural(r.own, 'identifier')} left out because a complainant gave ${r.own === 1 ? 'it as their own' : 'them as their own'}.` : ''}` }),
      r.unread.length ? h('p', { text: `Not recognised: ${r.unread.join(', ')}${r.unread_count > r.unread.length ? ` and ${r.unread_count - r.unread.length} more` : ''}.` }) : null),
      r.read ? h('div', { class: 'row' }, btn(`Bring in ${plural(r.read, 'identifier')}`, () => bring(true), 'btn primary')) : '');
  };
  const which = h('select', { id: 'x-which' }, h('option', { value: 'confirmed', text: 'Confirmed only' }), h('option', { value: 'all', text: 'Confirmed and Watch' }));
  put('lists', h('div', { class: 'duo' },
    h('div', {}, h('h2', { text: 'Bring in a list' }), h('p', { class: 'small', text: 'One identifier to a row, or a CSV with a heading row: value, note, tags. Names of people are not taken. Only bring in lists you are allowed to hold.' }),
      field('Where the list comes from', f.source), field('How reliable is that source', f.grade), field('Choose a CSV or text file', f.file), field('Or paste the rows', f.text), h('div', { class: 'row' }, btn('Check the list first', () => bring(false))), out),
    h('div', {}, h('h2', { text: 'Send out your list' }), h('p', { class: 'small', text: 'Only identifiers a reviewer put on the list go out. Complainants, their stories and their own numbers are never in the file. Your notes are in the CSV but not in the STIX file.' }),
      field('What to send', which), h('div', { class: 'row' }, btn('Download CSV', () => download('csv', which.value)), btn('Download STIX 2.1', () => download('stix', which.value))),
      h('p', { class: 'small block', text: 'CSV opens in Excel. STIX 2.1 is the format threat-intelligence platforms such as MISP and OpenCTI read. The STIX file is marked TLP:AMBER, which asks the receiver to share it only inside their organisation and with clients who need it.' }))));
}

// ---- History ----
async function showLog() {
  const { log } = await call('?view=log');
  const about = l => l.action === 'export' ? `${l.detail.rows} rows as ${String(l.detail.format).toUpperCase()}` : l.action === 'import' ? `${l.detail.read} from ${l.detail.source}` : l.action === 'role' ? `${options.kinds[l.detail.kind] || ''}: ${{ other: 'the other side\'s', complainant: 'the complainant\'s own', ignore: 'not relevant' }[l.detail.role]}` : `${l.detail.value}${l.detail.status ? `, ${STATUS_WORDS[l.detail.status]}` : ''}`;
  put('log', h('h2', { text: 'History' }), h('p', { class: 'small', text: 'The last 50 changes. Everyone who has the admin token acts as the same user, so names are not shown.' }), log.length ? table([['When'], ['What'], ['Detail']], log.map(l => h('tr', {}, h('td', { class: 'day', text: when(l.at) }), h('td', { text: LOG_WORDS[l.action] || l.action }), h('td', { class: 'mono', text: about(l) })))) : h('p', { class: 'sum block', text: 'Nothing yet.' }));
}

// ---- One network ----
// Places the nodes: linked ones pull together, all push apart, and labels are kept from sitting on each other.
function layout(nodes, edges, W, H) {
  nodes.forEach((n, i) => { const a = i / nodes.length * Math.PI * 2, r = n.id_ ? 90 : 210; n.x = W / 2 + Math.cos(a) * r * 1.6; n.y = H / 2 + Math.sin(a) * r * .9; });
  for (let k = 0; k < 700; k++) {
    const heat = 1 - k / 700;
    for (const n of nodes) { n.vx = (W / 2 - n.x) * .012; n.vy = (H / 2 - n.y) * .02; }
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i], b = nodes[j], dx = a.x - b.x || .1, dy = a.y - b.y || .1, d2 = Math.max(400, dx * dx + dy * dy), f = 9000 / d2, d = Math.sqrt(d2);
      a.vx += dx / d * f; a.vy += dy / d * f; b.vx -= dx / d * f; b.vy -= dy / d * f;
    }
    for (const [a, b] of edges) { const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, f = (d - 118) * .045; a.vx += dx / d * f; a.vy += dy / d * f; b.vx -= dx / d * f; b.vy -= dy / d * f; }
    for (const n of nodes) { n.x += Math.max(-14, Math.min(14, n.vx * 2.2)) * (.25 + heat); n.y += Math.max(-14, Math.min(14, n.vy * 2.2)) * (.25 + heat); }
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i], b = nodes[j], ox = a.w + b.w + 10 - Math.abs(a.x - b.x), oy = a.h + b.h + 8 - Math.abs(a.y - b.y);
      if (ox > 0 && oy > 0) { if (ox < oy) { const m = ox / 2 * (a.x < b.x ? -1 : 1); a.x += m; b.x -= m; } else { const m = oy / 2 * (a.y < b.y ? -1 : 1); a.y += m; b.y -= m; } }
    }
  }
  // Use the whole sheet: stretch what the forces found to its edges, but never squeeze it below its own size.
  const lo = (k, s) => Math.min(...nodes.map(n => n[k] - n[s])), hi = (k, s) => Math.max(...nodes.map(n => n[k] + n[s]));
  for (const [k, half, size, most] of [['x', 'w', W, 1.9], ['y', 'h', H, 1.5]]) {
    const a = lo(k, half), b = hi(k, half), scale = Math.min(most, (size - 48) / (b - a)), mid = (a + b) / 2;
    for (const n of nodes) n[k] = Math.max(n[half] + 14, Math.min(size - n[half] - 14, size / 2 + (n[k] - mid) * scale));
  }
}
function picture(n, info) {
  const members = n.members.slice(0, 40), have = new Set(members.map(m => m.id)), shared = n.shared.slice(0, 24);
  const short = v => (v.length > 24 ? `${v.slice(0, 13)}…${v.slice(-9)}` : v);
  const nodes = [...shared.map(m => ({ key: `${m.kind}|${m.value}`, id_: true, m, label: short(m.value), w: short(m.value).length * 3.95 + 12, h: 15 })), ...members.map(i => ({ key: i.id, i, label: i.type === 'case' ? i.ref.slice(-4) : 'Report', w: 34, h: 30 }))];
  const at = new Map(nodes.map(x => [x.key, x])), edges = shared.flatMap(m => m.in.filter(id => have.has(id)).map(id => [at.get(`${m.kind}|${m.value}`), at.get(id)]));
  const W = 960, H = Math.max(420, Math.min(860, 250 + nodes.length * 17));
  layout(nodes, edges, W, H);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': `How ${n.size} cases and reports are joined. The same facts are in the tables below.` }), box = h('div', { class: 'net' });
  const lines = edges.map(([a, b]) => { const l = s('line', { class: 'edge', x1: a.x, y1: a.y, x2: b.x, y2: b.y - 13 }); svg.append(l); return [a, b, l]; });
  const choose = node => {
    const lit = new Set([node]); for (const [a, b, l] of lines) { const on = a === node || b === node; l.classList.toggle('lit', on); if (on) { lit.add(a); lit.add(b); } }
    for (const x of nodes) { x.el.classList.toggle('lit', lit.has(x)); x.el.classList.toggle('pick', x === node); }
    box.classList.add('on'); clear(info);
    if (node.id_) info.append(h('span', { class: 'mono', text: node.m.value }), ` is a ${node.m.kind_name} named in ${node.m.in.length} of these. `, btn('Look it up', () => look(node.m.kind === 'account' ? `account ${node.m.value}` : node.m.value), 'txt'));
    else info.append(`${node.i.ref}, ${day(node.i.at)}${node.i.amount ? `, ${rupees(node.i.amount)}` : ''}. `, node.i.type === 'case' ? h('a', { href: `/cases#case=${node.i.id}`, text: 'Open the case' }) : 'A report from the public.');
  };
  for (const x of nodes) {
    x.el = s('g', { class: 'node', tabindex: 0, role: 'button', 'aria-label': x.id_ ? `${x.m.kind_name} ${x.m.value}, in ${x.m.in.length}` : `${x.i.type} ${x.i.ref}` },
      x.id_ ? s('rect', { class: 'pill', x: x.x - x.w, y: x.y - 14, width: x.w * 2, height: 28, rx: 8 }) : s('circle', { class: `dot ${x.i.type}`, cx: x.x, cy: x.y - 13, r: 12 }),
      x.id_ ? s('text', { x: x.x, y: x.y + 4.5 }, x.label) : s('text', { class: 'sub', x: x.x, y: x.y + 14 }, x.label),
      !x.id_ && x.i.amount ? s('text', { class: 'sub', x: x.x, y: x.y + 28 }, rupees(x.i.amount)) : null);
    x.el.addEventListener('click', event => { event.stopPropagation(); choose(x); });
    x.el.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(x); } });
    svg.append(x.el);
  }
  svg.addEventListener('click', () => { box.classList.remove('on'); clear(info).append(HINT); });
  box.append(svg);
  return box;
}
const HINT = 'Tap a case or an identifier to see what it is joined to.';

async function showNetwork(id) {
  const { network: n } = await call(`?view=network&id=${encodeURIComponent(id)}`);
  const info = h('p', { class: 'tip', role: 'status', text: HINT }), brief = h('textarea', { class: 'draft brief', readonly: true, spellcheck: 'false', 'aria-label': 'Brief' });
  brief.value = n.brief;
  const copy = btn('Copy the brief', async () => { try { await navigator.clipboard.writeText(n.brief); } catch { brief.focus(); brief.select(); document.execCommand('copy'); } done('The brief is copied.'); });
  put('n', h('h2', { text: `Network of ${plural(n.cases, 'case')}${n.reports ? ` and ${plural(n.reports, 'public report')}` : ''}` }),
    h('p', { class: 'sum', text: `${n.loss ? `${rupees(n.loss)} lost in the cases. ` : ''}First seen ${day(n.first)}, last seen ${day(n.last)}.${n.patterns.length ? ` Looks like: ${n.patterns.map(p => p.name).join(', ')}.` : ''}` }),
    explainBox({ kind: 'network', ref: n.id }, { token: () => token }),
    ...n.wide.map(w => h('p', { class: 'note warn', text: `${w.value} alone joins ${w.count}. Check that it is not a shared service, such as a payment gateway or a genuine helpline. If it is, look it up and mark it Cleared, and it will stop joining cases.` })),
    h('div', { class: 'noprint' }, picture(n, info), h('p', { class: 'key' }, h('span', { text: 'Case' }), h('span', { class: 'report', text: 'Public report' }), h('span', { class: 'mk', text: 'Identifier they share' })), info),
    h('h2', { text: 'What joins them' }),
    table([['Identifier'], ['Named in', 1], ['First'], ['Last'], ['Who can act on it']], n.shared.map(m => h('tr', {}, h('td', {}, btn(m.value, () => look(m.kind === 'account' ? `account ${m.value}` : m.value), 'txt mono'), h('br'), h('span', { class: 'small', text: `${m.kind_name}${m.record ? `, ${STATUS_WORDS[m.record.status].toLowerCase()}` : ''}` })), h('td', { class: 'num', text: m.in.length }), h('td', { class: 'day', text: day(m.first) }), h('td', { class: 'day', text: day(m.last) }), h('td', { text: m.act || '' })))),
    h('h2', { text: 'Cases and reports' }), table([['When'], ['Case or report'], ['Scam'], ['Loss', 1]], n.members.map(memberRow)),
    n.solving.length ? h('h2', { text: 'How to solve this kind of case' }) : null, n.solving.length ? h('ul', { class: 'plain' }, n.solving.map(p => h('li', {}, h('a', { href: p.page, target: '_blank', rel: 'noopener', text: p.title }), `. First move: ${p.first_move}`))) : null,
    h('h2', { text: 'Brief to hand over' }), h('p', { class: 'small noprint', text: 'It names no complainant. Read it through before you send it.' }), h('div', { class: 'noprint' }, brief), h('pre', { class: 'printonly story', text: n.brief }),
    h('div', { class: 'row noprint' }, copy, btn('Print or save as PDF', () => window.print())), h('p', { class: 'small block', text: n.note }));
}

// ---- Moving around ----
function put(tab, ...kids) {
  for (const b of document.querySelectorAll('.tabs [data-go]')) b.setAttribute('aria-selected', String(b.dataset.go === tab));
  done(''); clear(view).append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false));
}
async function route(fresh) {
  if (!token) return;
  const hash = location.hash.slice(1), n = /^n=([0-9a-f]{12})$/.exec(hash);
  if (n) { await showNetwork(n[1]); window.scrollTo(0, 0); }
  else if (hash === 'list') await showList();
  else if (hash === 'lists') showLists();
  else if (hash === 'log') await showLog();
  else if (hash === 'look' && last) await look(last);
  else await showHome(fresh === true);
}
addEventListener('hashchange', () => run(route));
addEventListener('popstate', () => { if (location.hash === '#look') run(route); });
for (const b of document.querySelectorAll('.tabs [data-go]')) b.addEventListener('click', () => { if (location.hash.slice(1) === b.dataset.go) run(route, b); else if (b.dataset.go) location.hash = b.dataset.go; else { history.pushState(null, '', location.pathname); run(route); } });
$('logout').addEventListener('click', () => lock());
$('login').addEventListener('submit', event => { event.preventDefault(); token = $('token').value.trim(); if (token) open(); else say('Enter the admin token.'); });
$('look').addEventListener('submit', event => { event.preventDefault(); run(() => look(), $('go')); });
$('text').addEventListener('keydown', event => { if (event.key === 'Enter' && !event.shiftKey && !$('text').value.includes('\n')) { event.preventDefault(); $('look').requestSubmit(); } });
if (token) open();
