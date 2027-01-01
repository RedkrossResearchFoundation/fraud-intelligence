// The forensics desk page. App names and texts come from strangers' apps, so they are always written as text, never as HTML.
import { $, h, clear, api, clock, workName } from './ui.js';
import { explainBox } from './explain.js';
import { fileBox, appCard, copyButton, levelClass, reasonList } from './apk-view.js';
import { FINDINGS, PHONE_LEVELS } from './phone-text.js';
import { APP_LEVELS, FAMILIES, APP_STEPS, REASONS, appSteps } from './phone-rules.js';
import { READS } from './phone-scan.js';

const EN = 'en', view = $('view'), show = (...kids) => { clear(view).append(...kids.flat().filter(Boolean)); };
let token = '', cases = null, busy = null, poll = 0, flash = '';
const day = iso => { try { return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return ''; } };
const when = iso => { try { return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }); } catch { return iso || ''; } };
const phoneTime = t => (t ? new Date(`${t.replace(' ', 'T')}Z`).toLocaleString('en-IN', { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short' }) : 'not known');   // as the phone printed it
const say = message => { $('error').textContent = message; $('error').hidden = !message; if (message) { $('done').hidden = true; $('error').scrollIntoView({ block: 'nearest' }); } };
const done = message => { $('done').textContent = message; $('done').hidden = !message; };
const call = (path = '', opts = {}) => api(`/api/admin/lab${path}`, { ...opts, token });
const act = (action, rest = {}) => call('', { method: 'POST', body: { action, ...rest } });
const btn = (text, fn, cls = 'btn small') => { const b = h('button', { class: cls, type: 'button', text }); b.addEventListener('click', () => run(fn, b)); return b; };
const plural = (n, word) => `${n.toLocaleString('en-IN')} ${word}${n === 1 ? '' : 's'}`;

async function run(fn, button) {
  say(''); if (button) button.disabled = true;
  try { await fn(); } catch (err) { if (err.status === 401 || err.status === 429) lock(err.message); else if (err.name !== 'AbortError') say(err.message); } finally { if (button) button.disabled = false; }
}

// Work that reports as it goes: one JSON object per line. onLine(object) for each; the last one is returned.
async function follow(body, onLine) {
  busy = new AbortController();
  const done = clock(workName('POST', '/api/admin/lab', body)); let ok = false;
  try {
    const res = await fetch('/api/admin/lab', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body), signal: busy.signal });
    if (!res.ok || !(res.headers.get('content-type') || '').includes('ndjson')) { const e = new Error((await res.json().catch(() => ({}))).error || `The request failed (${res.status}).`); e.status = res.status; throw e; }
    const reader = res.body.getReader(), decoder = new TextDecoder(); let held = '', last = null;
    for (;;) {
      const { value, done: end } = await reader.read();
      held += end ? decoder.decode() : decoder.decode(value, { stream: true });
      const parts = held.split('\n'); held = end ? '' : parts.pop();
      for (const p of parts) if (p.trim()) { last = JSON.parse(p); if (last.type === 'error') throw new Error(last.error); onLine(last); }
      if (end) { ok = true; return last; }
    }
  } finally { busy = null; done(ok); }
}
function meter(text) {
  const bar = h('progress', { max: '1', value: '0', 'aria-label': text }), what = h('span', { text }), stop = h('button', { class: 'btn small line', type: 'button', text: 'Stop', onclick: () => busy?.abort() });
  return { el: h('div', { class: 'meter', role: 'status' }, what, bar, stop), step: s => { bar.value = s.of ? s.at / s.of : s.total ? s.done / s.total : bar.value; what.textContent = `${s.what || s.status}${s.sub ? `: ${s.sub}` : ''}`; } };
}

// ---- Signing in, the same way as the case desk ----
const fromHash = /(?:^#|&)token=([^&]+)/.exec(location.hash);
if (fromHash) { try { token = decodeURIComponent(fromHash[1]); } catch { token = ''; } history.replaceState(null, '', location.pathname); }
else { try { token = sessionStorage.getItem('admin-token') || ''; } catch { /* storage is optional */ } }
function lock(message = '') {
  token = ''; busy?.abort(); clearTimeout(poll); try { sessionStorage.removeItem('admin-token'); } catch { /* storage is optional */ }
  $('app').hidden = true; $('login').hidden = false; $('token').value = ''; clear(view); say(message);
}
async function open() {
  say('');
  try {
    await call('?view=scans&limit=1');
    try { sessionStorage.setItem('admin-token', token); } catch { /* storage is optional */ }
    $('login').hidden = true; $('app').hidden = false; await route();
  } catch (err) { if ([401, 429, 503].includes(err.status)) lock(err.message); else say(err.message); }
}
async function route() {
  clearTimeout(poll); done(flash); flash = '';
  const at = location.hash.slice(1), page = at.startsWith('s=') ? 'scan' : { '': 'phone', file: 'file', scans: 'scans', models: 'models' }[at] || 'phone';
  for (const b of document.querySelectorAll('[data-go]')) b.setAttribute('aria-selected', String(b.dataset.go === (page === 'phone' ? '' : page === 'scan' ? 'scans' : page)));
  await run(async () => { await { phone, file, scans, models, scan: () => scan(at.slice(2)) }[page](); });
}

// ---- Which case it belongs to ----
async function caseSelect(value = '') {
  if (!cases) cases = (await api('/api/admin/cases?limit=100', { token })).cases;
  const s = h('select', { id: 'case' }, h('option', { value: '', text: 'No case' }), cases.map(c => h('option', { value: c.id, text: `${c.ref}: ${c.title}`.slice(0, 90) })));
  s.value = value; return s;
}

// ---- Scan a phone ----
const HOW = ['On the phone open Settings, About phone, and tap "Build number" seven times.', 'Open Settings, System, Developer options (on some phones: Additional settings) and switch on "USB debugging".', 'Connect the cable. On the phone tap "Allow" when it asks about this computer.'];
async function phone() {
  const state = h('div', { class: 'ready' }), go = h('button', { class: 'btn primary', type: 'submit', text: 'Scan this phone', disabled: true });
  const field = (id, label, input, hint) => h('div', { class: 'field' }, h('label', { for: id, text: label }), input, hint ? h('p', { class: 'hint', text: hint }) : null);
  const text = (id, max = 120, value = '') => { const i = h('input', { type: 'text', id, maxlength: String(max), autocomplete: 'off' }); i.value = value; return i; };
  const by = text('by', 80, remembered()), owner = text('owner', 80), order = text('order', 160), purpose = text('purpose', 200), incident = h('input', { type: 'date', id: 'incident' }), agreed = h('input', { type: 'checkbox', id: 'agreed' }), copy = h('input', { type: 'checkbox', id: 'copy' }), which = await caseSelect();
  copy.checked = true;
  const basis = h('select', { id: 'basis' }, h('option', { value: 'owner', text: 'The owner agrees' }), h('option', { value: 'order', text: 'A seizure memo or court order' }));
  const ownerPart = h('div', {}, field('owner', 'Name of the owner', owner), h('label', { class: 'check agree' }, agreed, h('span', { text: 'The owner is here, knows what is read, and agrees.' }))), orderPart = h('div', { hidden: true }, field('order', 'Number and date of the memo or order', order));
  basis.addEventListener('change', () => { ownerPart.hidden = basis.value !== 'owner'; orderPart.hidden = basis.value === 'owner'; });
  const out = h('div'), form = h('form', { class: 'panel', novalidate: true }, h('div', { class: 'grid2' }, field('by', 'Your name', by), field('incident', 'Day of the fraud', incident, 'Apps installed around that day are marked.')), field('purpose', 'Why the phone is checked', purpose), h('div', { class: 'grid2' }, field('basis', 'On what basis', basis), field('case', 'Case', which)), ownerPart, orderPart,
    h('label', { class: 'check agree' }, copy, h('span', { text: 'Copy apps that did not come from the Play Store and look inside them. They are kept on this computer as evidence, under a name that cannot be opened by accident.' })), h('div', { class: 'row' }, go), out);
  let current = null;
  form.addEventListener('submit', e => {
    e.preventDefault();
    run(async () => {
      if (!current) throw new Error('No phone is ready.');
      try { localStorage.setItem('lab-by', by.value.trim()); } catch { /* storage is optional */ }
      clearTimeout(poll); const m = meter('Starting'); clear(out).append(m.el);
      try {
        const last = await follow({ action: 'scan', phone: current.id, incident: incident.value || null, copy: copy.checked, case_id: which.value || null, consent: { basis: basis.value, by: by.value, owner: owner.value, order: order.value, purpose: purpose.value, present: agreed.checked, agreed: agreed.checked } }, m.step);
        flash = `Saved as ${last.ref}. The answers of the phone are kept in ${last.folder}. Now switch USB debugging off again on the phone.`; location.hash = `s=${last.id}`;
      } finally { clear(out); if (!location.hash.startsWith('#s=')) look(); }
    }, go);
  });
  const row = (ok, name, ...more) => h('li', { class: ok ? 'ok' : 'wait' }, h('b', { text: name }), ...more);
  async function look() {
    const s = await call('?view=phone'); current = null;
    if (!s.here) { form.hidden = true; clear(state).append(h('p', { class: 'note', text: s.reason })); return; }
    const p = s.phones || [], ready = p.filter(x => x.state === 'ready'); if (ready.length === 1) current = ready[0];
    go.disabled = !current; go.textContent = current ? `Scan ${current.model || 'this phone'}` : 'Scan this phone';
    clear(state).append(h('ul', { class: 'checks' },
      s.adb.found ? row(true, 'adb is on this computer', h('p', { class: 'small', text: `Version ${s.adb.version}. Google's own tool for talking to a phone.` })) : row(false, 'adb is missing', h('p', {}, 'Download "SDK Platform-Tools" from ', h('a', { href: 'https://developer.android.com/tools/releases/platform-tools', rel: 'noopener', target: '_blank', text: 'developer.android.com' }), ', unzip it into this project so that there is a folder named "platform-tools", and wait a moment.')),
      current ? row(true, `${current.model || 'Phone'} is ready`, h('p', { class: 'small', text: `Number ending ${current.ends}` })) : p.some(x => x.state === 'not_allowed') ? row(false, 'The phone has not said yes', h('p', { text: 'Unlock it and tap "Allow" on the question about USB debugging.' })) : ready.length > 1 ? row(false, 'More than one phone is connected', h('p', { text: 'Leave only one on the cable.' })) : row(false, 'No phone found yet', h('ol', { class: 'plain' }, HOW.map(x => h('li', { text: x }))))));
    if ($('app').hidden || !view.contains(state)) return;
    poll = setTimeout(() => look().catch(() => {}), current ? 6000 : 3000);
  }
  const picker = h('input', { type: 'file', id: 'scanFile', accept: '.json,application/json' });
  picker.addEventListener('change', () => run(async () => {
    const f = picker.files[0]; if (!f) return;
    let data; try { data = JSON.parse(await f.text()); } catch { throw new Error('This is not a scan file. Choose the file named scan.json.'); } finally { picker.value = ''; }
    const r = await act('save', { scan: data }); location.hash = `s=${r.scan.id}`;
  }));
  show(h('div', { class: 'duo lab' }, h('div', {}, h('h2', { text: 'Get ready' }), state, h('h2', { text: 'What is read, and what is not' }),
    h('p', { class: 'small', text: 'Read: the list of apps, their permissions and where they came from, special access, call forwarding, Play Protect, updates, signs of root, and the names of app files in Downloads. Not read: messages, photos, contacts, call lists, passwords, chats. Nothing is installed, changed or removed.' }),
    h('details', { class: 'facts' }, h('summary', { text: `All ${READS.length} questions put to the phone` }), h('div', { class: 'in' }, h('ul', { class: 'asked' }, READS.map(r => h('li', {}, h('span', { text: r.what }), h('code', { text: r.cmd }))))))),
    h('div', {}, form, h('div', { class: 'panel tight' }, h('label', { for: 'scanFile', text: 'Scanned on another computer?' }), picker, h('p', { class: 'hint' }, 'On that computer run ', h('code', { text: 'npm run phone-scan' }), ' and bring the file scan.json here. It can also send it to this site by itself, with ', h('code', { text: '--send' }), '.')),
      h('p', { class: 'small', text: 'iPhone: Apple does not let a computer list these things, so there is no cable scan. Use the phone check page with the owner instead. For a deep search on either kind of phone, use AndroidQF and MVT with a trained person.' }))));
  await look();
}
const remembered = () => { try { return localStorage.getItem('lab-by') || ''; } catch { return ''; } };

// ---- One app file ----
function file() {
  const out = h('div');
  const read = facts => {
    const ai = h('div', { class: 'ai-part noprint' });
    ai.append(btn('Let the AI read it', async () => { const m = h('p', { class: 'small', role: 'status', text: 'The AI is reading. On a small computer this can take a minute.' }); ai.append(m); try { const r = await act('app', { facts }); clear(ai).append(aiApp(r.ai, r.model)); } finally { m.remove(); } }, 'btn'));
    clear(out).append(appCard(facts, EN, { extra: [ai] }));
  };
  show(h('h2', { text: 'Check an app file' }), fileBox(EN, read), out);
}
function aiApp(ai, model) {
  return h('div', { class: 'ai' }, h('p', {}, h('b', { text: `The AI says: ${APP_LEVELS[ai.said_level][0]}. ${FAMILIES[ai.family][0]}.` })),
    h('p', { class: 'small', text: ai.agrees ? 'It agrees with the rules.' : ai.raised ? 'It thinks worse of this app than the rules do, so the level is one step higher.' : 'It thinks less of this than the rules do. The answer of the rules stays.' }),
    ai.why.length ? h('ul', { class: 'pts' }, ai.why.map(w => h('li', {}, w.says, h('span', { class: 'small', text: ` Rests on: ${w.about}` })))) : null,
    ai.check_next.length ? h('div', {}, h('h4', { text: 'Look at next' }), h('ul', { class: 'pts' }, ai.check_next.map(x => h('li', { text: x })))) : null,
    h('p', { class: 'small', text: `${model ? `Written by ${model}. ` : ''}${ai.dropped ? `${plural(ai.dropped, 'line')} left out by the check. ` : ''}An AI can be wrong. Check it before it goes into a file.` }));
}

// ---- Saved scans ----
async function scans() {
  const r = await call('?view=scans&limit=60');
  show(h('h2', { text: 'Saved scans' }), r.scans.length ? h('ul', { class: 'rows' }, r.scans.map(s => h('li', { class: 'scan-row' }, h('span', { class: `badge ${levelClass(s.level)}`, text: PHONE_LEVELS[s.level][0] }), h('div', {}, h('b', {}, h('a', { href: `#s=${s.id}`, text: s.device })), h('p', { class: 'small', text: `${s.ref}, ${when(s.created_at)}${s.ai ? ', read by the AI' : ''}${s.note ? `. ${s.note.slice(0, 90)}` : ''}` }))))) : h('p', { text: 'No phone has been scanned yet. Start under "Scan a phone".' }));
}

const near = (a, incident) => (a.near ? h('span', { class: 'badge medium', text: `Around ${day(incident)}` }) : null);
function appItem(a, scan) {
  const ai = scan.ai_notes?.apps.find(x => x.package === a.package), same = scan.also.filter(x => x.package === a.package), steps = appSteps({ level: a.level, family: a.family }, true).map(k => APP_STEPS[k][0]);
  return h('details', { class: `study app-row ${levelClass(a.level)}`, id: `app-${a.package}` },
    h('summary', {}, h('span', { class: 'name', text: a.label || a.package }), h('span', { class: 'gist keep', text: `${FAMILIES[a.family][0]}. Installed ${phoneTime(a.first)}${a.installer ? `, by ${a.installer}` : ', source not recorded'}.` }), h('span', { class: 'tags' }, h('span', { class: `badge ${levelClass(a.level)}`, text: APP_LEVELS[a.level][0] }), near(a, scan.record.phone.incident), a.no_icon ? h('span', { class: 'badge', text: 'No icon' }) : null, same.length ? h('span', { class: 'badge high', text: `Also on ${plural(new Set(same.map(x => x.scan)).size, 'other phone')}` }) : null)),
    h('div', { class: 'study-body' }, h('h3', { text: 'Why' }), reasonList(a.reasons, EN), h('h3', { text: 'What to do' }), h('ol', { class: 'plain' }, steps.map(x => h('li', { text: x }))),
      ai ? (ai.ai ? h('div', {}, h('h3', { text: 'What the AI says' }), aiApp(ai.ai, '')) : h('p', { class: 'small', text: `The AI could not read this app: ${ai.error}` })) : null,
      h('h3', { text: 'Facts' }), h('dl', { class: 'kvs' }, [['Package', a.package], ['Version', a.version || 'not known'], ['First installed', phoneTime(a.first)], ['Last updated', phoneTime(a.last)], ['Installed by', a.installer || 'not recorded'], a.asked_by && a.asked_by !== a.installer ? ['Install asked for by', a.asked_by] : null, a.sent_by ? ['File came from', a.sent_by] : null, ['SHA-256', a.sha256 || 'the file was not copied'], a.special.length ? ['Switched on for it', a.special.join(', ')] : null].filter(Boolean).flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { class: 'mono', text: v })])),
      same.length ? h('p', { class: 'note warn' }, 'Seen before: ', same.map((x, i) => [i ? ', ' : '', h('a', { href: `#s=${x.scan}`, text: x.ref }), x.same_file ? ' (the very same file)' : ' (same package name)']).flat()) : null));
}

async function scan(id) {
  const { scan: s } = await call(`?view=scan&id=${encodeURIComponent(id)}`), r = s.result, rec = s.record, d = rec.phone.device, others = r.apps.filter(a => a.level < 2), main = r.apps.filter(a => a.level >= 2);
  const ai = h('div', { class: 'ai-part' });
  const drawAi = notes => {
    clear(ai);
    const again = btn(notes ? 'Let the AI read it again' : 'Let the AI check this phone', async () => { const m = meter('Starting'); clear(ai).append(m.el); try { await follow({ action: 'check', id: s.id }, l => { if (l.type === 'step') m.step(l); }); await scan(id); } catch (err) { drawAi(notes); throw err; } }, notes ? 'btn small noprint' : 'btn primary noprint');
    if (!notes) { ai.append(h('p', { text: 'The rules have answered. The AI can now read each app that stands out, and then the whole phone. It may say "worse" but never "safer".' }), again); return; }
    const p = notes.phone || {}, name = x => (x.app ? (r.apps.find(a => a.package === x.key)?.label || x.key) : FINDINGS[x.key]?.title[0] || x.key);
    ai.append(h('div', { class: 'ai' }, p.error ? h('p', { text: `The AI could not put it together: ${p.error}` }) : h('p', { class: 'lead', text: p.summary }),
      p.links?.length ? h('div', {}, h('h4', { text: 'How it fits together' }), h('ul', { class: 'pts' }, p.links.map(l => h('li', {}, l.says, h('span', { class: 'small', text: ` Rests on: ${l.about.map(name).join('; ')}` }))))) : null,
      p.first?.length ? h('div', {}, h('h4', { text: 'Deal with first' }), h('ol', { class: 'plain' }, p.first.map(x => h('li', { text: name(x) })))) : null,
      p.ask?.length ? h('div', {}, h('h4', { text: 'Ask the owner' }), h('ul', { class: 'pts' }, p.ask.map(x => h('li', { text: x })))) : null, p.check_next?.length ? h('div', {}, h('h4', { text: 'Look at next' }), h('ul', { class: 'pts' }, p.check_next.map(x => h('li', { text: x })))) : null,
      h('p', { class: 'small', text: `Written by ${notes.model}, ${when(notes.at)}. ${notes.apps.length ? `It also read ${plural(notes.apps.filter(a => a.ai).length, 'app')}; open them below. ` : ''}An AI can be wrong. Check it before it goes into a file.` })), again);
  };
  drawAi(s.ai_notes);
  const which = await caseSelect(s.case?.id || ''), note = h('textarea', { id: 'note', class: 'short', maxlength: '2000' }); note.value = s.note;
  const draft = (id_, title, text) => { const box = h('textarea', { id: id_, class: 'draft', spellcheck: 'false' }); box.value = text; return h('details', { class: 'facts' }, h('summary', { text: title }), h('div', { class: 'in' }, box, h('div', { class: 'row' }, copyButton(() => box.value)))); };
  show(
    h('p', { class: 'noprint' }, h('a', { href: '#scans', text: 'All scans' })),
    h('div', { class: 'casehead' }, h('span', { class: 'ref', text: s.ref }), h('h2', { text: s.device }), h('button', { class: 'btn small line noprint', type: 'button', text: 'Print', onclick: () => print() })),
    h('p', { class: 'small', text: `Android ${d.android || '?'}, security update ${d.patch || 'not known'}. Scanned ${when(rec.started || s.created_at)} by ${rec.consent.by}. ${plural(r.counts.all, 'app')}, ${r.counts.not_play} not from the Play Store, ${r.counts.looked_inside} looked inside.` }),
    s.case ? h('p', { class: 'noprint' }, h('a', { href: `/agent#case=${s.case.id}`, text: `Let the agent work on case ${s.case.ref} with this scan` })) : null,
    s.intact ? null : h('p', { class: 'note bad', text: 'This record does not match its fingerprint any more. It was changed after it was saved. Do not rely on it.' }),
    h('div', { class: `verdict ${levelClass(r.level)}` }, h('p', { class: 'say', text: PHONE_LEVELS[r.level][0] }), h('p', { text: r.findings.length ? `${plural(r.findings.length, 'thing')} found.` : 'No warning signs. That is a good sign, not proof.' })),
    r.findings.some(f => f.id === 'spy_app') ? h('p', { class: 'note bad', text: 'A spy app was found. Think of the person\'s safety before anything is removed: whoever put it there may notice. Women can call 181, anyone in danger 112. Talk where the phone cannot hear you.' }) : null,
    explainBox({ kind: 'scan', ref: s.id }, { token: () => token, title: ['Tell the owner simply', 'मालिक को आसान भाषा में बताएँ', 'Maalik ko aasaan bhasha mein batayein'] }),
    h('div', { class: 'duo lab' }, h('div', {}, h('h2', { text: 'What was found' }), r.findings.length ? h('ol', { class: 'found' }, r.findings.map(f => h('li', { class: levelClass(f.level) }, h('b', { text: FINDINGS[f.id].title[0] }), f.detail ? h('span', { class: 'mono', text: f.detail }) : null, h('p', { text: FINDINGS[f.id].why[0] }), h('p', { class: 'do', text: FINDINGS[f.id].act[0] })))) : h('p', { text: 'Nothing.' }),
      rec.phone.unanswered.length ? h('p', { class: 'small', text: `This phone did not answer: ${[...new Set(rec.phone.unanswered.map(x => READS.find(q => q.id === x).what))].join('; ')}. Look at these by hand.` }) : null),
    h('div', {}, h('h2', { text: 'What the AI says' }), ai)),
    main.length ? h('div', {}, h('h2', { text: 'Apps that need a look' }), h('div', { class: 'studies' }, main.map(a => appItem(a, s)))) : null,
    r.files.length ? h('div', {}, h('h2', { text: 'App files lying on the phone' }), h('div', { class: 'studies' }, r.files.map(f => h('details', { class: `study app-row ${levelClass(f.level)}` }, h('summary', {}, h('span', { class: 'name', text: f.name }), h('span', { class: 'gist keep', text: `${f.label || 'No name'}. ${FAMILIES[f.family][0]}.` }), h('span', { class: 'tags' }, h('span', { class: `badge ${levelClass(f.level)}`, text: APP_LEVELS[f.level][0] }))), h('div', { class: 'study-body' }, reasonList(f.reasons, EN), h('dl', { class: 'kvs' }, [['Where', f.path], ['Package', f.package], ['SHA-256', f.sha256 || 'not known']].flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { class: 'mono', text: v })]))))))) : null,
    others.length ? h('details', { class: 'facts' }, h('summary', { text: `Weak signs only (${others.length})` }), h('div', { class: 'in' }, h('ul', { class: 'rows' }, others.map(a => h('li', {}, h('b', { text: a.label || a.package }), h('p', { class: 'small', text: `Installed ${phoneTime(a.first)}. ${a.reasons.map(x => REASONS[x.id][1][0]).join('; ')}.` })))))) : null,
    r.timeline.length ? h('details', { class: 'facts', open: r.timeline.some(x => x.near) }, h('summary', { text: `When apps were installed${rec.phone.incident ? `, against ${day(rec.phone.incident)}` : ''}` }), h('div', { class: 'in' }, h('ol', { class: 'line' }, r.timeline.slice(0, 40).map(x => h('li', { class: `${levelClass(x.level)}${x.near ? ' near' : ''}` }, h('time', { text: phoneTime(x.at) }), h('span', { text: x.label || x.package }), x.near ? h('small', { text: 'around the fraud' }) : null))), h('p', { class: 'small', text: 'Times as the phone\'s own clock gave them.' }))) : null,
    h('h2', { class: 'noprint', text: 'For the file' }),
    draft('report', 'Report, ready to copy', s.drafts.report), draft('cert', 'Helper for the electronic evidence certificate', s.drafts.certificate),
    h('details', { class: 'facts' }, h('summary', { text: 'Record of the scan' }), h('div', { class: 'in' }, h('dl', { class: 'kvs' }, [['Basis', rec.consent.basis === 'order' ? rec.consent.order : `${rec.consent.owner} agreed${rec.consent.present ? ' and was present' : ''}`], ['Purpose', rec.consent.purpose || 'not written'], ['Tools', `${rec.tool}, adb ${rec.adb || 'not known'}, rules ${r.rules}, spy list of ${rec.spy_list}`], ['Fingerprint', `SHA-256 ${s.sha256}`]].flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { class: k === 'Fingerprint' ? 'mono' : null, text: v })])),
      h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Question', 'Answered', 'SHA-256 of the answer'].map(x => h('th', { scope: 'col', text: x })))), h('tbody', {}, rec.commands.map(c => h('tr', {}, h('td', {}, h('code', { text: c.cmd })), h('td', { text: c.ok ? 'yes' : 'no' }), h('td', { class: 'mono hash', text: c.sha256 || '' })))))),
      rec.copied.length ? h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Copied app', 'Kept as', 'SHA-256'].map(x => h('th', { scope: 'col', text: x })))), h('tbody', {}, rec.copied.map(c => h('tr', {}, h('td', { class: 'mono', text: c.package || c.path }), h('td', { class: 'mono', text: c.kept || c.error || '' }), h('td', { class: 'mono hash', text: c.sha256 || '' })))))) : null)),
    h('form', { class: 'panel noprint', onsubmit: e => { e.preventDefault(); run(async () => { await act('update', { id: s.id, case_id: which.value || null, note: note.value }); done('Saved.'); }); } }, h('div', { class: 'field' }, h('label', { for: 'case', text: 'Case' }), which), h('div', { class: 'field' }, h('label', { for: 'note', text: 'Note' }), note), h('div', { class: 'row' }, h('button', { class: 'btn', type: 'submit', text: 'Save' }), s.case ? h('a', { class: 'btn line', href: `/cases#case=${s.case.id}`, text: `Open ${s.case.ref}` }) : null, h('span', { class: 'grow' }), removeButton(s.id))));
}
// Two presses instead of a pop-up question.
function removeButton(id) {
  const b = h('button', { class: 'btn small danger', type: 'button', text: 'Delete this scan' }); let sure = false;
  b.addEventListener('click', () => { if (!sure) { sure = true; b.textContent = 'Press again to delete for good'; setTimeout(() => { sure = false; b.textContent = 'Delete this scan'; }, 4000); return; } run(async () => { await call(`?id=${id}`, { method: 'DELETE' }); location.hash = 'scans'; }, b); });
  return b;
}

// ---- The AI model ----
const HOWS = { chosen: 'you chose it', tested: 'best in the test', settings: 'named in .env.local', fits: 'fits this computer', large: 'larger than this computer holds well, so it will be slow' }, NONE = { off: 'No AI is set up. Run start.bat, or set OLLAMA_MODEL=auto in .env.local and start again.', switched_off: 'Switched off.', not_running: 'Ollama is not running. Start it and open this page again.', no_model: 'Ollama runs, but no model is installed. Download one below.', cannot_see: 'No installed model can look at pictures. gemma3:4b and gemma4 can.' };
async function models() { drawModels(await call('?view=models')); }
function drawModels(m) {
  const local = m.provider === 'ollama' && m.local, box = h('div'), reload = async () => drawModels(await call('?view=models'));
  // jobs: one or more pieces of work, one after another, with one progress line for all of them.
  const working = async (...jobs) => {
    try { for (const [body, text] of jobs) { const x = meter(text); clear(box).append(x.el); x.el.scrollIntoView({ block: 'nearest' }); await follow(body, l => x.step(l.what && jobs.length > 1 ? { ...l, what: `${body.model}: ${l.what}` } : l)); } }
    finally { clear(box); await reload().catch(() => {}); }
  };
  const job = key => {
    const now = m.now[key], s = h('select', { id: `job-${key}` }, h('option', { value: 'auto', text: 'Auto: the best one here' }), h('option', { value: 'off', text: 'Off: rules and written answers only' }), m.installed.filter(x => (key !== 'explain' || !x.loose) && (key !== 'see' || x.can.includes('vision'))).map(x => h('option', { value: x.name, text: `${x.name}${x.loose ? ' (safety training removed)' : ''}` })));
    s.value = [...s.options].some(o => o.value === m.choices[key]) ? m.choices[key] : 'auto';
    s.addEventListener('change', () => run(async () => { drawModels(await act('choose', { task: key, model: s.value })); done('Saved.'); }, s));
    return h('div', { class: 'field' }, h('label', { for: `job-${key}`, text: m.tasks[key] }), m.provider === 'gateway' ? h('p', { text: `${now.label}, a hosted model named in the project settings.` }) : s, h('p', { class: 'hint', text: now.ready ? `In use now: ${now.label}${HOWS[now.how] ? `, ${HOWS[now.how]}` : ''}.` : NONE[now.how] || 'Not ready.' }));
  };
  const mark = (n, word) => h('span', { class: `score ${n >= 75 ? 'good' : n >= 50 ? 'fair' : 'poor'}`, text: `${word} ${n}%` });
  const pull = x => (x.here ? h('span', { class: 'badge on', text: 'Installed' }) : local && x.pull ? btn('Download', () => working([{ action: 'pull', model: x.pull }, `Downloading ${x.name}`]), 'btn small') : null);
  const test = x => [{ action: 'test', model: x.name }, `Testing ${x.name}`];
  show(h('div', { class: 'duo lab' }, h('div', {}, h('h2', { text: 'Which model does what' }), h('div', { class: 'panel' }, Object.keys(m.tasks).map(job)), box,
    h('p', { class: 'small', text: m.provider === 'gateway' ? 'Text goes to a hosted model.' : `Models run on this computer. Nothing leaves it.${m.memory ? ` It has ${m.memory} GB of memory.` : ''}` })),
  h('div', {}, h('h2', { text: 'Installed here' }), m.installed.length ? h('ul', { class: 'rows' }, m.installed.map(x => h('li', {}, h('b', { text: x.name }), h('p', { class: 'small', text: `${x.gb} GB. ${x.can.includes('tools') ? 'Calls tools by itself, good for the agent. ' : 'Does not call tools by itself; the agent works with it in a simpler way. '}${x.can.includes('vision') ? 'Can read pictures. ' : ''}${x.large ? 'May be too large for this computer. ' : ''}${x.loose ? 'Safety training removed: only for investigation, and never chosen by auto.' : ''}`.trim() }), x.test ? h('p', { class: 'scores' }, mark(x.test.apps, 'Apps'), mark(x.test.words, 'Explaining'), Number.isFinite(x.test.steps) ? mark(x.test.steps, 'Agent') : null, h('span', { class: 'small', text: `${(x.test.ms / 1000).toFixed(1)} s a task, tested ${day(x.test.at)}` })) : null,
    x.test ? h('details', {}, h('summary', { text: 'Answers in the test' }), h('ul', { class: 'pts' }, x.test.rows.map(q => h('li', { text: `${q.title}: ${q.ok ? 'good' : 'not good enough'} (${q.why})` })))) : null, local ? h('div', { class: 'acts' }, btn(x.test ? 'Test again' : 'Test it', () => working(test(x)), 'txt')) : null))) : h('p', { text: NONE[m.now.explain.how] || 'None.' }),
    local && m.installed.length > 1 ? h('div', { class: 'row' }, btn('Test all, so that auto can choose', () => working(...m.installed.filter(q => !q.loose).map(test)), 'btn')) : null,
    h('p', { class: 'small', text: 'The test gives each model the same twelve small tasks: five made-up apps with a known answer, one scam explained in English, Hindi and Hinglish, and four choices of the next step for the agent. This program marks the answers, not another AI.' }))),
  h('h2', { text: 'Suggested for this work' }), h('ul', { class: 'rows' }, m.suggested.map(x => h('li', { class: 'pick-row' }, h('div', {}, h('b', { text: x.name }), h('p', { class: 'small', text: `${x.size} GB to download${x.large ? '. More than this computer can hold well' : ''}. ${x.note}` })), pull(x)))),
  h('h2', { text: 'The 27 models for offensive security' }), h('p', { class: 'small', text: 'From the list by Joas A. Santos, September 2026, with sizes and licences as printed there. Most were made for attack work, so test one before you rely on it. Any of them can be used here once it is in Ollama. For the 13 whose safety training was removed there is no download button: they are not used to talk to victims, and you gain nothing from them for reading apps.' }),
  h('div', { class: 'scroll' }, h('table', { class: 'models' }, h('thead', {}, h('tr', {}, ['', 'Model', 'Size', 'Graphics memory', 'Licence', 'Here'].map(x => h('th', { scope: 'col', text: x })))), h('tbody', {}, m.listed.map(x => h('tr', {}, h('td', { class: 'num', text: String(x.n) }), h('td', {}, h('b', { text: x.name }), x.repo || x.pull ? h('a', { class: 'small', href: `https://huggingface.co/${x.repo || x.pull.replace(/^hf\.co\//, '').split(':')[0]}`, rel: 'noopener', target: '_blank', text: x.repo || x.pull.replace(/^hf\.co\//, '') }) : null, x.note ? h('p', { class: 'small', text: x.note }) : null), h('td', { text: x.size }), h('td', { text: x.memory ? `${x.memory} GB` : 'a server' }), h('td', { text: x.licence }), h('td', {}, x.loose && !x.here ? h('span', { class: 'small', text: 'Safety training removed' }) : pull(x) || h('span', { class: 'small', text: x.pull ? 'Ready file exists' : 'No ready file' }), x.large && !x.here && !x.loose ? h('p', { class: 'small', text: 'Too large here' }) : null)))))));
}

$('login').addEventListener('submit', e => { e.preventDefault(); token = $('token').value.trim(); if (token) open(); });
$('logout').addEventListener('click', () => lock());
for (const b of document.querySelectorAll('[data-go]')) b.addEventListener('click', () => { if (location.hash.slice(1) === b.dataset.go) route(); else if (b.dataset.go) location.hash = b.dataset.go; else { history.pushState(null, '', location.pathname); route(); } });
addEventListener('hashchange', () => { if (token) { say(''); route(); } }); addEventListener('popstate', () => { if (token && !location.hash) route(); });
if (token) open();
