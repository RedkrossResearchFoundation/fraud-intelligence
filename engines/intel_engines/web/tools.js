// The page where tools are attached, people get their keys, and the log is read.
import { $, h, clear, put, get, post, lines, many, link, when, top, may, spell, pace } from './kit.js';

let state = null, data = null, pick = 'all';
const say = t => { $('say').textContent = t; };
const guard = fn => async (...a) => { try { await fn(...a); } catch (e) { say(e.message); } };
const FIELD = { key: 'Key', base: 'Address', org: 'Organisation ID', chain: 'Chain number', model: 'Model', more: 'Analyzers' };

function card(t) {
  const can = data.can, inputs = {}, out = h('p', { class: 'hint', role: 'status' });
  const on = t.ready || !t.runs && !t.ai && t.has_key;      // a holder of a shared key asks nothing itself, it counts as attached once its key is kept
  const status = on ? (t.has_key ? `Attached${t.hint ? `, the key ${t.hint}` : ''}` : t.free ? 'Ready, needs no key' : 'Attached') : t.shares ? `Uses the key of ${data.tools.find(x => x.id === t.shares)?.name || t.shares}` : t.off ? 'Switched off' : 'Not attached';
  const fields = t.shares ? [] : t.fields.filter(f => f !== 'wait');
  const form = can && h('form', { class: 'toolform', onsubmit: guard(async ev => {
    ev.preventDefault();
    const f = Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, el.value.trim()]).filter(([, v]) => v));
    const body = { id: t.id, fields: f };
    if (limit) body.limit = limit.value; if (role) body.role = role.value; if (off) body.off = !off.checked; if (yes && data.owner) body.outside_yes = yes.checked;
    data = await post('/api/tools/attach', body); say(`${t.name} is kept.`); draw();
  }) });
  for (const f of fields) {
    inputs[f] = h('input', { type: f === 'key' ? 'password' : 'text', autocomplete: 'off', 'aria-label': `${FIELD[f]} of ${t.name}`, placeholder: f === 'key' && t.has_key ? 'A key is kept. Type a new one to replace it' : f === 'base' ? (t.id === 'zap' ? 'http://127.0.0.1:8080' : t.id === 'lmstudio' ? 'http://127.0.0.1:1234/v1' : 'https://') : FIELD[f], value: f !== 'key' ? t.shown[f] || '' : null, list: f === 'model' ? `models-${t.id}` : null });
  }
  const limit = can && t.runs && !t.shares ? h('input', { type: 'number', min: '1', max: '100000', value: String(t.limit), 'aria-label': `Questions a day for ${t.name}` }) : null;
  const role = can && t.runs && !t.shares ? h('select', { 'aria-label': `Who may use ${t.name}` }, data.roles.filter(r => r !== 'viewer').map(r => h('option', { value: r, selected: r === t.role }, `${r} and above`))) : null;
  const off = can && t.runs && !t.shares ? h('input', { type: 'checkbox', checked: !t.off }) : null;
  const yes = t.ai && !t.local ? h('input', { type: 'checkbox', checked: t.outside_yes, disabled: !data.owner }) : null;
  if (form) put(form,
    fields.length ? h('div', { class: 'grid2' }, fields.map(f => h('div', { class: 'field' }, h('label', {}, FIELD[f]), inputs[f], f === 'model' && h('datalist', { id: `models-${t.id}` })))) : null,
    limit && h('div', { class: 'grid2' }, h('div', { class: 'field' }, h('label', {}, `Questions a day (${t.used} used today)`), limit), h('div', { class: 'field' }, h('label', {}, 'Who may ask it'), role)),
    off && h('label', { class: 'check' }, off, h('span', {}, 'Switched on')),
    yes && h('label', { class: 'check' }, yes, h('span', {}, `Allow the text of a case to go to ${t.name}. Codes, passwords and card numbers are taken out first. Only the owner can tick this`)),
    h('div', { class: 'row' },
      h('button', { class: 'btn small primary', type: 'submit' }, 'Keep'),
      (t.runs || t.ai || t.id === 'abusech') && h('button', { class: 'btn small', type: 'button', onclick: guard(async () => { out.textContent = 'Asking.'; const r = await post('/api/tools/test', { id: t.id }); out.textContent = `${r.say} It took ${spell(r.ms)}.`; out.className = r.ok ? 'hint yes' : 'hint no'; guard(status)(); }) }, 'Try it'),
      t.ai && inputs.model && h('button', { class: 'btn small line', type: 'button', onclick: guard(async () => { const r = await get(`/api/tools/models?id=${encodeURIComponent(t.id)}`); clear(form.querySelector('datalist')).append(...r.models.map(m => h('option', { value: m }))); out.textContent = r.models.length ? `${many(r.models.length, 'model')} offered. Click into the field to choose.` : 'It offers no list. Write the name by hand.'; }) }, 'Show its models'),
      t.ai && h('button', { class: 'btn small line', type: 'button', disabled: !t.ready || data.use_ai === t.id, onclick: guard(async () => { data = await post('/api/tools/ai', { id: t.id }); say(`${t.name} now checks the findings.`); draw(); }) }, data.use_ai === t.id ? 'In use for the checks' : 'Use it for the checks'),
      (t.has_key || t.custom || Object.keys(t.shown).length > 0) && !t.shares && h('button', { class: 'btn small danger', type: 'button', onclick: guard(async ev => { const b = ev.currentTarget; if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Really remove?'; return; } data = await post('/api/tools/detach', { id: t.id }); say(`${t.name} was removed.`); draw(); }) }, 'Remove')),
    out);
  return h('details', { class: `tool${on ? ' on' : ''}`, id: `t-${t.id}` },
    h('summary', {}, h('b', {}, t.name), h('span', { class: `st ${on ? 'l0' : ''}` }, status)),
    h('div', { class: 'in' }, h('p', {}, t.about),
      t.kinds.length > 0 && h('p', { class: 'small' }, `Asked about: ${t.kinds.join(', ')}.`, t.staff.length ? ` Used by ${t.staff.join(', ')}.` : ''),
      t.note && h('p', { class: 'small' }, t.note),
      h('p', { class: 'small' }, t.plan, !t.ai ? ` ${t.checked_say}` : ''),
      t.test && h('p', { class: `small ${t.test.ok ? 'yes' : 'no'}` }, `Last test on ${when(t.test.at)}: ${t.test.ok ? `it answered in ${spell(t.test.ms)}` : t.test.say}.`),
      t.own_only && h('p', { class: 'note warn' }, 'Works only on the sites in your list of own systems.'),
      h('p', { class: 'small' }, link(t.get_key) && h('a', { href: link(t.get_key), target: '_blank', rel: 'noopener noreferrer' }, 'Where to get a key'), link(t.get_key) && link(t.docs) ? ' · ' : '', link(t.docs) && h('a', { href: link(t.docs), target: '_blank', rel: 'noopener noreferrer' }, 'Its documents'), t.env ? ` · The key may also stand in .env.local as ${t.env}` : ''),
      form || h('p', { class: 'hint' }, 'Only a lead or the owner can attach or change tools.')));
}

function draw() {
  const q = $('find').value.trim().toLowerCase(), fits = t => (!q || `${t.name} ${t.about} ${t.kinds.join(' ')}`.toLowerCase().includes(q)) && (pick === 'all' || pick === 'on' && t.ready || pick === 'free' && t.free || pick === 'off' && !t.ready && !(t.has_key && !t.runs));
  const groups = new Map();
  for (const t of data.tools) if (!t.ai && fits(t)) groups.set(t.group, [...(groups.get(t.group) || []), t]);
  clear($('groups')).append(...[...groups].map(([g, ts]) => h('div', { class: 'toolgroup' }, h('h3', {}, g), ts.map(card))), groups.size ? '' : h('p', { class: 'hint' }, 'No tool fits.'));
  clear($('ais')).append(h('p', { class: 'small' }, data.use_ai ? `In use for the checks: ${data.tools.find(t => t.id === data.use_ai)?.name}. ` : 'In use for the checks: the free model on this computer, if one is found. ', data.use_ai && data.can ? h('button', { class: 'linky', type: 'button', onclick: guard(async () => { data = await post('/api/tools/ai', { id: '' }); draw(); }) }, 'Go back to the free model on this computer') : ''), ...data.tools.filter(t => t.ai).map(card));
  clear($('beside')).append(...data.beside.map(b => h('li', {}, h('b', {}, `${b.name}: `), b.how)));
  $('hosts').value = data.own.join('\n'); $('hosts').disabled = $('savehosts').disabled = !data.can;
  $('custom').hidden = !data.can;
  const n = data.tools.filter(t => t.runs && t.ready).length;
  queue();
  clear($('show')).append(...[['all', `All ${data.tools.filter(t => !t.ai).length}`], ['on', `Usable now (${n})`], ['free', 'Need no key'], ['off', 'Not attached']].map(([v, t]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(v === pick), onclick: () => { pick = v; draw(); } }, t)));
}

// ---- Status: what works now, how fast this computer is, what was done lately ----
async function status() {
  const st = await get('/api/status'), t = st.tools, last = st.runs.last[0];
  const tile = (label, value, note, cls = '') => h('div', { class: cls }, h('dt', {}, label), h('dd', {}, value), note && h('small', {}, note));
  put($('tiles'),
    tile('AI employees', String(st.employees), `Version ${st.version}, Python ${st.python}`),
    tile('AI for the checks', st.ai.ready ? st.ai.model : 'By code only', st.ai.ready ? `${st.ai.where}${st.ai_outside ? '. Case text leaves this computer' : ''}` : st.ai.why, st.ai.ready ? 'l0' : ''),
    tile('Tools usable now', `${t.usable} of ${t.of}`, `${t.free} need no key, ${t.with_key} with your key, ${t.need_key} wait for a key`, t.usable ? 'l0' : ''),
    tile('Last tests', t.tested ? `${t.answered} of ${t.tested} answered` : 'Not tested yet', t.tested ? (t.failed.length ? `${many(t.failed.length, 'tool')} did not answer` : 'Every tested tool answered') : 'Press "Test everything now"', t.failed.length ? 'l2' : t.tested ? 'l0' : ''),
    tile('Questions to tools today', String(t.used_today), 'Each tool has its own limit'),
    tile('Cases kept', String(st.runs.kept), last ? `The last one took ${spell(last.seconds * 1000)}` : 'None was run yet'),
    tile('Boards kept', String(st.boards), st.people === null ? '' : `${many(st.people, 'person', 'people')} besides the owner${st.sign_in ? ', sign-in is on' : ''}`));
  put($('failed'), t.failed.length > 0 && h('ul', { class: 'checks' }, t.failed.map(x => h('li', { class: 'no' }, h('a', { href: `#t-${x.id}`, onclick: () => { const el = document.getElementById(`t-${x.id}`); if (el) el.open = true; } }, x.name), h('span', { class: 'grow' }, x.say), h('small', {}, when(x.at))))),
    st.missing.length > 0 && h('p', { class: 'small' }, `Python packages that are not installed: ${st.missing.join(', ')}. The employees that need them say so in a report.`),
    st.data && h('p', { class: 'small' }, `Reports, boards, keys and the log are kept in ${st.data}.`));
  const MODE = Object.fromEntries(state.modes.map(m => [m.name, m.say.split(':')[0]]));
  put($('speed'),
    st.runs.typical.length ? h('div', { class: 'scroll' }, h('table', { class: 'keys' }, h('thead', {}, h('tr', {}, ['How deep', 'AI check', 'Usual time', 'Fastest and slowest', 'Learned from'].map(x => h('th', { scope: 'col' }, x)))),
      h('tbody', {}, st.runs.typical.map(x => h('tr', {}, h('td', {}, MODE[x.mode] || x.mode), h('td', {}, x.ai ? 'with AI' : 'by code only'), h('td', {}, `about ${spell(x.seconds * 1000, true)}`), h('td', {}, x.runs > 1 ? `${spell(x.fastest * 1000)} to ${spell(x.slowest * 1000)}` : ''), h('td', {}, many(x.runs, 'run')))))))
      : h('p', { class: 'hint' }, 'No case was run and kept yet, so there is nothing to learn from. By code alone a case takes seconds. With a model on this computer it can take some minutes, because the model reads each important finding.'),
    st.runs.last.length > 0 && h('div', { class: 'scroll' }, h('table', { class: 'keys' }, h('thead', {}, h('tr', {}, ['Last cases', 'How deep', 'Employees', 'Findings', 'Questions to tools', 'Took'].map(x => h('th', { scope: 'col' }, x)))),
      h('tbody', {}, st.runs.last.map(x => h('tr', {}, h('td', {}, h('a', { href: `/#run=${x.id}` }, `${when(x.made)}${x.title || x.ref ? `, ${x.title || x.ref}` : ''}`)), h('td', {}, `${MODE[x.mode] || x.mode}${x.ai ? ', with AI' : ''}${x.live ? ', public sources' : ''}`), h('td', {}, String(x.employees)), h('td', {}, String(x.findings)), h('td', {}, String(x.tools)), h('td', {}, spell(x.seconds * 1000))))))));
}

// Runs a list of tests that arrives line by line, with a bar, a clock and one line for each tool.
async function follow(path, body, { sayEl, clockEl, list, bar }) {
  const tick = pace(clockEl); let end = null;
  clear(list); if (bar) { bar.hidden = false; bar.value = 0; }
  try {
    await lines(path, body, m => {
      if (m.type === 'attached') list.append(h('li', { class: 'yes' }, h('b', {}, m.tools.length ? `Attached: ${m.tools.map(t => t.name).join(', ')}.` : 'Nothing was attached.'), m.left_out ? h('span', { class: 'grow' }, ` ${many(m.left_out, 'key')} left out.`) : ''));
      else if (m.type === 'plan') { if (bar) bar.max = Math.max(m.of, 1); sayEl.textContent = m.of ? `Testing ${many(m.of, 'tool')}.${m.usual_ms ? ` Last time this took about ${spell(m.usual_ms, true)}.` : ''}` : 'There is no tool to test.'; }
      else if (m.type === 'check') { if (bar) bar.value = m.done; tick.step('check', m.done, m.of); sayEl.textContent = `${m.done} of ${m.of}: ${m.name}`; list.append(h('li', { class: m.ok ? 'yes' : 'no' }, h('b', {}, m.name), h('span', { class: 'grow' }, m.ok ? 'answered' : m.say), h('small', {}, spell(m.ms)))); }
      else if (m.type === 'done') end = m;
    });
  } finally { tick.stop(); if (bar) bar.hidden = true; }
  if (end) { sayEl.textContent = end.ok + end.failed ? `${end.ok} answered, ${end.failed} did not. It took ${spell(end.ms)}.` : sayEl.textContent; data = end.state; draw(); }
  await status(); guard(log)();
  return end;
}

// ---- Keys from any text ----
let foundText = '';
function showFound(r) {
  foundText = $('keys').value;
  if (!r.found.length) { clear($('found')); $('keyssay').textContent = 'No key was found in this text. A key is a long row of letters and digits; the name of its tool should stand before it or on the line above.'; return; }
  const rows = r.found.map(f => {
    const ids = [...new Set([f.tool, ...f.options.map(o => o.id)].filter(Boolean))], name = id => r.choices.find(c => c.id === id)?.name || data.tools.find(t => t.id === id)?.name || id;
    const sel = h('select', { 'aria-label': `Tool for the key that ${f.hint}`, 'data-n': String(f.n) }, h('option', { value: '' }, f.tool ? 'Do not use' : 'Choose its tool, or leave it out'),
      ids.map(id => h('option', { value: id, selected: id === f.tool }, name(id))), r.choices.filter(c => !ids.includes(c.id)).length > 0 && h('optgroup', { label: 'Another tool' }, r.choices.filter(c => !ids.includes(c.id)).map(c => h('option', { value: c.id }, c.name))));
    return h('li', {}, h('span', { class: 'grow' }, h('b', {}, `A key that ${f.hint}`), h('small', {}, `${f.length} characters. ${f.why}${f.have ? ' It replaces the key that is kept now.' : ''}`)), sel);
  });
  const known = r.found.filter(f => f.tool).length;
  $('keyssay').textContent = `${many(r.found.length, 'key')} found, ${known} with a tool named.`;
  put($('found'), h('ul', { class: 'queue' }, rows), h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onclick: guard(async () => {
    const pick = Object.fromEntries([...$('found').querySelectorAll('select')].map(x => [x.dataset.n, x.value]));
    if (!Object.values(pick).some(Boolean)) { $('keyssay').textContent = 'Choose a tool for at least one key.'; return; }
    const list = h('ul', { class: 'checks' }); put($('found'), list);
    await follow('/api/tools/import', { text: foundText, dry: false, pick }, { sayEl: $('keyssay'), clockEl: $('keysclock'), list });
    $('keys').value = ''; foundText = '';
  }) }, 'Attach and test these'), h('button', { class: 'btn line', type: 'button', onclick: () => { clear($('found')); $('keyssay').textContent = ''; } }, 'Leave it')));
}
// The tools that still wait for a key, the easy ones first.
function queue() {
  const wait = data.tools.filter(t => !t.ready && !t.shares && t.fields.includes('key') && !t.custom && !(t.ai && t.local)).sort((a, b) => Number(/paid/.test(a.plan)) - Number(/paid/.test(b.plan)) || Number(a.ai) - Number(b.ai) || Number(a.fields.includes('base')) - Number(b.fields.includes('base')));
  $('queueh').textContent = wait.length ? `Still without a key (${wait.length})` : 'Every tool has its key';
  put($('queue'), wait.map(t => {
    const box = h('input', { type: 'password', autocomplete: 'off', placeholder: 'Paste its key', 'aria-label': `Key of ${t.name}` }), out = h('small', { role: 'status' });
    const hard = t.fields.includes('base') || t.fields.includes('org') || t.ai;
    return h('li', {}, h('span', { class: 'grow' }, h('b', {}, t.name), h('small', {}, `${t.plan}${t.kinds.length ? ` Knows about: ${t.kinds.join(', ')}.` : ''}`), out),
      link(t.get_key) && h('a', { class: 'btn small line', href: link(t.get_key), target: '_blank', rel: 'noopener noreferrer' }, 'Open its key page'),
      hard ? h('a', { class: 'btn small', href: `#t-${t.id}`, onclick: () => { const el = document.getElementById(`t-${t.id}`); if (el) el.open = true; } }, t.ai ? 'Needs a model name too: open its card' : t.fields.includes('base') ? 'Needs an address too: open its card' : 'Needs an organisation ID too: open its card')
        : data.can ? h('form', { class: 'inline', onsubmit: guard(async ev => {
          ev.preventDefault(); if (!box.value.trim()) return;
          out.textContent = 'Attaching and testing.';
          data = await post('/api/tools/attach', { id: t.id, fields: { key: box.value.trim() } }); box.value = '';
          const first = data.tools.find(x => x.runs && (x.id === t.id || x.shares === t.id)), r = first ? await post('/api/tools/test', { id: first.id }) : { ok: true, say: 'The key is kept.', ms: 0 };
          say(`${t.name}: ${r.ok ? 'it answered.' : r.say}${r.ms ? ` It took ${spell(r.ms)}.` : ''}`);
          data = await get('/api/tools'); draw(); guard(status)();
        }) }, box, h('button', { class: 'btn small primary', type: 'submit' }, 'Attach and test')) : null);
  }));
}

async function people() {
  if (!may(state, 'people')) { clear($('persons')).append(h('p', { class: 'hint' }, `You are signed in as ${state.me.name}, ${state.me.role}. Only the owner sees and changes the list of people.`)); return; }
  const d = await get('/api/people');
  clear($('roles')).append(h('div', { class: 'scroll' }, h('table', { class: 'keys' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Role'), h('th', { scope: 'col' }, 'May'))), h('tbody', {}, d.roles.map(r => h('tr', {}, h('td', {}, r.role), h('td', {}, r.rights.join('. ') + '.')))))));
  clear($('persons')).append(d.people.length ? h('ul', { class: 'past' }, d.people.map(p => h('li', {}, h('span', { class: 'grow' }, `${p.name}, ${p.role}${p.off ? ', switched off' : ''}. Added on ${when(p.made)} by ${p.by}.`),
    h('select', { 'aria-label': `Role of ${p.name}`, onchange: guard(async ev => { await post('/api/people/change', { id: p.id, role: ev.target.value }); say(`${p.name} is ${ev.target.value} now.`); people(); }) }, d.roles.filter(r => r.role !== 'owner').map(r => h('option', { value: r.role, selected: r.role === p.role }, r.role))),
    h('button', { class: 'btn small line', type: 'button', onclick: guard(async () => { await post('/api/people/change', { id: p.id, off: !p.off }); people(); }) }, p.off ? 'Switch on again' : 'Switch off')))) : h('p', { class: 'hint' }, 'Nobody was added yet. The owner of this computer works alone.'));
  $('addperson').hidden = false;
  clear($('p-role')).append(...d.roles.filter(r => r.role !== 'owner').map(r => h('option', { value: r.role, selected: r.role === 'investigator' }, r.role)));
}

async function log() {
  const d = await get('/api/log');
  const words = x => Object.entries(x.detail).filter(([, v]) => v !== null && v !== '' && !(Array.isArray(v) && !v.length)).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join('; ');
  clear($('logtable')).append(h('thead', {}, h('tr', {}, ['When', 'Who', 'What', 'Details'].map(t => h('th', { scope: 'col' }, t)))), h('tbody', {}, d.log.length ? d.log.map(x => h('tr', {}, h('td', {}, when(x.at)), h('td', {}, `${x.who}${x.role ? `, ${x.role}` : ''}`), h('td', {}, x.what), h('td', {}, words(x)))) : h('tr', {}, h('td', { colspan: '4' }, 'Nothing was logged yet.'))));
  if (!d.all) $('log').querySelector('.hint').textContent = 'You see your own entries. The owner sees all of them.';
}

function staff() {
  const tool = o => h('a', { href: `#t-${o.id}`, class: o.ready ? 'yes' : null, onclick: () => { const el = document.getElementById(`t-${o.id}`); if (el) el.open = true; } }, o.name);
  const person = e => h('li', {},
    h('b', {}, `${e.no}. ${e.code}`), e.also.length ? ` (also ${e.also.slice(0, 3).join(', ')})` : '', `. Own tools: ${e.tools.join(', ')}.`,
    e.outside.length ? [' From outside: ', e.outside.map((o, i) => [i ? ', ' : '', tool(o)]), '.'] : '',
    ` Never mixes up: ${e.never.join('; ')}.`);
  const team = t => h('div', { class: 'teamrow' }, h('b', {}, `${t.lead} (${t.name})`), h('ul', { class: 'plain' }, t.staff.map(person)));
  clear($('staff')).append(...state.staff.departments.map(d => h('details', { class: 'org' },
    h('summary', {}, `${d.name}: ${d.manager}, ${many(d.teams.reduce((a, t) => a + t.staff.length, 0), 'employee')}`),
    h('div', { class: 'in' }, h('p', { class: 'hint' }, d.mission), d.teams.map(team)))));
}

async function start() {
  try { state = await top('/tools'); data = await get('/api/tools'); } catch (e) { say(e.message); return; }
  clear($('c-kinds')).append(...state.kinds.filter(k => k.ask).map(k => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(['domain', 'ip', 'url'].includes(k.kind)), 'data-kind': k.kind, onclick: ev => ev.currentTarget.setAttribute('aria-pressed', String(ev.currentTarget.getAttribute('aria-pressed') !== 'true')) }, k.name)));
  draw(); staff(); guard(status)(); guard(people)(); guard(log)();
  if (!data.can) { $('checkall').disabled = true; $('keysform').hidden = true; }
  if (location.hash.startsWith('#t-')) { const el = document.getElementById(location.hash.slice(1)); if (el) { el.open = true; el.scrollIntoView({ block: 'center' }); } }
}

$('find').addEventListener('input', () => draw());
$('checkall').addEventListener('click', guard(async () => { const b = $('checkall'); b.disabled = true; try { await follow('/api/tools/check', {}, { sayEl: $('checksay'), clockEl: $('checkclock'), list: $('checks'), bar: $('checkbar') }); } finally { b.disabled = false; } }));
$('keysform').addEventListener('submit', guard(async ev => { ev.preventDefault(); const text = $('keys').value; if (!text.trim()) { $('keyssay').textContent = 'Paste some text first.'; return; } $('keyssay').textContent = 'Looking.'; showFound(await post('/api/tools/import', { text, dry: true })); }));
$('keysfile').addEventListener('change', guard(async ev => { const f = ev.target.files[0]; ev.target.value = ''; if (!f) return; if (f.size > 200000) { $('keyssay').textContent = 'This file is larger than 200 KB. Paste only the part with the keys.'; return; } $('keys').value = await f.text(); $('keysform').requestSubmit(); }));
$('custom').addEventListener('submit', guard(async ev => {
  ev.preventDefault();
  data = await post('/api/tools/custom', { name: $('c-name').value, base: $('c-base').value, path: $('c-path').value, key: $('c-key').value, auth: $('c-auth').value, auth_name: $('c-authname').value, kinds: [...$('c-kinds').querySelectorAll('[aria-pressed=true]')].map(b => b.dataset.kind) });
  ev.target.reset(); say('Your tool is attached. Try it on its card.'); draw(); guard(log)();
}));
$('savehosts').addEventListener('click', guard(async () => { data = await post('/api/tools/own', { hosts: $('hosts').value.split(/[\s,;]+/).filter(Boolean) }); say(`${many(data.own.length, 'site')} kept as your own.`); draw(); }));
$('addperson').addEventListener('submit', guard(async ev => {
  ev.preventDefault();
  const r = await post('/api/people', { name: $('p-name').value, role: $('p-role').value });
  const k = $('newkey'); k.hidden = false; clear(k).append(h('b', {}, `The key of ${$('p-name').value}: `), h('code', {}, r.key), '. It is shown only now. Hand it over in person.');
  $('p-name').value = ''; people(); guard(log)();
}));
start();
