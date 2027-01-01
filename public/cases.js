// Case desk page. Everything shown here was typed by a caseworker or told by a complainant,
// so it is always written as text, never as HTML.
import { $, h, clear, api, safeUrl, RISK_WORDS } from './ui.js';
import { UI } from './help-text.js';
import { explainBox } from './explain.js';

const STATUS_WORDS = { open: 'Open', reported: 'Reported', waiting: 'Waiting for a reply', closed: 'Closed' };
const CHANNEL_WORDS = { call: 'Phone call', sms: 'SMS', whatsapp: 'WhatsApp', telegram: 'Telegram', email: 'Email', social_media: 'Social media', website: 'Website', app: 'App', in_person: 'In person', other: 'Other or several' };
const KIND_WORDS = {
  phone: 'Phone numbers', upi: 'Payment IDs', account: 'Bank accounts', ifsc: 'IFSC codes', txn: 'Transaction references', link: 'Links',
  email: 'Email addresses', crypto: 'Crypto addresses', handle: 'Chat handles', amount: 'Amounts named', date: 'Dates named'
};

let token = '', options = null, offset = 0, current = null;
const error = $('error');
const say = message => { error.textContent = message; error.hidden = !message; if (message) error.scrollIntoView({ block: 'nearest' }); };
const call = (path, opts = {}) => api(path, { ...opts, token });
const when = iso => { try { return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }); } catch { return iso; } };
const rupees = n => (n === null || n === undefined ? '' : `₹${Number(n).toLocaleString('en-IN')}`);
const panel = (title, ...kids) => h('div', { class: 'panel' }, title ? h('h2', { text: title }) : null, ...kids);

// start.bat opens this page with the token after the # so the first visit is already signed in.
// The part after # is never sent to a server, and it is removed from the address bar at once.
const fromHash = /(?:^#|&)token=([^&]+)/.exec(location.hash);
if (fromHash) {
  try { token = decodeURIComponent(fromHash[1]); } catch { token = ''; }
  history.replaceState(null, '', location.pathname);
} else {
  try { token = sessionStorage.getItem('admin-token') || ''; } catch { /* storage is optional */ }
}

function lock(message = '') {
  token = '';
  try { sessionStorage.removeItem('admin-token'); } catch { /* storage is optional */ }
  $('app').hidden = true; $('login').hidden = false; $('token').value = '';
  say(message);
}

function show(view) {
  for (const v of ['list', 'new', 'case']) $(`view-${v}`).hidden = v !== view;
  say('');
}

function healthBadges(health) {
  const ai = health.ai || {};
  let aiText = 'AI off (rules only)', aiClass = 'off';
  if (ai.provider === 'ollama') {
    const name = String(ai.model || '').replace(/^ollama\//, '');
    if (ai.ready) { aiText = `Local AI ready: ${name}`; aiClass = 'on'; }
    else if (ai.reachable) { aiText = `Local AI: model ${name} not downloaded`; aiClass = 'medium'; }
    else { aiText = 'Local AI not running (rules only)'; aiClass = 'medium'; }
  } else if (ai.provider === 'gateway') { aiText = 'Hosted AI (not used for cases)'; aiClass = 'off'; }
  clear($('health')).append(
    h('span', { class: `badge ${health.features.database ? 'on' : 'off'}`, text: `Database ${health.features.database ? 'connected' : 'off'}` }), ' ',
    h('span', { class: `badge ${aiClass}`, text: aiText }), ' ',
    h('span', { class: 'badge', text: `${health.counts.techniques} techniques · ${health.counts.patterns} patterns` }));
}

async function open() {
  say('');
  try {
    const [health, first] = await Promise.all([api('/api/health'), call('/api/admin/cases?limit=1')]);
    options = first.options;
    try { sessionStorage.setItem('admin-token', token); } catch { /* storage is optional */ }
    healthBadges(health);
    clear($('filter')).append(h('option', { value: '', text: 'All cases' }), ...options.statuses.map(s => h('option', { value: s, text: STATUS_WORDS[s] || s })));
    clear($('n-channel')).append(...options.channels.map(c => h('option', { value: c, text: CHANNEL_WORDS[c] || c, selected: c === 'other' })));
    $('login').hidden = true; $('app').hidden = false;
    await route();
  } catch (err) {
    if (err.status === 401 || err.status === 429 || err.status === 503) lock(err.message); else say(err.message);
  }
}

// ---- List ----
function caseRow(c) {
  return h('article', { class: 'item' },
    h('div', { class: 'top' },
      h('span', { class: `badge ${c.level}`, text: RISK_WORDS[c.level] || 'Not scored' }),
      h('span', { class: 'ref', text: c.ref }),
      h('span', { text: `· ${STATUS_WORDS[c.status] || c.status}` }),
      h('span', { text: `· ${c.case_type_name}` }),
      c.amount_lost ? h('span', { text: `· ${rupees(c.amount_lost)}` }) : null,
      h('span', { text: `· ${when(c.created_at)}` })),
    h('p', { class: 'body' }, h('a', { href: `#case=${c.id}`, text: c.title })),
    c.top_pattern ? h('p', { class: 'kv' }, h('b', { text: 'Matches' }), c.top_pattern) : null);
}

async function loadList(fresh) {
  if (fresh) { offset = 0; clear($('list')); }
  const q = $('q').value.trim(), status = $('filter').value;
  const data = await call(`/api/admin/cases?limit=20&offset=${offset}${status ? `&status=${status}` : ''}${q ? `&q=${encodeURIComponent(q)}` : ''}`);
  const stat = (n, label) => h('div', { class: 'stat' }, h('b', { text: String(n) }), h('span', { text: label }));
  const by = data.by_status || {};
  clear($('stats')).append(...options.statuses.map(s => stat(by[s] || 0, STATUS_WORDS[s] || s)));
  $('list').append(...data.cases.map(caseRow));
  offset += data.cases.length;
  $('total').textContent = `${offset} of ${data.total}`;
  $('more').hidden = offset >= data.total;
  if (!data.total) $('list').append(h('p', { class: 'small', text: q || status ? 'No case matches that.' : 'No cases yet. Press "New case" to enter the first one.' }));
}

// ---- One case ----
async function patch(body, { redraw = true } = {}) {
  const data = await call('/api/admin/cases', { method: 'PATCH', body: { id: current.id, ...body } });
  current = data.case;
  if (redraw) { const y = window.scrollY; renderCase(current); window.scrollTo(0, y); }
  return current;
}

function checklist(title, hint, steps, c) {
  return panel(title, hint ? h('p', { class: 'small', text: hint }) : null, h('ul', { class: 'todo' }, steps.map(s => {
    const box = h('input', { type: 'checkbox', checked: c.checklist[s.id] === true });
    box.addEventListener('change', async () => {
      box.disabled = true;
      try { await patch({ checklist: { [s.id]: box.checked } }, { redraw: false }); updateProgress(); }
      catch (err) { box.checked = !box.checked; say(err.message); } finally { box.disabled = false; }
    });
    return h('li', {}, h('label', {}, box, h('span', { text: s.text })));
  })));
}

function updateProgress() {
  const bar = $('progress'), label = $('progress-label');
  if (!bar) return;
  bar.max = current.progress.total; bar.value = current.progress.done;
  label.textContent = `${current.progress.done} of ${current.progress.total} steps done`;
}

// The browser's own append() writes the word "null" for an empty slot, so empty slots are dropped first.
const add = (el, ...kids) => el.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false));

function copyBox(title, value, hint) {
  const area = h('textarea', { class: 'draft', readonly: true, spellcheck: 'false', 'aria-label': title });
  area.value = value;
  const button = h('button', { class: 'btn small noprint', type: 'button', text: 'Copy' });
  button.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(area.value); } catch { area.focus(); area.select(); try { document.execCommand('copy'); } catch { /* the text stays selected for a manual copy */ } }
    button.textContent = 'Copied'; setTimeout(() => { button.textContent = 'Copy'; }, 1600);
  });
  // On paper the whole draft is printed, not just the part of the box that was on screen.
  return panel(title, h('p', { class: 'small noprint', text: hint }), area, h('pre', { class: 'printonly story', text: value }), h('div', { class: 'row' }, button));
}

function aiPanel(c) {
  const box = panel('Notes from the local AI');
  const n = c.ai_notes;
  if (n) {
    box.append(h('p', { class: 'note warn', text: `Written by ${n.model} on ${when(n.at)}. A model can be wrong: check every line against the write-up before using it.${n.dropped ? ` ${n.dropped} sentence${n.dropped === 1 ? ' was' : 's were'} removed because a figure in it is not in the write-up.` : ''}` }));
    if (n.summary) box.append(h('h3', { class: 'block', text: 'Summary' }), h('p', { text: n.summary }));
    if (n.timeline.length) box.append(h('h3', { class: 'block', text: 'Timeline' }), h('dl', { class: 'kvs' }, n.timeline.flatMap(t => [h('dt', { text: t.when }), h('dd', { text: t.what })])));
    if (n.questions.length) box.append(h('h3', { class: 'block', text: 'Still to ask' }), h('ul', { class: 'plain' }, n.questions.map(q => h('li', { text: q }))));
    if (n.patterns.length) box.append(h('p', { class: 'small block', text: `It also points to: ${n.patterns.map(p => p.name).join(', ')}.` }));
  }
  if (c.ai.ok) {
    const button = h('button', { class: 'btn small noprint', type: 'button', text: n ? 'Ask again' : 'Ask the local AI for a summary, timeline and questions' });
    button.addEventListener('click', async () => {
      button.disabled = true; button.textContent = 'Asking… this can take a minute or two on a laptop';
      try { await patch({ action: 'ai' }); } catch (err) { say(err.message); button.disabled = false; button.textContent = 'Try again'; }
    });
    box.append(h('div', { class: 'row' }, button), h('p', { class: 'small noprint', text: 'The model runs on this computer. The case text is not sent anywhere else.' }));
  } else if (!n) box.append(h('p', { class: 'small', text: c.ai.reason }));
  return box;
}

function detailsForm(c) {
  const who = c.complainant || {};
  const f = {
    title: h('input', { type: 'text', maxlength: '120', value: c.title, id: 'd-title' }),
    status: h('select', { id: 'd-status' }, options.statuses.map(s => h('option', { value: s, text: STATUS_WORDS[s] || s, selected: s === c.status }))),
    type: h('select', { id: 'd-type' }, Object.entries(options.types).map(([k, name]) => h('option', { value: k, text: name, selected: k === c.case_type }))),
    when: h('input', { type: 'text', maxlength: '80', value: c.incident_at || '', id: 'd-when' }),
    amount: h('input', { type: 'text', inputmode: 'decimal', maxlength: '20', value: c.amount_lost === null ? '' : String(c.amount_lost), id: 'd-amount' }),
    channel: h('select', { id: 'd-channel' }, options.channels.map(ch => h('option', { value: ch, text: CHANNEL_WORDS[ch] || ch, selected: ch === c.channel }))),
    name: h('input', { type: 'text', maxlength: '80', value: who.name || '', id: 'd-name', autocomplete: 'off' }),
    contact: h('input', { type: 'text', maxlength: '80', value: who.contact || '', id: 'd-contact', autocomplete: 'off' }),
    place: h('input', { type: 'text', maxlength: '80', value: who.place || '', id: 'd-place', autocomplete: 'off' })
  };
  const field = (label, input) => h('div', { class: 'field' }, h('label', { for: input.id, text: label }), input);
  const save = h('button', { class: 'btn small', type: 'submit', text: 'Save details' });
  const form = h('form', { class: 'panel noprint', novalidate: true },
    h('h2', { text: 'Case details' }),
    field('Title', f.title),
    h('div', { class: 'grid2' }, field('Status', f.status), field('Kind of case (this picks the checklist)', f.type)),
    h('div', { class: 'grid2' }, field('When it happened', f.when), field('Amount lost in rupees', f.amount)),
    h('div', { class: 'grid2' }, field('How the contact came', f.channel), field('Complainant name', f.name)),
    h('div', { class: 'grid2' }, field('How to reach them', f.contact), field('City and state', f.place)),
    c.amount_hint && c.amount_lost === null ? h('p', { class: 'hint', text: `The largest amount named in the write-up is ${rupees(c.amount_hint)}. Enter the real loss above if that is it.` }) : null,
    h('div', { class: 'row' }, save));
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    save.disabled = true;
    try {
      await patch({ title: f.title.value, status: f.status.value, case_type: f.type.value, incident_at: f.when.value, amount_lost: f.amount.value, channel: f.channel.value,
        complainant: { name: f.name.value, contact: f.contact.value, place: f.place.value } });
    } catch (err) { say(err.message); save.disabled = false; }
  });
  return form;
}

function writeUp(c) {
  const body = h('p', { class: 'story', text: c.narrative });
  const area = h('textarea', { class: 'tall', maxlength: '12000', 'aria-label': 'Corrected write-up', hidden: true });
  const edit = h('button', { class: 'btn small noprint', type: 'button', text: 'Correct the write-up' });
  const save = h('button', { class: 'btn small noprint', type: 'button', text: 'Save and check again', hidden: true });
  edit.addEventListener('click', () => { area.value = c.narrative; area.hidden = false; save.hidden = false; edit.hidden = true; body.hidden = true; area.focus(); });
  save.addEventListener('click', async () => {
    save.disabled = true;
    try { await patch({ narrative: area.value }); } catch (err) { say(err.message); save.disabled = false; }
  });
  return panel('What the complainant said', body, area,
    c.analysis.truncated ? h('p', { class: 'small', text: 'The rules read the first 4000 characters. Put the key facts first.' }) : null,
    h('div', { class: 'row' }, edit, save));
}

function notesPanel(c) {
  const input = h('textarea', { class: 'short', maxlength: '2000', placeholder: 'What was done, who was called, what they said, reference numbers given…', 'aria-label': 'New note' });
  const add = h('button', { class: 'btn small', type: 'button', text: 'Add note' });
  add.addEventListener('click', async () => {
    if (input.value.trim().length < 2) { input.focus(); return; }
    add.disabled = true;
    try { await patch({ note: input.value }); } catch (err) { say(err.message); add.disabled = false; }
  });
  return panel('Notes',
    c.notes.length ? h('ul', { class: 'log' }, c.notes.map(n => h('li', {}, h('b', { text: `${when(n.at)}${n.by ? `, ${n.by}` : ''}` }), h('span', { text: n.text })))) : h('p', { class: 'small', text: 'No notes yet.' }),
    h('div', { class: 'field noprint' }, input), h('div', { class: 'row noprint' }, add));
}

// One identifier with whose it is. The words around it decide first; the caseworker has the last word.
const ROLE_WORDS = { other: 'Other side\'s', complainant: 'Complainant\'s own', ignore: 'Not relevant' };
function whose(c, e) {
  const m = c.marks.find(x => x.kind === e.kind && x.value === e.value);
  if (!m) return h('li', {}, h('span', { class: 'id', text: e.shown }));
  const pick = h('select', { 'aria-label': `Whose is ${e.shown}` }, Object.entries(ROLE_WORDS).map(([k, t]) => h('option', { value: k, text: t, selected: k === m.role })));
  pick.addEventListener('change', async () => {
    pick.disabled = true;
    try { await call('/api/admin/intel', { method: 'POST', body: { action: 'role', case_id: c.id, kind: m.kind, value: m.value, role: pick.value } }); const y = window.scrollY; await openCase(c.id); window.scrollTo(0, y); }
    catch (err) { say(err.message); pick.disabled = false; pick.value = m.role; }
  });
  const go = h('button', { class: 'btn small noprint', type: 'button', text: 'Look up' });
  // Handed over in this tab's storage, so the identifier never sits in an address or in the browser history.
  go.addEventListener('click', () => { try { sessionStorage.setItem('intel-look', m.kind === 'account' ? `account ${m.value}` : m.kind === 'txn' ? `transaction id ${m.value}` : m.value); } catch { /* storage is optional */ } location.href = '/intel'; });
  return h('li', {}, h('span', { class: 'id', text: e.shown }), m.listed ? h('span', { class: `badge ${m.listed === 'confirmed' ? 'high' : m.listed === 'cleared' ? 'low' : 'medium'}`, text: { watch: 'On watch', confirmed: 'Confirmed', cleared: 'Cleared' }[m.listed], title: m.note || '' }) : null, h('span', { class: 'end' }, pick, go));
}

function renderCase(c) {
  const view = clear($('view-case'));
  const a = c.analysis, p = c.playbook;
  const level = a.risk ? a.risk.level : 'none';

  const del = h('button', { class: 'btn small danger', type: 'button', text: 'Delete case' });
  del.addEventListener('click', async () => {
    if (del.dataset.armed !== 'yes') { del.dataset.armed = 'yes'; del.textContent = 'Press again to delete for good'; return; }
    try { await call(`/api/admin/cases?id=${encodeURIComponent(c.id)}`, { method: 'DELETE' }); location.hash = ''; } catch (err) { say(err.message); }
  });
  const print = h('button', { class: 'btn small', type: 'button', text: 'Print or save as PDF' });
  print.addEventListener('click', () => window.print());

  add(view,
    h('div', { class: 'casehead' },
      h('h2', { text: c.title }),
      h('span', { class: 'ref', text: c.ref }),
      h('span', { class: `badge ${level}`, text: RISK_WORDS[level] }),
      h('span', { class: 'badge', text: STATUS_WORDS[c.status] || c.status }),
      h('span', { class: 'badge', text: c.case_type_name })),
    h('p', { class: 'small', text: `Opened ${when(c.created_at)}${c.updated_at ? ` · last change ${when(c.updated_at)}` : ''}${c.incident_at ? ` · happened ${c.incident_at}` : ''}${c.amount_lost ? ` · loss ${rupees(c.amount_lost)}` : ''}` }),
    h('div', { class: 'row' }, h('progress', { id: 'progress', max: String(c.progress.total), value: String(c.progress.done) }), h('span', { class: 'count', id: 'progress-label' }), h('span', { class: 'grow' }), h('span', { class: 'noprint' }, print), h('span', { class: 'noprint' }, del)));

  // Left: what to do. Right: what was said and found.
  const left = h('div', {}), right = h('div', {});
  add(left,
    h('p', { class: 'note', text: p.when }),
    checklist('First hour', 'Tick each step as it is done. Speed matters most for money.', p.first_hour, c),
    checklist('Evidence to collect', 'Ask for the original files where possible, not forwarded copies.', p.evidence, c),
    checklist('Ask the complainant', 'Facts the bank, the portal and the police will need.', p.ask, c),
    panel('Where to report', h('dl', { class: 'kvs' }, p.report_to.flatMap(r => {
      const url = r.url ? safeUrl(r.url) : null;
      return [h('dt', {}, url ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer', text: r.label }) : r.label), h('dd', { text: r.how })];
    }))),
    p.requests.length ? panel('What to ask for', h('dl', { class: 'kvs' }, p.requests.flatMap(r => [h('dt', { text: r.to }), h('dd', { text: r.what })]))) : null,
    panel('Do not', h('ul', { class: 'plain' }, p.avoid.map(x => h('li', { text: x })))),
    p.law.length || p.notes.length ? panel('Law and rules commonly applied',
      p.law.length ? h('dl', { class: 'kvs' }, p.law.flatMap(l => [h('dt', { text: l.section }), h('dd', { text: l.about })])) : null,
      p.notes.map(n => h('p', { class: 'small block', text: n })),
      h('p', { class: 'small block', text: p.disclaimer })) : null,
    copyBox('Draft complaint', c.drafts.complaint, 'Built only from this case record. Fill in what is in [square brackets], read it with the complainant, then paste it into the portal or print it for the police station.'),
    c.drafts.bank_letter ? copyBox('Draft letter to the bank', c.drafts.bank_letter, 'For an unauthorised transaction. Send it through the bank\'s official channel and keep the acknowledgement.') : null,
    c.drafts.hold_letter ? copyBox('Draft letter about the hold', c.drafts.hold_letter, 'For an account holder whose account was frozen. Fill the square brackets, attach the proof and keep the acknowledgement.') : null);

  add(right,
    h('div', { class: `verdict ${level} block` }, h('span', { class: 'tag', text: RISK_WORDS[level] }), h('span', { class: 'say', text: a.risk ? a.risk.summary : '' })),
    explainBox({ kind: 'case', ref: c.id }, { token: () => token, title: UI.explainCase }),
    writeUp(c));

  const care = c.notes.filter(n => /^IMPORTANT: this person/.test(n.text)).flatMap(n => n.text.match(/IMPORTANT: .*?(?=IMPORTANT:|Handed over)/g) || []);
  if (care.length) right.prepend(h('p', { class: 'note bad' }, h('b', { text: 'Before anything else: ' }), care.join(' ').replace(/IMPORTANT: t/g, 'T')));
  add(right, h('div', { class: 'note' }, h('b', { text: 'Agent: ' }), 'it reads the case, the files and the phone check, follows the money and prepares the drafts. ', h('a', { href: `/agent#case=${c.id}`, text: 'Let the agent work on this case' })));
  if (c.handover) {
    const words = h('textarea', { class: 'short', id: 'desk-message', maxlength: '1500' }); words.value = c.desk_message || '';
    add(right, panel('Message to the person', h('p', { class: 'small', text: `They handed this over from the help page on ${when(c.handover.at)}${c.handover.contact ? '' : ' and gave no contact'}. They read this message with their code. ${c.handover.seen_at ? `They last looked on ${when(c.handover.seen_at)}.` : 'They have not looked yet.'}` }), h('label', { class: 'small', for: 'desk-message', text: 'Write simply. Never ask for an OTP, PIN or card number.' }), words,
      h('div', { class: 'row' }, h('button', { class: 'btn small', type: 'button', text: 'Save the message', onclick: async e => { e.target.disabled = true; try { await call('/api/admin/agent', { method: 'POST', body: { action: 'message', case_id: c.id, text: words.value } }); e.target.textContent = 'Saved'; } catch (err) { say(err.message); } finally { e.target.disabled = false; } } }))));
  }
  if (c.scans?.length) add(right, h('div', { class: 'note' }, h('b', { text: 'Phone checks: ' }), c.scans.map((x, i) => [i ? ', ' : '', h('a', { href: `/forensics#s=${x.id}`, text: `${x.device}, ${x.ref}` }), ` (${['nothing found', 'worth knowing', 'fix today', 'act now'][x.level]})`]).flat()));
  if (c.network) add(right, h('p', { class: 'note warn' }, h('b', { text: `This case shares details with ${c.network.size - 1} other${c.network.size === 2 ? '' : 's'}. ` }), h('a', { href: `/intel#n=${c.network.id}`, text: 'See the network' })));
  const kinds = Object.keys(KIND_WORDS).filter(k => c.entities.some(e => e.kind === k));
  add(right, panel('Named in the case',
    kinds.length ? kinds.flatMap(k => [h('h3', { class: 'block', text: KIND_WORDS[k] }), (c.marks || []).some(m => m.kind === k)
      ? h('ul', { class: 'whose' }, c.entities.filter(e => e.kind === k).map(e => whose(c, e)))
      : h('div', { class: 'ids' }, c.entities.filter(e => e.kind === k).map(e => h('span', { class: 'id', text: k === 'amount' ? `${e.shown} (${rupees(e.value)})` : e.shown })))]) : h('p', { class: 'small', text: 'No numbers, payment IDs, links or references were found in the write-up. Ask the complainant for them.' }),
    h('p', { class: 'small block', text: 'Read from the write-up by pattern matching. Nothing here has been verified. Check each one against the complainant\'s own screenshots, and check whose it is: only the other side\'s identifiers are compared with other cases.' })));

  if (c.links.length) {
    add(right, panel('Other cases that name the same details', c.links.map(l => h('article', { class: 'item' },
      h('div', { class: 'top' }, h('span', { class: 'ref', text: l.ref }), h('span', { text: `· ${STATUS_WORDS[l.status] || l.status}` }), h('span', { text: `· ${when(l.created_at)}` })),
      h('p', { class: 'body' }, h('a', { href: `#case=${l.id}`, text: l.title })),
      h('p', { class: 'kv' }, h('b', { text: 'Shared' }), l.shared.map(s => s.value).join(', ')))),
      h('p', { class: 'small block', text: 'The same number or account in two complaints is worth telling the police about. It does not prove who is behind it.' })));
  }

  add(right, notesPanel(c));
  if (a.red_flags && a.red_flags.length) add(right, panel('Warning signs the rules found', h('ul', { class: 'flags' }, a.red_flags.map(f => h('li', {}, f.label, f.evidence ? h('q', { text: f.evidence }) : null)))));
  add(right, aiPanel(c), detailsForm(c));
  add(view, h('div', { class: 'cols' }, left, right));

  if (c.solving && c.solving.length) {
    view.append(panel('How to solve this', h('ul', { class: 'plain' }, c.solving.map(s => h('li', {},
      h('a', { href: s.page, target: '_blank', rel: 'noopener', text: s.title }), ` · First move: ${s.first_move}`))),
      h('p', { class: 'small block', text: 'Each plan opens in a new tab with the data to pull, the tests to run and the time limits for reporting.' })));
  }
  // Below both columns: a real case of the same kind, then where this case sits in the matrix.
  if (c.similar && c.similar.length) {
    view.append(panel('How a real case like this was handled', h('div', { class: 'cards' }, c.similar.map(s => h('div', { class: 'card' },
      h('div', { class: 'meta', text: `${s.relation === 'direct' ? 'Same kind of case' : 'Closest case'} · ${s.year} · ${s.status_name}` }),
      h('h4', {}, h('a', { href: `/studies#${s.key}`, target: '_blank', rel: 'noopener', text: s.title })),
      s.noticed ? h('p', {}, h('b', { text: 'How it came out: ' }), s.noticed) : null,
      h('ol', { class: 'plain' }, s.investigation.map(x => h('li', { text: x }))),
      h('p', {}, h('b', { text: 'Result: ' }), s.result),
      h('p', {}, h('b', { text: 'Lesson: ' }), s.lesson)))),
      h('p', { class: 'small block', text: 'A published case, shown for method. It says nothing about who is behind this complaint.' })));
  }
  if (a.patterns && a.patterns.length) {
    view.append(panel('How this kind of crime runs', a.patterns.map(pt => h('div', { class: 'card' },
      h('div', { class: 'meta', text: `Attack pattern · ${pt.crime_name}` }), h('h4', { text: pt.name }), h('p', { text: pt.description }),
      h('div', { class: 'chain' }, pt.steps.map(s => h('a', { href: `/#${s.id}`, target: '_blank', rel: 'noopener', title: s.tactic_name }, h('b', { text: s.id }), ` ${s.name}`)))))));
  }
  if (a.techniques && a.techniques.length) {
    view.append(panel('Closest techniques in the matrix', h('div', { class: 'cards' }, a.techniques.map(t => h('div', { class: 'card' },
      h('div', { class: 'meta', text: `${t.id} · ${t.tactic_name}` }), h('h4', {}, h('a', { href: `/#${t.id}`, target: '_blank', rel: 'noopener', text: t.name })),
      h('dl', {}, t.detection ? [h('dt', { text: 'How it shows' }), h('dd', { text: t.detection })] : null, t.mitigation ? [h('dt', { text: 'What stops it' }), h('dd', { text: t.mitigation })] : null, t.law ? [h('dt', { text: 'Indian law' }), h('dd', { text: t.law })] : null))))));
  }
  updateProgress();
}

async function openCase(id) {
  const data = await call(`/api/admin/cases?id=${encodeURIComponent(id)}`);
  current = data.case;
  renderCase(current);
  show('case');
  window.scrollTo(0, 0);
}

// The part after # says what is on screen, so the back button and a page reload both work.
async function route() {
  if (!token) return;
  const m = /^#case=([0-9a-f-]{36})$/i.exec(location.hash);
  try {
    if (m) await openCase(m[1]);
    else if (location.hash === '#new') { show('new'); $('n-narrative').focus(); }
    else { show('list'); await loadList(true); }
  } catch (err) {
    if (err.status === 401 || err.status === 429) lock(err.message);
    else { show('list'); say(err.message); loadList(true).catch(() => {}); }
  }
}

window.addEventListener('hashchange', route);
$('go-new').addEventListener('click', () => { location.hash = 'new'; });
$('go-list').addEventListener('click', () => { if (location.hash) location.hash = ''; else route(); });
$('logout').addEventListener('click', () => lock());
$('login').addEventListener('submit', (event) => { event.preventDefault(); token = $('token').value.trim(); if (token) open(); else say('Enter the admin token.'); });
$('search').addEventListener('submit', (event) => { event.preventDefault(); loadList(true).catch(err => say(err.message)); });
$('filter').addEventListener('change', () => loadList(true).catch(err => say(err.message)));
$('more').addEventListener('click', () => loadList(false).catch(err => say(err.message)));
$('n-narrative').addEventListener('input', () => { $('n-count').textContent = `${$('n-narrative').value.length} / 12000`; });
$('new-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  say('');
  const save = $('n-save');
  save.disabled = true; save.textContent = 'Checking…';
  try {
    const data = await call('/api/admin/cases', { method: 'POST', body: {
      narrative: $('n-narrative').value, title: $('n-title').value, incident_at: $('n-when').value, channel: $('n-channel').value, amount_lost: $('n-amount').value,
      complainant: { name: $('n-name').value, contact: $('n-contact').value, place: $('n-place').value }
    } });
    for (const id of ['n-narrative', 'n-title', 'n-when', 'n-amount', 'n-name', 'n-contact', 'n-place']) $(id).value = '';
    $('n-count').textContent = '0 / 12000';
    current = data.case;
    renderCase(current); show('case'); window.scrollTo(0, 0);
    history.replaceState(null, '', `#case=${current.id}`);
  } catch (err) { say(err.message); }
  finally { save.disabled = false; save.textContent = 'Open the case'; }
});
if (token) open();
