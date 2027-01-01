// The part of a case on the agent desk that asks the AI employees, the Python engines (lib/engines.js). The engines keep the whole report; here stands the short of it.
import { h, clear, spell, pace, usualRun } from './ui.js';

const many = (n, one, more = `${one}s`) => `${Number(n).toLocaleString('en-IN')} ${n === 1 ? one : more}`;
const VERDICT = { supported: 'The AI agrees', weak: 'The AI finds the proof weak', contradicted: 'The AI disagrees', cannot_tell: 'The AI cannot judge this from words' };
const BADGE = { confirmed: 'low', probable: '', possible: 'medium', doubtful: 'high' };

export function enginesPanel({ id, call, follow, can, btn, more, AG }) {
  const box = h('section', { class: 'panel engines' }, h('h2', { text: 'AI employees' }), h('p', { class: 'small', text: 'Asking whether the employees are at work.' })), body = h('div'), out = h('div', { class: 'out' });
  const KIND = { fact: 'fact', observation: 'observation', claim: 'what a source claims', inference: 'worked out', hypothesis: 'an explanation to test', choice: 'a choice' };
  const find = f => h('li', { class: `e${f.level}` }, h('p', { text: f.text }), h('p', { class: 'small' }, h('span', { class: `badge ${BADGE[f.grade]}`, text: f.grade }), ` ${KIND[f.type] || ''} ${f.engine}`, f.dispute ? '. The AI disagrees, so look at this yourself.' : ''),
    more('Proof and checks', f.quote ? h('p', {}, h('q', { text: f.quote }), f.source ? `, from ${f.source}` : '') : h('p', { text: f.source ? `Worked out from ${f.source}.` : 'Worked out from the whole material.' }), f.checks.map(c => h('p', { text: `${c.ok ? 'Passed' : 'Failed'}: ${c.what}${c.why ? `. ${c.why}` : ''}.` })), f.ai ? h('p', { text: `${VERDICT[f.ai.verdict]}${f.ai.why ? `: ${f.ai.why}` : '.'}` }) : h('p', { text: 'No AI has looked at this one.' })));

  function show(r) {
    clear(out).append(...[
      h('div', { class: `verdict ${['low', 'medium', 'high'][r.level]}` }, h('span', { class: 'tag', text: ['Nothing alarming', 'Something to look at', 'Important findings'][r.level] }), h('p', { class: 'say', text: r.lead }), h('p', { class: 'small', text: `${r.ai.ready ? `${r.ai.model} judged ${many(r.ai.judged, 'finding')}${r.ai.left ? `, and did not read ${r.ai.left}` : ''}.` : `Checked by code only. ${r.ai.why}`} ${r.live ? 'Public sources were asked.' : 'No public source was asked.'}` })),
      h('p', { class: 'small', text: `Task: ${r.objective} ${r.mode} The work ended because: ${r.stop[0].toLowerCase()}${r.stop.slice(1)}` }),
      r.jarvis.length ? more('What the team can tell you', h('ul', { class: 'plainlist' }, r.jarvis.map(a => h('li', {}, h('b', { text: `${a.question} ` }), a.answer)))) : null,
      r.next.length ? h('div', {}, h('h3', { text: 'What to do next' }), h('ol', { class: 'plainlist' }, r.next.map(x => h('li', {}, h('b', { text: /[.!?]$/.test(x.what) ? x.what : `${x.what}.` }), ` ${x.why}`)))) : null,
      r.review.length ? h('div', {}, h('h3', { text: 'What a person has to check' }), h('ul', { class: 'plainlist' }, r.review.map(x => h('li', { text: x })))) : null,
      r.summary.length ? h('div', { class: 'said' }, r.summary.map(s => h('p', { text: `${s.text} (${s.facts.join(', ')})` }))) : null,
      r.top.length ? h('div', {}, h('h3', { text: 'Read this first' }), h('ul', { class: 'efinds' }, r.top.slice(0, 8).map(find))) : null,
      r.choices.length ? h('div', {}, h('h3', { text: 'What can be decided now' }), h('ul', { class: 'plainlist' }, r.choices.map(f => h('li', { text: f.text })))) : null,
      r.keys.length ? more('Numbers and addresses that stand out', h('ul', { class: 'plainlist' }, r.keys.map(k => h('li', {}, h('b', { text: k.value }), ` (${many(k.engines.length, 'engine')}): ${k.why}`)))) : null,
      r.needs.length ? more('What would help next', h('ul', { class: 'plainlist' }, r.needs.map(n => h('li', { text: n })))) : null,
      more(`Who worked on this case: ${many(r.team.staff, 'employee')}`, h('p', { class: 'small', text: `${r.team.chief} picked ${many(r.team.staff, 'employee')} from ${many(r.team.departments, 'department')}. ${r.team.stayed} had nothing to work on.` }), r.team.handovers.length ? h('ul', { class: 'plainlist' }, r.team.handovers.map(x => h('li', { text: x }))) : null, h('ul', { class: 'plainlist' }, r.sure.map(x => h('li', { text: x }))), h('ul', { class: 'plainlist' }, r.limits.map(x => h('li', { text: x })))),
      r.changed ? h('p', { class: 'small', text: `Since the last run of this case: ${many(r.changed.new.length, 'new finding')}, ${many(r.changed.gone.length, 'finding')} gone, ${r.changed.same} unchanged.` }) : null,
      r.timing?.steps.length ? more(`It took ${spell(r.seconds * 1000)}. Where the time went`, h('ul', { class: 'plainlist' }, r.timing.steps.map(x => h('li', { text: `${x.what}: ${spell(x.seconds * 1000)}` }))), r.timing.slowest.length ? h('p', { class: 'small', text: `Slowest employees: ${r.timing.slowest.map(x => `${x.code} ${spell(x.ms)}`).join(', ')}.` }) : null) : r.seconds ? h('p', { class: 'small', text: `It took ${spell(r.seconds * 1000)}.` }) : null,
      r.outside?.asked.length ? h('p', { class: 'small', text: `Tools that were asked: ${r.outside.asked.map(x => `${x.tool} (${many(x.questions, 'question')}${x.by ? `, by ${x.by}` : ''})`).join('; ')}. What a tool says is a claim, never a fact by itself.` }) : null,
      h('p', {}, h('a', { href: r.page, target: '_blank', rel: 'noopener', text: 'Open the whole report, employee by employee' }), ', or ', h('a', { href: r.board, target: '_blank', rel: 'noopener', text: 'follow the traces on the board' }), '. Both open only on the computer where the engines run.')
    ].filter(Boolean));
  }

  async function start(live, all) {
    const now = h('p', { class: 'now', role: 'status', text: 'Sending the case' }), bar = h('progress', { max: '147', value: '0', 'aria-label': 'Employees that are done' }), time = h('p', { class: 'small' });
    clear(out).append(h('div', { class: 'working' }, now, bar, time));
    const tick = pace(time, guessMs(live));
    try {
      const last = await follow({ action: 'engines', case_id: id, live, all }, e => {
        if (e.type === 'engine') { bar.max = e.of; bar.value = e.done; now.textContent = `Employee ${e.done} of ${e.of}: ${e.code}`; tick.step('engine', e.done, e.of); }
        if (e.type === 'ai') { bar.max = e.of; bar.value = e.done; now.textContent = `The AI checks the findings: ${e.done} of ${e.of}`; tick.step('ai', e.done, e.of); }
      });
      tick.stop();
      if (last?.type === 'done') { show(last.report); draw(); }
    } catch (err) { tick.stop(); clear(out); throw err; }
  }

  let known = { history: [], ai: false };
  const guessMs = live => { const u = usualRun(known.history, { ai: known.ai, live }); return u ? u.seconds * 1000 : 0; };
  async function draw() {
    const s = await call(`${AG}?view=engines&case=${id}`).catch(err => ({ ready: false, why: err.message }));
    known = { history: s.history || [], ai: !!s.ai?.ready };
    if (!s.ready) { clear(body).append(h('p', { text: s.why }), h('div', { class: 'row' }, btn('Look again', draw, 'btn small line'))); return; }
    const live = h('input', { type: 'checkbox' }), all = h('input', { type: 'checkbox' }); all.disabled = !s.ai.ready;
    clear(body).append(...[
      h('p', { class: 'small', text: `Each employee looks at the story and the files from its own field and shows its proof. ${s.ai.ready ? `Every important finding is then checked by ${s.ai.model}.` : `Findings are checked by code only. ${s.ai.why}`}${s.missing.length ? ` Not installed: ${s.missing.join(', ')}.` : ''}` }),
      can ? h('div', { class: 'choices' }, h('label', { class: 'check' }, live, h('span', { text: 'Ask public sources too. Only the number, address or domain in question is sent' })), h('label', { class: 'check' }, all, h('span', { text: 'Let the AI check every finding (takes longer)' }))) : null,
      can ? h('div', { class: 'row' }, btn('Give the case to the team', () => start(live.checked, all.checked), 'btn primary')) : null,
      can ? h('p', { class: 'small', text: guessMs(false) ? `A run like this took about ${spell(guessMs(false), true)} on this computer before. The time is shown while it runs.` : 'No earlier run to learn from yet. By code alone a case takes seconds, with a model on this computer it can take some minutes. The time is shown while it runs.' }) : null,
      h('p', { class: 'small' }, h('a', { href: `${s.page}/board`, target: '_blank', rel: 'noopener', text: 'Board' }), ' for following traces by hand, ', h('a', { href: `${s.page}/tools`, target: '_blank', rel: 'noopener', text: 'tools, people and log' }), ' for attaching Shodan, VirusTotal and other services.'),
      s.runs.length ? h('p', { class: 'small' }, 'Earlier: ', s.runs.map((r, i) => [i ? ', ' : '', h('button', { type: 'button', class: 'linky', text: new Date(r.made).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }), onclick: async () => show((await call(`${AG}?view=engines-report&id=${r.id}`)).report) })])) : null
    ].filter(Boolean));
  }
  clear(box).append(h('h2', { text: 'AI employees' }), body, out); draw();
  return box;
}
