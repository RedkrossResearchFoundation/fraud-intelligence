// Reviewer area. Everything shown here comes from people outside, so it is always written as text, never as HTML.
import { $, h, clear, api, RISK_WORDS } from './ui.js';

const STATUSES = [['new', 'New'], ['reviewed', 'Reviewed'], ['useful', 'Useful for the matrix'], ['rejected', 'Rejected']];
const LOSS = { not_said: 'Not said', none: 'No loss', under_10k: 'Under ₹10,000', '10k_to_1l': '₹10,000 to ₹1 lakh', '1l_to_10l': '₹1 lakh to ₹10 lakh', over_10l: 'Over ₹10 lakh' };
let token = '', offset = 0, patterns = [];
const error = $('error');
const say = message => { error.textContent = message; error.hidden = !message; };
const call = (path, options = {}) => api(path, { ...options, token });
const when = iso => { try { return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }); } catch { return iso; } };

try { token = sessionStorage.getItem('admin-token') || ''; } catch { /* storage is optional */ }

function lock(message = '') {
  token = '';
  try { sessionStorage.removeItem('admin-token'); } catch { /* storage is optional */ }
  $('app').hidden = true; $('login').hidden = false; $('token').value = '';
  say(message);
}

async function open() {
  say('');
  try {
    const [health, meta] = await Promise.all([api('/api/health'), api('/api/meta')]);
    patterns = meta.patterns;
    await loadSummary();
    try { sessionStorage.setItem('admin-token', token); } catch { /* storage is optional */ }
    clear($('health')).append(
      h('span', { class: `badge ${health.features.database ? 'on' : 'off'}`, text: `Database ${health.features.database ? 'connected' : 'off'}` }), ' ',
      h('span', { class: `badge ${health.features.ai ? 'on' : 'off'}`, text: `AI second opinion ${health.features.ai ? 'on' : 'off'}` }));
    $('login').hidden = true; $('app').hidden = false;
    clear($('r-pattern')).append(h('option', { value: '', text: 'None' }), ...patterns.map(p => h('option', { value: p.key, text: p.name })));
    await loadReports(true);
  } catch (err) {
    if (err.status === 401 || err.status === 429 || err.status === 503) lock(err.message); else say(err.message);
  }
}

async function loadSummary() {
  const s = await call('/api/admin/reports?view=summary');
  const stat = (n, label) => h('div', { class: 'stat' }, h('b', { text: String(n) }), h('span', { text: label }));
  clear($('stats')).append(stat(s.total, 'Reports'), stat(s.last_7_days, 'Last 7 days'), stat(s.by_status.new || 0, 'New'),
    stat(s.by_status.useful || 0, 'Useful'), ...s.by_pattern.slice(0, 2).map(p => stat(p.count, p.name)));
}

function reportCard(r) {
  const a = r.analysis || {};
  const names = (a.patterns || []).map(k => patterns.find(p => p.key === k)?.name || k);
  const ind = r.indicators || {};
  const line = (label, value) => (value ? h('p', { class: 'kv' }, h('b', { text: label }), value) : null);
  const status = h('select', { 'aria-label': 'Status' }, STATUSES.map(([v, t]) => h('option', { value: v, text: t, selected: v === r.status })));
  const note = h('input', { type: 'text', maxlength: '1000', placeholder: 'Reviewer note', value: r.admin_note || '', 'aria-label': 'Reviewer note' });
  let card;
  const save = h('button', { class: 'btn small', type: 'button', text: 'Save' });
  save.addEventListener('click', async () => {
    save.disabled = true;
    try { await call('/api/admin/reports', { method: 'PATCH', body: { id: r.id, status: status.value, admin_note: note.value } }); save.textContent = 'Saved'; await loadSummary(); }
    catch (err) { say(err.message); } finally { save.disabled = false; }
  });
  // Deleting takes two presses, so one slip does not remove a report.
  const del = h('button', { class: 'btn small danger', type: 'button', text: 'Delete' });
  del.addEventListener('click', async () => {
    if (del.dataset.armed !== 'yes') { del.dataset.armed = 'yes'; del.textContent = 'Press again to delete for good'; return; }
    try { await call(`/api/admin/reports?id=${encodeURIComponent(r.id)}`, { method: 'DELETE' }); card.remove(); await loadSummary(); }
    catch (err) { say(err.message); }
  });
  card = h('article', { class: 'item' },
    h('div', { class: 'top' },
      h('span', { class: `badge ${a.risk || 'none'}`, text: RISK_WORDS[a.risk] || 'Not scored' }),
      h('span', { text: when(r.created_at) }), h('span', { text: `· ${r.channel.replace('_', ' ')}` }),
      h('span', { text: `· ${LOSS[r.loss_band] || r.loss_band}` }), r.state ? h('span', { text: `· ${r.state}` }) : null,
      h('span', { text: `· ref ${r.id.slice(0, 8).toUpperCase()}` })),
    h('p', { class: 'body', text: r.description }),
    line('Matched', names.join(', ')), line('Techniques', (a.techniques || []).join(', ')),
    line('Phones', (ind.phones || []).join(', ')), line('Payment IDs', (ind.payment_ids || []).join(', ')), line('Links', (ind.links || []).join(', ')),
    line('Contact', r.contact_email),
    h('div', { class: 'act' }, status, note, save, del));
  return card;
}

async function loadReports(fresh) {
  if (fresh) { offset = 0; clear($('reports')); }
  const status = $('filter').value;
  const data = await call(`/api/admin/reports?limit=20&offset=${offset}${status ? `&status=${status}` : ''}`);
  $('reports').append(...data.reports.map(reportCard));
  offset += data.reports.length;
  $('total').textContent = `${offset} of ${data.total}`;
  $('more').hidden = offset >= data.total;
  if (!data.total) $('reports').append(h('p', { class: 'small', text: 'No reports here yet.' }));
}

async function loadRules() {
  const { rules } = await call('/api/admin/rules');
  clear($('rules'));
  if (!rules.length) $('rules').append(h('p', { class: 'small', text: 'No extra rules yet. The built-in rules are always on.' }));
  for (const r of rules) {
    const toggle = h('button', { class: 'btn small', type: 'button', text: r.enabled ? 'Turn off' : 'Turn on' });
    toggle.addEventListener('click', async () => { try { await call('/api/admin/rules', { method: 'PATCH', body: { id: r.id, enabled: !r.enabled } }); await loadRules(); } catch (err) { say(err.message); } });
    const del = h('button', { class: 'btn small danger', type: 'button', text: 'Delete' });
    del.addEventListener('click', async () => {
      if (del.dataset.armed !== 'yes') { del.dataset.armed = 'yes'; del.textContent = 'Press again to delete'; return; }
      try { await call(`/api/admin/rules?id=${encodeURIComponent(r.id)}`, { method: 'DELETE' }); await loadRules(); } catch (err) { say(err.message); }
    });
    $('rules').append(h('article', { class: 'item' },
      h('div', { class: 'top' }, h('span', { class: `badge ${r.enabled ? 'on' : 'off'}`, text: r.enabled ? 'On' : 'Off' }), h('span', { text: `weight ${r.weight}` }),
        r.pattern_key ? h('span', { text: `· ${patterns.find(p => p.key === r.pattern_key)?.name || r.pattern_key}` }) : null,
        r.technique_ids.length ? h('span', { text: `· ${r.technique_ids.join(', ')}` }) : null),
      h('p', { class: 'body' }, h('b', { text: `“${r.phrase}”` })), h('p', { class: 'kv', text: r.label }),
      h('div', { class: 'act' }, toggle, del)));
  }
}

function tab(name) {
  for (const t of ['reports', 'rules']) { $(`view-${t}`).hidden = t !== name; $(`tab-${t}`).setAttribute('aria-selected', String(t === name)); }
  say('');
  (name === 'rules' ? loadRules() : loadReports(true)).catch(err => say(err.message));
}

$('filter').append(h('option', { value: '', text: 'All reports' }), ...STATUSES.map(([v, t]) => h('option', { value: v, text: t })));
$('filter').addEventListener('change', () => loadReports(true).catch(err => say(err.message)));
$('more').addEventListener('click', () => loadReports(false).catch(err => say(err.message)));
$('tab-reports').addEventListener('click', () => tab('reports'));
$('tab-rules').addEventListener('click', () => tab('rules'));
$('logout').addEventListener('click', () => lock());
$('login').addEventListener('submit', (event) => { event.preventDefault(); token = $('token').value.trim(); if (token) open(); else say('Enter the admin token.'); });
$('rule-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  say('');
  try {
    await call('/api/admin/rules', { method: 'POST', body: { phrase: $('r-phrase').value, label: $('r-label').value, weight: $('r-weight').value, pattern_key: $('r-pattern').value, technique_ids: $('r-techniques').value } });
    $('r-phrase').value = ''; $('r-label').value = ''; $('r-techniques').value = '';
    await loadRules();
  } catch (err) { say(err.message); }
});
if (token) open();
