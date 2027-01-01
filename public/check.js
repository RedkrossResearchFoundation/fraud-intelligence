// Scam checker page: sends the text to /api/identify and shows the answer.
import { $, h, clear, api, safeUrl, RISK_WORDS, spell } from './ui.js';
import { explainBox } from './explain.js';

const EXAMPLES = [
  ['A "police" video call', 'I got a call from someone who said he is from the crime branch. He said a parcel in my name was seized with drugs and passports, kept me on a video call for hours, told me not to tell my family, and asked me to transfer my savings to a safe account for verification.'],
  ['KYC message with a link', 'Dear customer, your bank account will be blocked today. Update your KYC immediately: http://secure-kyc-update.xyz/login'],
  ['Easy part-time job', 'Part time job! Earn Rs 3000 to 8000 daily by liking YouTube videos. Message our HR on WhatsApp and join the Telegram task group.'],
  ['OTP from my bank', '482913 is your OTP for a transaction of Rs 500. Do not share it with anyone.']
];

const text = $('text'), result = $('result'), error = $('error'), go = $('go');
let localAi = null;   // set when a free model on this computer (Ollama) is ready

// A private install can run a free AI model on the same computer. When one is ready, offer it as an extra opinion.
api('/api/health').then(health => {
  const ai = health.ai || {};
  if (ai.provider !== 'ollama' || !ai.ready) return;
  localAi = ai;
  $('ai-label').textContent = `Also ask the AI model on this computer (${ai.model.replace(/^ollama\//, '')}). Free. It can take a minute, and the text does not leave this machine.`;
  $('ai-row').hidden = false;
}).catch(() => { /* the checker works without it */ });
const count = () => { $('count').textContent = `${text.value.length} / 4000`; };

for (const [name, sample] of EXAMPLES) {
  $('examples').append(h('button', { class: 'chip', type: 'button', text: name, onclick: () => { text.value = sample; count(); text.focus(); } }));
}
text.addEventListener('input', count);
$('reset').addEventListener('click', () => { text.value = ''; count(); result.hidden = true; error.hidden = true; text.focus(); });

const section = (title, ...kids) => h('div', { class: 'block' }, h('h2', { text: title }), ...kids);
const stepLink = s => h('a', { href: `/#${s.id}`, title: `${s.tactic} ${s.tactic_name}` }, h('b', { text: s.id }), ` ${s.name}`);

// Goes to the help page with the same words, through this tab's storage, never through the address.
const helpLink = sent => h('a', { class: 'btn', href: '/help', onclick: () => { try { sessionStorage.setItem('help-draft', sent); } catch { /* storage is optional */ } } }, 'This has happened to me: get help');

function show(r, sent) {
  clear(result);
  const level = r.risk.level;
  // Only sent when the site owner has switched it on (INTEL_PUBLIC_MATCH=1), and only for identifiers a reviewer confirmed.
  if (r.known && r.known.length) result.append(h('p', { class: 'note bad' }, h('b', { text: 'Named before in a complaint to us: ' }), `${r.known.map(k => `${k.shown} (${k.kind})`).join(', ')}. A reviewer confirmed it. Do not pay or reply until your bank or the police have checked it.`));
  result.append(h('div', { class: `verdict ${level}` },
    h('span', { class: 'tag', text: RISK_WORDS[level] }),
    h('span', { class: 'say', text: r.risk.summary })));
  result.append(explainBox({ kind: 'check', text: sent }));

  if (r.ai && r.ai.used) {
    result.append(h('p', { class: 'note' }, h('b', { text: `AI second opinion${r.ai.model ? ` (${r.ai.model})` : ''}: ` }), r.ai.explanation || 'No further comment.',
      r.ai.red_flags.length ? h('ul', {}, r.ai.red_flags.map(f => h('li', { text: f }))) : null));
  }

  if (r.red_flags.length) {
    result.append(section('Warning signs found', h('ul', { class: 'flags' }, r.red_flags.map(f =>
      h('li', {}, f.label, f.evidence ? h('q', { text: f.evidence }) : null)))));
  }

  result.append(section('What to do now', h('ol', { class: 'steps-list' }, r.next_steps.map(s => h('li', { text: s })))));

  if (r.patterns.length) {
    result.append(section('How this kind of scam runs', r.patterns.map(p => h('div', { class: 'card' },
      h('div', { class: 'meta', text: `Attack pattern · ${p.crime_name}` }),
      h('h4', { text: p.name }),
      h('p', { text: p.description }),
      h('div', { class: 'chain', 'aria-label': 'Steps of this pattern in the matrix' }, p.steps.map(stepLink))))));
  }

  // One real case per pattern, so the reader sees that such cases are looked into and what helped.
  const studies = r.patterns.map(p => p.case_study).filter((s, i, all) => s && all.findIndex(x => x && x.key === s.key) === i);
  if (studies.length) {
    result.append(section('A real case like this', studies.map(s => h('div', { class: 'card' },
      h('div', { class: 'meta', text: `${s.relation === 'direct' ? 'Case study' : 'Closest case'} · ${s.place} · ${s.year} · ${s.status_name}` }),
      h('h4', {}, s.sensitive ? s.title : h('a', { href: `/studies#${s.key}`, text: s.title })),
      s.noticed ? h('p', {}, h('b', { text: 'How it came out: ' }), s.noticed) : null,
      h('p', {}, h('b', { text: 'How it was investigated: ' }), s.investigation.join(' ')),
      h('p', {}, h('b', { text: 'Result: ' }), s.result),
      h('p', {}, h('b', { text: 'Lesson: ' }), s.lesson)))));
  }

  if (r.techniques.length) {
    result.append(section('Closest techniques in the matrix', r.techniques.map(t => h('div', { class: 'card' },
      h('div', { class: 'meta', text: `${t.id} · ${t.tactic_name}` }),
      h('h4', {}, h('a', { href: `/#${t.id}`, text: t.name })),
      h('p', { text: t.description }),
      h('dl', {},
        t.detection ? [h('dt', { text: 'How it shows' }), h('dd', { text: t.detection })] : null,
        t.mitigation ? [h('dt', { text: 'What stops it' }), h('dd', { text: t.mitigation })] : null,
        t.law ? [h('dt', { text: 'Indian law' }), h('dd', { text: t.law })] : null)))));
  }

  const links = (r.official_bodies || []).map(b => ({ ...b, url: safeUrl(b.url) })).filter(b => b.url);
  if (links.length) {
    result.append(section('Official help', h('ul', { class: 'links' }, links.map(b =>
      h('li', {}, h('a', { href: b.url, rel: 'noopener noreferrer', target: '_blank', text: b.label }))))));
  }

  result.append(h('div', { class: 'row' },
    h('a', { class: 'btn primary', href: '/report', onclick: () => { try { sessionStorage.setItem('report-draft', text.value); } catch { /* storage is optional */ } } }, 'Report this to RedKross'),
    helpLink(sent),
    h('a', { class: 'btn', href: '/' }, 'Open the attack matrix')));
  result.append(h('p', { class: 'small block', text: `${r.meta.note}${r.meta.truncated ? ' Only the first 4000 characters were checked.' : ''}` }));
  result.hidden = false;
  result.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

$('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  error.hidden = true;
  const value = text.value.trim();
  if (value.length < 10) { error.textContent = 'Paste the message, or describe what happened, in at least 10 characters.'; error.hidden = false; text.focus(); return; }
  const askAi = Boolean(localAi && $('ask-ai').checked);
  go.disabled = true; go.textContent = askAi ? 'Checking, and asking the AI…' : 'Checking…';
  const began = performance.now();
  try {
    show(await api('/api/identify', { method: 'POST', body: askAi ? { text: value, ai: true } : { text: value } }), value);
    // how long the check took, kept on the page with the verdict
    result.querySelector('.verdict')?.after(h('p', { class: 'hint', text: `Checked in ${spell(performance.now() - began)}${askAi ? ', with the AI model on this computer' : ', by the rules alone'}.` }));
  }
  catch (err) { error.textContent = err.message; error.hidden = false; }
  finally { go.disabled = false; go.textContent = 'Check this'; }
});
count();
