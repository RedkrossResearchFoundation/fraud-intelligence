// The agent desk. Stories, file names and app names come from strangers, so everything is written as text, never as HTML.
import { $, h, clear, api, safeUrl, clock, workName } from './ui.js';
import { enginesPanel } from './engines-view.js';

const view = $('view'), show = (...kids) => { clear(view).append(...kids.flat(9).filter(Boolean)); };
let token = '', me = null, busy = null;
const when = iso => { try { return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }); } catch { return iso || ''; } };
const at = s => { if (!s) return 'not known'; const [d, t] = s.split('T'); return `${new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}${t ? `, ${t.slice(0, 5)}` : ''}`; };
const rupees = n => `₹${Number(n).toLocaleString('en-IN')}`, plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;
const say = m => { $('error').textContent = m; $('error').hidden = !m; if (m) { $('done').hidden = true; $('error').scrollIntoView({ block: 'nearest' }); } }, done = m => { $('done').textContent = m; $('done').hidden = !m; };
const call = (path, opts = {}) => api(path, { ...opts, token }), post = (path, body) => call(path, { method: 'POST', body }), AG = '/api/admin/agent', EV = '/api/admin/evidence';
const can = role => ({ viewer: 1, investigator: 2, lead: 3 }[me?.role] || 0) >= { viewer: 1, investigator: 2, lead: 3 }[role];
const btn = (text, fn, cls = 'btn small') => { const b = h('button', { class: cls, type: 'button', text }); b.addEventListener('click', () => run(fn, b)); return b; };
const more = (title, ...kids) => h('details', { class: 'facts' }, h('summary', { text: title }), ...kids);
const copyButton = (get, label = 'Copy') => { const b = h('button', { class: 'btn small line', type: 'button', text: label }); b.addEventListener('click', async () => { try { await navigator.clipboard.writeText(get()); b.textContent = 'Copied'; } catch { b.textContent = 'Copying is not allowed here'; } setTimeout(() => { b.textContent = label; }, 2500); }); return b; };
const empty = text => h('p', { class: 'small', text });
async function run(fn, button) { say(''); if (button) button.disabled = true; try { await fn(); } catch (err) { if (err.status === 401 || (err.status === 429 && !me)) lock(err.message); else if (err.name !== 'AbortError') say(err.message); } finally { if (button) button.disabled = false; } }

// Work that reports as it goes: one JSON object per line.
async function follow(body, onLine) {
  busy = new AbortController();
  const done = clock(workName('POST', AG, body)); let ok = false;
  try {
    const res = await fetch(AG, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body), signal: busy.signal });
    if (!res.ok || !(res.headers.get('content-type') || '').includes('ndjson')) { const e = new Error((await res.json().catch(() => ({}))).error || `The request failed (${res.status}).`); e.status = res.status; throw e; }
    const reader = res.body.getReader(), decoder = new TextDecoder(); let held = '', last = null;
    for (;;) { const { value, done: end } = await reader.read(); held += end ? decoder.decode() : decoder.decode(value, { stream: true }); const parts = held.split('\n'); held = end ? '' : parts.pop(); for (const p of parts) if (p.trim()) { last = JSON.parse(p); if (last.type === 'error') throw new Error(last.error); onLine(last); } if (end) { ok = true; return last; } }
  } finally { busy = null; done(ok); }
}

// ---- Signing in, the same way as the other desks ----
const fromHash = /(?:^#|&)token=([^&]+)/.exec(location.hash);
if (fromHash) { try { token = decodeURIComponent(fromHash[1]); } catch { token = ''; } history.replaceState(null, '', location.pathname); } else { try { token = sessionStorage.getItem('admin-token') || ''; } catch { /* storage is optional */ } }
function lock(message = '') { token = ''; me = null; busy?.abort(); try { sessionStorage.removeItem('admin-token'); } catch { /* storage is optional */ } $('app').hidden = true; $('login').hidden = false; $('token').value = ''; clear(view); say(message); }
async function open() {
  say('');
  try { const r = await call('/api/admin/people'); me = r.me; try { sessionStorage.setItem('admin-token', token); } catch { /* storage is optional */ } $('who').textContent = me.name; $('tab-people').hidden = !can('lead'); $('login').hidden = true; $('app').hidden = false; await route(); }
  catch (err) { if ([401, 403, 429, 503].includes(err.status)) lock(err.message); else say(err.message); }
}
async function countYes() { try { const n = (await call(`${AG}?view=proposals`)).proposals.length; $('tab-yes').textContent = n ? `Waiting for a yes (${n})` : 'Waiting for a yes'; } catch { /* the tab still works */ } }

// ---- Today ----
const caseLink = c => h('a', { href: `#case=${c.case_id || c.id}`, text: c.ref });
async function today(fresh = false) {
  const { brief: b, text, model } = fresh ? { ...(await post(AG, { action: 'brief' })), model: (await call(`${AG}?view=today`)).model } : await call(`${AG}?view=today`);
  const block = (title, list, none) => h('div', { class: 'block' }, h('h2', { text: title }), list.length ? h('ul', { class: 'found' }, list) : empty(none));
  show(h('div', { class: 'casehead' }, h('h2', { text: `Brief of ${at(b.day)}` }), h('div', { class: 'row noprint' }, btn('Make it new', () => today(true)), copyButton(() => text, 'Copy as text'))),
    h('ul', { class: 'lines' }, b.lines.map(l => h('li', { class: /danger or feel hopeless/.test(l) ? 'high' : null, text: l }))),
    h('div', { class: 'duo2' }, h('div', {},
      b.handed.length ? block('People waiting for a human', b.handed.map(c => h('li', { class: c.care ? 'high' : 'medium' }, h('b', {}, caseLink(c), ` ${c.title}`), h('p', { class: 'small', text: `${c.care ? 'This person may feel hopeless or be in danger. Talk to them first. ' : ''}Since ${when(c.at)}` }))), '') : null,
      block('New reports from the public', b.reports.map(r => h('li', { class: { first: 'high', today: 'medium', later: 'low' }[r.level] }, h('b', { text: `${r.label}${r.pattern ? `: ${r.pattern}` : ''}` }), h('p', { text: r.text }), h('p', { class: 'small', text: `${when(r.at)}${r.why.length ? `. Because ${r.why.join(', ')}` : ''}.` }))), 'Nothing new.'), b.reports.length ? h('p', {}, h('a', { href: '/admin', text: 'Open the reports' })) : null),
      h('div', {}, block('Time limits', b.due.map(d => h('li', { class: d.late ? 'high' : 'medium' }, h('b', {}, caseLink(d), ` ${d.what}`), h('p', { class: 'small', text: `${d.late ? 'Was due' : 'Due'} ${at(d.by)}` }))), 'Nothing is close.'),
        block('Alerts', b.alerts.map(a => h('li', { class: a.type === 'watch' ? 'high' : 'medium' }, h('b', { text: a.title }), h('p', { class: 'small', text: a.text }))), 'No alerts.'), b.alerts.length ? h('p', {}, h('a', { href: '/intel', text: 'Open the Intelligence desk' })) : null,
        b.quiet.length ? block('Quiet for more than a week', b.quiet.map(c => h('li', {}, h('b', {}, caseLink(c), ` ${c.title}`), h('p', { class: 'small', text: `Nothing for ${plural(c.days, 'day')}` }))), '') : null)),
    h('p', { class: 'small', text: `Made ${when(b.made_at)} by counting and rules, without AI. ${modelLine(model)}` }));
}
const modelLine = m => (m.ready ? `The agent uses ${m.label}${m.local ? ', on this computer' : ''}.` : 'No AI model is ready for the agent, so it follows its fixed plan. That works, only with less wording of its own.');

// ---- Choosing a case ----
async function pick(q = '') {
  const r = await call(`/api/admin/cases?limit=30${q ? `&q=${encodeURIComponent(q)}` : ''}`), box = h('input', { type: 'search', id: 'q', value: q, placeholder: 'Number, name, payment ID or a word' }), form = h('form', { class: 'line-form', novalidate: true }, h('label', { for: 'q', text: 'Find a case' }), box, h('button', { class: 'btn', type: 'submit', text: 'Find' }));
  form.addEventListener('submit', e => { e.preventDefault(); run(() => pick(box.value.trim())); });
  show(h('h2', { class: 'block', text: 'Which case?' }), form, r.cases.length ? h('ul', { class: 'found' }, r.cases.map(c => h('li', { class: { high: 'high', medium: 'medium' }[c.level] || 'low' }, h('b', {}, h('a', { href: `#case=${c.id}`, text: c.title })), h('p', { class: 'small', text: `${c.ref}. ${c.case_type_name}. ${c.amount_lost ? `${rupees(c.amount_lost)}. ` : ''}${when(c.created_at)}` })))) : empty(q ? 'No case fits.' : 'There is no case yet.'), h('p', {}, h('a', { href: '/cases#new', text: 'Write down a new case' })));
}

// ---- One case: files, the work, the report ----
async function onCase(id) {
  const [{ case: c }, ev, past] = await Promise.all([call(`/api/admin/cases?id=${id}`), call(`${EV}?case=${id}`), call(`${AG}?view=runs&case=${id}`)]), stage = h('div', { id: 'stage' }), files = h('div', { class: 'panel' });
  drawFiles(files, c, ev);
  const goal = h('textarea', { id: 'goal', rows: '2', maxlength: '400', placeholder: 'For example: where did the money go, and were others hit?' }), choice = (name, value, label, hint, on) => { const i = h('input', { type: 'radio', name, value }); i.checked = on; return h('label', { class: 'check' }, i, h('span', {}, h('b', { text: label }), h('small', { text: hint }))); };
  const start = btn('Start', () => begin(), 'btn primary'), useAi = h('input', { type: 'checkbox', id: 'ai' }); useAi.checked = past.model.ready; useAi.disabled = !past.model.ready;
  async function begin(extra = {}) {
    const team = view.querySelector('input[name=team]:checked')?.value || 'team'; done('');
    const list = h('ol', { class: 'steps' }), now = h('p', { class: 'now', text: 'Starting' }), stop = h('button', { class: 'btn small danger', type: 'button', text: 'Stop', onclick: () => busy?.abort() }), box = h('div', { class: 'panel working' }, h('div', { class: 'headline' }, now, stop), list);
    clear(stage).append(box); box.scrollIntoView({ block: 'start' });
    try {
      const last = await follow({ action: 'run', case_id: id, goal: goal.value, team, ai: useAi.checked ? 'auto' : 'off', ...extra }, e => {
        if (e.type === 'start') now.textContent = e.model ? `Working with ${e.model}` : 'Working by the fixed plan, without AI';
        if (e.type === 'start' && e.note) list.append(h('li', { class: 'says', text: e.note }));
        if (e.type === 'agent') { list.append(h('li', { class: 'agent' }, h('b', { text: e.name }), h('span', { text: e.job }))); now.textContent = `${e.name} is working`; }
        if (e.type === 'step') { const li = stepItem(e); list.append(li); li.scrollIntoView({ block: 'nearest' }); }
        if (e.type === 'note') list.append(h('li', { class: 'says', text: e.text }));
      });
      if (last?.type === 'done') { clear(stage).append(report(last.run, c)); stage.scrollIntoView({ block: 'start' }); countYes(); } else done('Stopped. The steps so far are kept under "Past runs".');
    } catch (err) { if (err.name === 'AbortError') { now.textContent = 'Stopped'; stop.remove(); done('Stopped. The steps so far are kept under "Past runs".'); } else throw err; }
  }
  const last = past.runs.find(r => r.status === 'done');
  show(h('div', { class: 'casehead' }, h('h2', { text: c.title }), h('p', { class: 'small' }, `${c.ref}. ${c.case_type_name}. ${c.amount_lost ? `Stated loss ${rupees(c.amount_lost)}. ` : ''}`, h('a', { href: `/cases#case=${c.id}`, text: 'Open it on the case desk' }))),
    h('div', { class: 'duo2 noprint' }, files, h('div', { class: 'panel' }, h('h2', { text: 'Let the agent work' }), can('investigator') ? [h('label', { for: 'goal', text: 'What should it find out? You may leave this empty.' }), goal, h('div', { class: 'choices' }, choice('team', 'team', 'A team of agents', 'One each for the story, the files and phone, links to other cases, and the report. A checker reads it all at the end.', true), choice('team', 'one', 'One agent', 'Shorter. Good for a single question.', false)), h('label', { class: 'check' }, useAi, h('span', { text: past.model.ready ? `Let the AI choose the steps and word the summary (${past.model.label})` : 'Use AI. No model is ready; see "AI model" on the forensics desk.' })), h('div', { class: 'row' }, start)] : empty('Your role lets you read. Ask an investigator to start the agent.'), past.runs.length ? h('p', { class: 'small' }, `${plural(past.runs.length, 'run')} so far. `, past.runs.slice(0, 5).map((r, i) => [i ? ', ' : '', h('a', { href: `#run=${r.id}`, text: r.ref })])) : null)), stage, enginesPanel({ id, call, follow, can: can('investigator'), btn, more, AG }));
  if (last) { const { run: r } = await call(`${AG}?view=run&id=${last.id}`); stage.append(report(r, c)); }
}
const stepItem = s => h('li', { class: s.bad ? 'step bad' : 'step' }, h('p', {}, h('b', { text: s.about }), Object.values(s.args).filter(Boolean).length ? h('code', { text: Object.values(s.args).join(', ') }) : null, s.by === 'ai' ? h('span', { class: 'badge', text: 'chosen by the AI' }) : null), s.why ? h('p', { class: 'small', text: `Why: ${s.why}` }) : null, h('p', { text: s.say }), s.facts.length ? more(plural(s.facts.length, 'new fact'), h('ul', { class: 'plainlist' }, s.facts.map(factLine))) : null);
const factLine = f => h('li', { id: `fact-${f.id}` }, h('b', { class: 'fid', text: f.id }), ' ', f.text, ' ', h('span', { class: 'src' }, 'From: ', safeUrl(f.href) || /^\//.test(f.href || '') ? h('a', { href: safeUrl(f.href) || f.href, text: f.source }) : f.source));

// ---- Files ----
const readAs64 = file => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(new Error('This file could not be opened.')); r.readAsDataURL(file); });
const size = n => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
function drawFiles(box, c, ev) {
  const input = h('input', { type: 'file', id: 'file', multiple: true, class: 'sr' }), state = h('p', { class: 'small', role: 'status' }), again = async () => drawFiles(box, c, await call(`${EV}?case=${c.id}`));
  async function add(list) {
    for (const f of list) {
      if (f.size > ev.max) { say(`${f.name} is larger than ${ev.max / 1048576} MB.`); continue; }
      state.textContent = `Reading ${f.name}`; const data = await readAs64(f); let password = '';
      for (;;) {
        const res = await fetch(EV, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'add', case_id: c.id, name: f.name, data, password }) }), r = await res.json().catch(() => ({}));
        if (res.ok) break; if (!r.password) { say(r.error || 'The file could not be added.'); break; }
        password = await askPassword(state, r.error); if (!password) break;
      }
    }
    state.textContent = ''; await again();
  }
  input.addEventListener('change', () => run(() => add([...input.files])));
  const drop = h('label', { class: 'drop', for: 'file' }, h('b', { text: 'Add files' }), h('span', { text: 'Bank statement (PDF, Excel, CSV), WhatsApp chat export, saved email, screenshot or anything else' }));
  for (const [n, f] of [['dragover', e => { e.preventDefault(); drop.classList.add('over'); }], ['dragleave', () => drop.classList.remove('over')], ['drop', e => { e.preventDefault(); drop.classList.remove('over'); run(() => add([...e.dataTransfer.files])); }]]) drop.addEventListener(n, f);
  clear(box).append(...[h('h2', { text: 'Files of this case' }), can('investigator') ? [input, drop] : null, state,
    ev.evidence.length ? h('ul', { class: 'files' }, ev.evidence.map(e => { const body = h('div'); return h('li', { class: e.read ? null : 'todo' }, h('div', { class: 'headline' }, h('div', {}, h('b', { text: `${e.ref} ${e.name}` }), h('p', { class: 'small', text: `${e.kind_name}, ${size(e.size)}. ${e.about ? `${e.about}. ` : ''}${e.note}` })), btn('Open', async () => { if (body.childNodes.length) { clear(body); return; } body.append(await fileView(e.id, again)); }, 'btn small line')), body); })) : empty('No files yet. Files stay in this site\'s own database and are kept exactly as they came.'),
    ev.log.length ? more('Who did what with the files', h('ul', { class: 'plainlist' }, ev.log.slice(0, 40).map(l => h('li', { text: `${when(l.at)}: ${l.ref || 'a removed file'} ${l.action} by ${l.who || 'not known'}` }))), h('div', { class: 'row' }, btn('Copy the whole log', async () => { const t = await (await fetch(`${EV}?case=${c.id}&log=text`, { headers: { authorization: `Bearer ${token}` } })).text(); await navigator.clipboard.writeText(t); done('The log is copied.'); }))) : null].flat().filter(Boolean));
}
const askPassword = (place, message) => new Promise(ok => { const i = h('input', { type: 'password', id: 'pdfpw', autocomplete: 'off' }), f = h('form', { class: 'line-form', novalidate: true }, h('label', { for: 'pdfpw', text: message }), i, h('button', { class: 'btn', type: 'submit', text: 'Open it' }), h('button', { class: 'btn line', type: 'button', text: 'Leave it out', onclick: () => { f.remove(); ok(''); } })); f.addEventListener('submit', e => { e.preventDefault(); const v = i.value; if (!v) return; f.remove(); ok(v); }); clear(place); place.after(f); i.focus(); });
async function blobOf(id) { const r = await fetch(`${EV}?id=${id}&file=1`, { headers: { authorization: `Bearer ${token}` } }); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'The file could not be opened.'); return r.blob(); }
async function fileView(id, again) {
  const { evidence: e } = await call(`${EV}?id=${id}`), f = e.facts, box = h('div', { class: 'fileview' }), text = h('textarea', { rows: '8', 'aria-label': 'What the file says' }); text.value = e.text;
  const parts = [];
  if (e.kind === 'picture') { const url = URL.createObjectURL(await blobOf(id)); parts.push(h('img', { src: url, alt: `Picture ${e.ref}`, class: 'shot' })); }
  if (f.type === 'statement') parts.push(more(`All ${f.txns.length} entries`, h('div', { class: 'scroll' }, h('table', { class: 'tx' }, h('thead', {}, h('tr', {}, ['Date', 'What the bank wrote', 'Out', 'In', 'Balance'].map(t => h('th', { text: t })))), h('tbody', {}, f.txns.slice(0, 500).map(t => h('tr', {}, h('td', { text: at(t.at) }), h('td', { text: t.text }), h('td', { class: 'num', text: t.debit ? t.debit.toLocaleString('en-IN') : t.unsure ? `${t.unsure.toLocaleString('en-IN')}?` : '' }), h('td', { class: 'num', text: t.credit ? t.credit.toLocaleString('en-IN') : '' }), h('td', { class: 'num', text: t.balance === null ? '' : t.balance.toLocaleString('en-IN') }))))))), f.breaks ? h('p', { class: 'note bad', text: `The balance does not follow from the line before it in ${plural(f.breaks, 'place')}.` }) : f.checked ? h('p', { class: 'small', text: 'Every balance follows from the line before it.' }) : null);
  if (f.type === 'chat') parts.push(h('p', { class: 'small', text: `Writers: ${f.people.map(p => `${p.name} (${p.n})`).join(', ')}` }));
  if (f.type === 'email') parts.push(h('dl', { class: 'kvs' }, [['From', f.from], ['Answers go to', f.reply], ['Subject', f.subject], ['Sent', f.sent], ['Sender checks', ['spf', 'dkim', 'dmarc'].filter(k => f.auth[k]).map(k => `${k.toUpperCase()} ${f.auth[k]}`).join(', ') || 'none in this file'], ['Way it took', f.hops.map(x => [x.from, x.ip].filter(Boolean).join(' ')).join(' / ')], ['Links', f.links.join(', ')], ['Files', f.attachments.map(a => a.name).join(', ')]].filter(([, v]) => v).flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { text: v })])), f.signs.length ? h('ul', { class: 'plainlist bad' }, f.signs.map(t => h('li', { text: t }))) : null);
  if (['picture', 'text', 'other'].includes(e.kind) && can('investigator')) parts.push(h('label', { text: 'What it says' }), text, h('div', { class: 'row' }, btn('Save the text', async () => { await post(EV, { action: 'text', id, text: text.value }); done('Saved.'); await again(); }), e.kind === 'picture' ? btn('Let the AI on this computer read it', async () => { done('Reading the picture. This can take a minute.'); const r = await post(EV, { action: 'see', id }); text.value = r.evidence.text; done('Read by AI. Compare it with the picture before you rely on it.'); }) : null));
  else if (e.text) parts.push(more('Text of the file', h('pre', { class: 'draft', text: e.text.slice(0, 20000) })));
  if (e.identifiers.length) parts.push(h('p', { class: 'small', text: `Names: ${e.identifiers.slice(0, 20).map(x => x.shown).join(', ')}` }));
  parts.push(h('p', { class: 'small' }, 'SHA-256 ', h('code', { text: e.sha256 })), more('Log of this file', h('ul', { class: 'plainlist' }, e.log.map(l => h('li', { text: `${when(l.at)}: ${l.action} by ${l.who || 'not known'}${l.detail ? `. ${l.detail}` : ''}` })))),
    h('div', { class: 'row' }, btn('Download the original', async () => { const u = URL.createObjectURL(await blobOf(id)), a = h('a', { href: u, download: e.name }); a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); }), can('lead') ? sure('Remove this file', async () => { await call(`${EV}?id=${id}`, { method: 'DELETE' }); await again(); }) : null));
  box.append(...parts.flat().filter(Boolean)); return box;
}
// A second click confirms, so nothing is removed by a slip.
const sure = (text, fn) => { const b = h('button', { class: 'btn small danger', type: 'button', text }); let armed = 0; b.addEventListener('click', () => { if (!armed) { b.textContent = 'Click again to confirm'; armed = setTimeout(() => { armed = 0; b.textContent = text; }, 4000); return; } clearTimeout(armed); armed = 0; b.textContent = text; run(fn, b); }); return b; };

// ---- The report ----
function report(r, c) {
  const p = r.report; if (!p) return h('div', { class: 'panel' }, h('h2', { text: r.ref }), empty(r.status === 'stopped' ? 'This run was stopped before the report.' : r.status === 'working' ? 'This run has not finished.' : 'This run failed.'), more('The steps', h('ol', { class: 'steps' }, r.steps.map(stepItem))));
  const facts = new Map(p.facts.map(f => [f.id, f])), box = h('article', { class: 'report' }), stops = p.checks.filter(x => x.level === 'stop'), looks = p.checks.filter(x => x.level === 'look'), oks = p.checks.filter(x => x.level === 'ok');
  const chip = id => h('button', { class: 'fchip', type: 'button', text: id, title: facts.get(id)?.text, 'aria-label': `Show fact ${id}`, onclick: () => { const d = box.querySelector('.allfacts'), li = d.querySelector(`[data-f="${id}"]`); d.open = true; for (const x of d.querySelectorAll('.on')) x.classList.remove('on'); li.classList.add('on'); li.scrollIntoView({ block: 'center' }); } });
  const sec = (title, ...kids) => { const k = kids.flat().filter(Boolean); return k.length ? h('section', {}, h('h3', { text: title }), ...k) : null; }, money = p.money, out = money?.rows.filter(x => x.side === 'out') || [];
  box.append(...[
    h('div', { class: 'headline' }, h('div', {}, h('h2', { text: `Report ${r.ref}` }), h('p', { class: 'small', text: `${when(r.created_at)}, started by ${r.who || 'not known'}. ${p.by === 'ai' ? `The summary was worded by ${r.model} and checked sentence by sentence.` : 'Written by the fixed plan, without AI wording.'} ${r.goal ? `Asked: ${r.goal}` : ''}` })), h('div', { class: 'row noprint' }, copyButton(() => asText(r, c), 'Copy as text'), h('button', { class: 'btn small line', type: 'button', text: 'Print', onclick: () => print() }))),
    stops.length ? h('div', { class: 'verdict high' }, h('p', { class: 'tag', text: 'Settle this first' }), ...stops.map(x => h('p', { text: x.text }))) : null,
    h('div', { class: 'summary' }, p.summary.map(s => h('p', {}, s.says, ' ', s.facts.map(chip)))),
    p.honest ? h('p', { class: 'note' }, h('b', { text: 'Rule this out first: ' }), p.honest) : null,
    sec('Do next', p.next.length ? h('ol', { class: 'todo-list' }, p.next.map(n => h('li', {}, h('b', { text: n.text }), h('span', { text: n.why })))) : null),
    r.proposals.length ? sec('The agent proposes', proposals(r.proposals, () => refresh())) : null,
    sec('Where the money went', out.length ? flow(money) : null, out.length ? more(`${plural(money.rows.length, 'payment')} in detail`, h('div', { class: 'scroll' }, h('table', { class: 'tx' }, h('thead', {}, h('tr', {}, ['Date', 'To', 'Amount', 'Way', 'Reference', 'Why it counts'].map(t => h('th', { text: t })))), h('tbody', {}, money.rows.map(x => h('tr', {}, h('td', { text: at(x.at) }), h('td', { text: `${x.side === 'in' ? 'came from ' : ''}${x.upi || x.account || x.name || 'not named'}` }), h('td', { class: 'num', text: x.amount.toLocaleString('en-IN') }), h('td', { text: x.via }), h('td', { text: x.ref }), h('td', { text: `${x.why} (${x.evidence})` }))))))) : null, money?.maybe.length ? h('p', { class: 'note warn', text: `Ask about these too: ${money.maybe.map(x => `${at(x.at)}, ${rupees(x.amount)} to ${x.upi || x.account || x.name || 'a payee not named'}`).join('; ')}.` }) : null, !money ? null : !money.statements ? empty('No bank statement is in this case yet.') : !out.length ? empty('No payment in the statement matches the story.') : null),
    sec('In order of time', p.timeline.length ? h('ol', { class: 'line' }, p.timeline.slice(0, 40).map(e => h('li', {}, h('time', { text: at(e.at) }), h('span', {}, e.text, h('small', { text: ` From: ${e.source}` }))))) : null),
    sec('Same identifiers in other cases', p.links.length ? h('ul', { class: 'found' }, p.links.map(l => h('li', { class: 'medium' }, h('b', {}, h('a', { href: `#case=${l.id}`, text: `${l.ref} ${l.title}` })), h('p', { class: 'small', text: `Both name ${l.shared.map(s => s.value).join(', ')}` })))) : null, p.app_links.length ? h('p', { text: `An app from this phone was also found in ${[...new Set(p.app_links.map(a => a.ref))].join(', ')}.` }) : null),
    sec('Still to ask or get', p.missing.length ? h('ul', { class: 'plainlist' }, p.missing.map(m => h('li', {}, m.text, h('small', { text: ` ${m.why}` })))) : null),
    sec('Time limits', p.deadlines.length ? h('ul', { class: 'found' }, p.deadlines.map(d => h('li', { class: d.done ? 'low' : d.late ? 'high' : 'medium' }, h('b', { text: d.what }), h('p', { text: `${d.when}. ${d.done ? 'The case says this is done.' : d.by ? `${d.late ? 'Was due' : 'By'} ${at(d.by)}.` : ''}` }), h('p', { class: 'small' }, 'Source: ', safeUrl(d.url) ? h('a', { href: safeUrl(d.url), target: '_blank', rel: 'noopener noreferrer', text: d.source }) : d.source)))) : null),
    sec('Drafts to check and send yourself', p.drafts.map(draft)),
    sec('What the checker says', looks.length ? h('ul', { class: 'plainlist' }, looks.map(x => h('li', { text: x.text }))) : empty('Nothing else to look at.'), oks.length ? h('p', { class: 'small', text: oks.map(x => x.text).join(' ') }) : null, p.dropped.length ? more('Sentences of the AI that were left out', h('ul', { class: 'plainlist' }, p.dropped.map(x => h('li', {}, `"${x.says}" `, h('small', { text: `Left out because ${x.why}.` }))))) : null),
    sec('More help', h('p', {}, p.plan ? h('a', { href: `/solve#${p.plan.id}`, text: `How to solve it: ${p.plan.title}` }) : null, p.plan && p.study ? h('br') : null, p.study ? h('a', { href: `/studies#${p.study.key}`, text: `A case of the same kind: ${p.study.title}` }) : null)),
    h('details', { class: 'facts allfacts' }, h('summary', { text: `All ${p.facts.length} facts with their sources` }), h('ul', { class: 'plainlist' }, p.facts.map(f => { const li = factLine(f); li.removeAttribute('id'); li.dataset.f = f.id; return li; }))),
    more(`All ${r.steps.length} steps`, h('ol', { class: 'steps' }, r.steps.map(s => stepItem({ ...s, facts: [] })))),
    h('p', { class: 'small', text: 'A working paper for the desk. It shows what the case holds. It is not proof against any person.' })].filter(Boolean));
  return box;
}
// Money as bars: the longer the bar, the more went to that place.
function flow(m) { const top = m.to[0].amount; return h('div', { class: 'flow' }, h('p', { class: 'from' }, h('b', { text: rupees(m.out) }), ' left the account'), h('ul', {}, m.to.slice(0, 8).map(t => { const bar = h('i'); bar.style.width = `${Math.max(3, (100 * t.amount) / top)}%`; return h('li', {}, h('span', { class: 'to', text: `${t.to}${t.name && t.name !== t.to ? ` (${t.name})` : ''}` }), h('span', { class: 'bar' }, bar), h('b', { text: rupees(t.amount) }), h('small', { text: plural(t.n, 'payment') })); })), m.back ? h('p', { class: 'small', text: `${rupees(m.back)} came back in from the same side.` }) : null); }
const LANG = { en: 'English', hing: 'Hinglish', hi: 'हिन्दी' };
function draft(d) {
  const area = h('textarea', { class: 'draft', rows: d.key === 'call' ? '6' : '16', 'aria-label': d.title }), langs = Object.keys(d.langs), kept = { ...d.langs }; let lang = langs[0]; area.value = kept[lang]; area.addEventListener('input', () => { kept[lang] = area.value; });
  const pick = langs.length > 1 ? h('div', { class: 'chips' }, langs.map(l => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(l === lang), text: LANG[l], onclick: e => { lang = l; area.value = kept[l]; for (const b of e.target.parentNode.children) b.setAttribute('aria-pressed', String(b === e.target)); } }))) : null;
  return more(d.title, pick, area, h('div', { class: 'row' }, copyButton(() => area.value)));
}
const asText = (r, c) => { const p = r.report, L = (t, list) => (list.length ? ['', t.toUpperCase(), ...list] : []); return [`REPORT ${r.ref} ON CASE ${c?.ref || r.case_ref}`, `${when(r.created_at)}, started by ${r.who || 'not known'}. Working paper, not proof against any person.`, ...L('Settle first', p.checks.filter(x => x.level === 'stop').map(x => `- ${x.text}`)), ...L('Summary', p.summary.map(s => `- ${s.says} [${s.facts.join(', ')}]`)), ...L('Do next', p.next.map((n, i) => `${i + 1}. ${n.text} ${n.why}`)), ...L('Payments', (p.money?.rows || []).map(x => `- ${at(x.at)}: ${rupees(x.amount)} ${x.side === 'in' ? 'from' : 'to'} ${x.upi || x.account || x.name} ${x.ref} (${x.evidence})`)), ...L('In order of time', p.timeline.map(e => `- ${at(e.at)}: ${e.text} (${e.source})`)), ...L('Still to ask', p.missing.map(m => `- ${m.text}`)), ...L('Time limits', p.deadlines.map(d => `- ${d.what}: ${d.when}`)), ...L('Facts', p.facts.map(f => `${f.id} ${f.text} [${f.source}]`))].join('\n'); };

// ---- Proposals ----
const describe = p => { const x = p.payload; return p.kind === 'case_type' ? `New kind: ${x.name}` : p.kind === 'amount' ? `Amount: ${rupees(x.amount_lost)}` : p.kind === 'status' ? `New status: ${x.status}` : p.kind === 'watch' ? x.value : p.kind === 'checklist' ? x.texts.join('; ') : null; };
function proposals(list, after, { withCase = false } = {}) {
  return h('ul', { class: 'props' }, list.map(p => {
    const edit = ['note', 'identifiers'].includes(p.kind) ? h('textarea', { rows: p.payload.text.length > 260 ? '6' : '3', 'aria-label': 'Text, you may change it' }) : null; if (edit) { edit.value = p.payload.text; edit.disabled = p.status !== 'waiting'; }
    const reason = h('input', { type: 'text', id: `why-${p.id}`, maxlength: '400' }), teach = h('input', { type: 'checkbox' }), decide = async yes => { const r = await post(AG, { action: 'decide', id: p.id, yes, ...(edit && edit.value !== p.payload.text ? { text: edit.value } : {}), reason: reason.value, teach: teach.checked }); done(r.status === 'approved' ? 'Done, and written in the log with your name.' : 'Left out. The agent will not propose it again for this case.'); countYes(); await after(); };
    return h('li', { class: p.status }, h('p', {}, h('b', { text: p.title }), withCase ? [' in ', h('a', { href: `#case=${p.case_id}`, text: p.case_ref })] : null, p.status !== 'waiting' ? h('span', { class: `badge ${p.status === 'approved' ? 'on' : 'off'}`, text: `${p.status === 'approved' ? 'Yes' : 'No'}, ${p.decided_by}` }) : null), describe(p) ? h('p', { text: describe(p) }) : null, edit, h('p', { class: 'small', text: p.why }),
      p.status === 'waiting' && can('investigator') ? h('div', { class: 'decide noprint' }, h('div', { class: 'row' }, btn('Yes, do it', () => decide(true), 'btn small primary'), btn('No', () => decide(false))), h('details', {}, h('summary', { text: 'Say why, and teach the agent' }), h('label', { for: `why-${p.id}`, text: 'Reason' }), reason, h('label', { class: 'check' }, teach, h('span', { text: 'Remember this for cases of the same kind' })))) : null);
  }));
}
async function waiting() { const { proposals: list } = await call(`${AG}?view=proposals`); show(h('h2', { class: 'block', text: 'Waiting for a yes' }), h('p', { text: 'Nothing here has been done yet. You can change a text before you say yes.' }), list.length ? proposals(list, waiting, { withCase: true }) : empty('Nothing is waiting.')); countYes(); }

// ---- Past runs, lessons, score, people ----
async function runs() {
  const { runs: list } = await call(`${AG}?view=runs&limit=60`), words = { done: 'finished', stopped: 'stopped', failed: 'failed', working: 'not finished' };
  show(h('h2', { class: 'block', text: 'Past runs' }), list.length ? h('ul', { class: 'found' }, list.map(r => h('li', { class: r.status === 'done' ? 'low' : 'medium' }, h('b', {}, h('a', { href: `#run=${r.id}`, text: `${r.ref}: ${r.case_title}` })), h('p', { class: 'small', text: `${when(r.created_at)}, ${r.who || 'not known'}. ${plural(r.steps, 'step')}, ${words[r.status] || r.status}. ${r.model || 'Fixed plan'}.${r.goal ? ` Asked: ${r.goal}` : ''}` })))) : empty('The agent has not worked yet.'));
}
async function oneRun(id) { const { run: r } = await call(`${AG}?view=run&id=${id}`); show(h('p', { class: 'small block' }, h('a', { href: `#case=${r.case_id}`, text: `${r.case_ref} ${r.case_title}` })), report(r)); }
async function learn() {
  const [l, s] = await Promise.all([call(`${AG}?view=lessons`), call(`${AG}?view=score`)]), text = h('input', { type: 'text', id: 'lesson', maxlength: '400' }), about = h('select', { id: 'about' }, h('option', { value: 'all', text: 'All cases' }), Object.entries(l.types).map(([k, v]) => h('option', { value: k, text: v }))), form = h('form', { novalidate: true }, h('div', { class: 'grid2' }, h('div', { class: 'field' }, h('label', { for: 'lesson', text: 'What should the agent remember?' }), text), h('div', { class: 'field' }, h('label', { for: 'about', text: 'For which cases?' }), about)), h('div', { class: 'row' }, h('button', { class: 'btn', type: 'submit', text: 'Teach it' })));
  form.addEventListener('submit', e => { e.preventDefault(); run(async () => { await post(AG, { action: 'lesson', text: text.value, about: about.value }); await learn(); }); });
  const meter = h('p', { class: 'small', role: 'status' }), test = ai => async () => { const last = await follow({ action: 'score', ai }, e => { if (e.type === 'step') meter.textContent = `Case ${e.at + 1} of ${e.of}: ${e.what}`; }); meter.textContent = ''; if (last?.type === 'done') await learn(); };
  show(h('h2', { class: 'block', text: 'Lessons' }), h('p', { text: 'What people taught the agent. It reads these before it works on a case of that kind. A lesson can guide its order and wording; it can never lift a safety rule.' }), l.lessons.length ? h('ul', { class: 'found' }, l.lessons.map(x => h('li', {}, h('b', { text: x.text }), h('p', { class: 'small' }, `${x.about_name}. ${x.who || 'not known'}, ${when(x.at)} `, can('lead') ? sure('Forget it', async () => { await post(AG, { action: 'forget', id: x.id }); await learn(); }) : null)))) : empty('No lessons yet.'), can('investigator') ? form : null,
    h('h2', { class: 'block', text: 'Score' }), h('p', { text: 'Ten made-up cases with known answers. This program marks the work, not another AI. Run it after a new version or a new model.' }), can('investigator') ? h('div', { class: 'row' }, btn('Test the fixed plan', test('off')), s.model.ready ? btn(`Test with ${s.model.label}`, test('auto')) : null, busyStop()) : null, meter,
    s.scores.length ? h('ul', { class: 'found' }, s.scores.map(x => h('li', { class: x.share >= 85 ? 'low' : x.share >= 60 ? 'medium' : 'high' }, h('b', { text: `${x.share} of 100: ${x.model || 'fixed plan, no AI'}` }), h('p', { class: 'small', text: `Version ${x.version}, ${when(x.at)}. ${x.good} of ${x.of} points in ${Math.max(1, Math.round(x.ms / 1000))} seconds.` }), x.rows.some(r => r.missed.length) ? more('What went wrong', h('ul', { class: 'plainlist' }, x.rows.filter(r => r.missed.length).map(r => h('li', { text: `${r.title}: did not pass "${r.missed.join('", "')}"` })))) : null))) : empty('Not tested yet.'));
}
const busyStop = () => h('button', { class: 'btn small line', type: 'button', text: 'Stop the test', onclick: () => busy?.abort() });
async function people(made = null) {
  const r = await call('/api/admin/people?list=1'), name = h('input', { type: 'text', id: 'p-name', maxlength: '60' }), pickRole = (props, now) => { const s = h('select', props, Object.keys(r.roles).map(k => h('option', { value: k, text: k }))); if (now) s.value = now; return s; }, role = pickRole({ id: 'p-role' }, 'investigator'), form = h('form', { novalidate: true }, h('div', { class: 'grid2' }, h('div', { class: 'field' }, h('label', { for: 'p-name', text: 'Name' }), name), h('div', { class: 'field' }, h('label', { for: 'p-role', text: 'Role' }), role)), h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'submit', text: 'Add this person' })));
  form.addEventListener('submit', e => { e.preventDefault(); run(async () => { const x = await post('/api/admin/people', { action: 'add', name: name.value, role: role.value }); await people(x.person); }); });
  const change = (p, action, rest = {}) => async () => { const x = await post('/api/admin/people', { action, id: p.id, ...rest }); await people(x.person.key ? { name: p.name, key: x.person.key } : null); };
  show(h('h2', { class: 'block', text: 'People' }), h('p', { text: 'Give everyone a key of their own, so that the logs show who did what, and so that one person can be switched off without changing the owner\'s token.' }), h('dl', { class: 'kvs' }, Object.entries(r.roles).flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { text: v })])),
    made ? h('div', { class: 'note' }, h('p', {}, h('b', { text: `Key of ${made.name}. It is shown only now. Give it to them in person or in a private message.` })), h('p', {}, h('code', { class: 'key', text: made.key })), h('div', { class: 'row' }, copyButton(() => made.key))) : null,
    r.people.length ? h('ul', { class: 'found' }, r.people.map(p => { const sel = pickRole({ 'aria-label': `Role of ${p.name}` }, p.role); sel.addEventListener('change', () => run(change(p, 'role', { role: sel.value }))); return h('li', { class: p.off ? null : 'low' }, h('b', { text: `${p.name}${p.off ? ' (switched off)' : ''}` }), h('p', { class: 'small', text: p.last_seen ? `Last seen ${when(p.last_seen)}` : 'Has not signed in yet' }), h('div', { class: 'row' }, sel, p.off ? btn('Switch on', change(p, 'on')) : sure('Switch off', change(p, 'off')), sure('Make a new key', change(p, 'new_key')))); })) : empty('Only the owner so far.'), h('h3', { class: 'block', text: 'Add someone' }), form);
}

// ---- Which view ----
async function route() {
  const hash = location.hash.slice(1), id = /^(case|run)=([0-9a-f-]{36})$/i.exec(hash), tab = id ? (id[1] === 'case' ? 'work' : 'runs') : hash; busy?.abort(); done('');
  for (const b of document.querySelectorAll('[data-go]')) b.setAttribute('aria-selected', String(b.dataset.go === tab));
  await run(async () => { if (id) await (id[1] === 'case' ? onCase(id[2]) : oneRun(id[2])); else await ({ work: () => pick(), yes: waiting, runs, learn, people: can('lead') ? () => people() : () => today() }[hash] || (() => today()))(); });
  if (tab !== 'yes') countYes();
}
const refresh = () => route();
for (const b of document.querySelectorAll('[data-go]')) b.addEventListener('click', () => { if (location.hash.slice(1) === b.dataset.go) route(); else if (b.dataset.go) location.hash = b.dataset.go; else { history.pushState(null, '', location.pathname); route(); } });
$('login').addEventListener('submit', e => { e.preventDefault(); token = $('token').value.trim(); if (token) open(); else $('token').focus(); });
$('logout').addEventListener('click', () => lock());
addEventListener('hashchange', () => { if (token) { say(''); route(); } }); addEventListener('popstate', () => { if (token && !location.hash) route(); });
if (token) open();
