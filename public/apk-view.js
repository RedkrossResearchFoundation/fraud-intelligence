// Shows what an app file is, on the public phone check and on the forensics desk. The file is read in this browser and goes nowhere.
import { say } from './help-text.js';
import { h, clear } from './ui.js';
import { readApk, ApkError } from './apk.js';
import { judgeApp, appSteps, APP_STEPS, APP_LEVELS, FAMILIES, REASONS } from './phone-rules.js';
import { PHONE_UI } from './phone-text.js';

const MAX = 400 * 1024 * 1024;
export const levelClass = n => ['none', 'low', 'medium', 'high'][n];
const size = n => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

// A place to choose or drop one file. onFacts(facts) is called when it has been read.
export function fileBox(lang, onFacts) {
  const t = k => say(PHONE_UI[k], lang), input = h('input', { type: 'file', id: 'apkFile', class: 'pick' }), msg = h('p', { class: 'note bad', role: 'alert', hidden: true }), bar = h('progress', { max: '1', value: '0', 'aria-label': t('reading') }), wait = h('p', { class: 'reading', role: 'status', hidden: true }, h('span', { text: `${t('reading')}… ` }), bar);
  const box = h('div', { class: 'drop' }, h('label', { for: 'apkFile', class: 'btn primary', text: t('drop') }), input, h('p', { class: 'hint', text: t('dropHint') }), wait, msg);
  let busy = false;
  async function take(file) {
    if (!file || busy) return;
    busy = true; msg.hidden = true; wait.hidden = false; bar.value = 0;
    try {
      if (file.size > MAX) throw new RangeError('big');
      const facts = await readApk(await file.arrayBuffer(), { name: file.name, progress: v => { bar.value = v; } });
      wait.hidden = true; onFacts(facts);
    } catch (err) {
      if (!(err instanceof ApkError) && !(err instanceof RangeError)) console.error(err);
      wait.hidden = true; msg.textContent = t(err.message === 'big' ? 'big' : 'notApp'); msg.hidden = false;
    } finally { busy = false; input.value = ''; }
  }
  input.addEventListener('change', () => take(input.files[0]));
  box.addEventListener('dragover', e => { e.preventDefault(); box.classList.add('over'); });
  box.addEventListener('dragleave', () => box.classList.remove('over'));
  box.addEventListener('drop', e => { e.preventDefault(); box.classList.remove('over'); take(e.dataTransfer.files[0]); });
  return box;
}

export const copyButton = (text, lang = 'en', cls = 'btn small line') => { const b = h('button', { class: cls, type: 'button', text: say(PHONE_UI.copy, lang) }); b.addEventListener('click', async () => { try { await navigator.clipboard.writeText(typeof text === 'function' ? text() : text); b.textContent = say(PHONE_UI.copied, lang); } catch { /* the text can still be selected by hand */ } setTimeout(() => { b.textContent = say(PHONE_UI.copy, lang); }, 1600); }); return b; };

export const reasonList = (reasons, lang) => h('ul', { class: 'why-list' }, reasons.map(r => h('li', { class: `w${r.weight >= 5 ? 3 : r.weight >= 3 ? 2 : 1}` }, h('b', { text: say(REASONS[r.id][1], lang) }), r.detail ? h('span', { class: 'mono', text: ` ${r.detail}` }) : null, h('p', { text: say(REASONS[r.id][2], lang) }))));

// The facts as plain lines, for a complaint, the police or a second opinion.
export function factLines(f, j) {
  const L = [`App: ${f.label || '(no name)'}`, `Package: ${f.package}`, `Version: ${f.version || '-'}, built for Android level ${f.target_sdk ?? '-'}`];
  if (f.file?.name) L.push(`File: ${f.file.name}, ${size(f.file.size)}`);
  if (f.file?.sha256) L.push(`SHA-256: ${f.file.sha256}`);
  for (const c of f.signing?.certs || []) L.push(`Signed by: ${c.subject || '(no name)'}, certificate SHA-256 ${c.sha256}`);
  L.push(`Result: ${APP_LEVELS[j.level][0]}. ${FAMILIES[j.family][0]}. Rules ${j.rules}`, `Signs: ${j.reasons.map(r => REASONS[r.id][1][0]).join('; ') || 'none'}`, `Permissions (${f.permissions.length}): ${f.permissions.map(p => p.replace('android.permission.', '')).join(', ') || 'none'}`);
  if (f.hosts?.length) L.push(`Web names in the code: ${f.hosts.map(x => x.host).join(', ')}`);
  if (f.addresses?.length) L.push(`Number addresses in the code: ${f.addresses.join(', ')}`);
  if (f.mentions?.length) L.push(`Found in the code: ${f.mentions.join(', ')}`);
  if (f.hidden?.length) L.push(`Packed inside: ${f.hidden.map(x => `${x.name} (${x.what})`).join(', ')}`);
  return L;
}

// extra: more elements to put under the steps (the "Explain simply" box, or the AI's reading on the desk).
export function appCard(facts, lang, { installed = false, onInstalled = null, extra = [] } = {}) {
  const t = k => say(PHONE_UI[k], lang), j = judgeApp(facts), steps = appSteps(j, installed).map(k => say(APP_STEPS[k], lang)), lines = factLines(facts, j).join('\n');
  const tick = onInstalled ? h('label', { class: 'check noprint' }, h('input', { type: 'checkbox', onchange: e => onInstalled(e.target.checked) }), h('span', { text: t('installed') })) : null;
  if (tick) tick.firstChild.checked = installed;
  return h('article', { class: 'app-card' },
    h('div', { class: `verdict ${levelClass(j.level)}` }, h('p', { class: 'tag', text: facts.label || facts.file?.name || t('noname') }), h('p', { class: 'say', text: say(APP_LEVELS[j.level], lang) }), j.level ? h('p', { text: `${t('behaves')}: ${say(FAMILIES[j.family], lang)}` }) : null),
    tick,
    h('section', { class: 'sec' }, h('h2', { text: t('what') }), h('ol', { class: 'first' }, steps.map(s => h('li', {}, h('p', { text: s }))))),
    ...extra,
    j.reasons.length ? h('section', { class: 'sec' }, h('h2', { text: t('why') }), reasonList(j.reasons, lang)) : null,
    h('p', { class: 'small', text: t('limits') }),
    h('details', { class: 'facts' }, h('summary', { text: t('details') }), h('div', { class: 'in' }, h('pre', { class: 'mono', lang: 'en', text: lines }), copyButton(lines, lang))));
}
export { clear };
