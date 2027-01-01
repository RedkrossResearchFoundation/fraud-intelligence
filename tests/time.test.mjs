// How long things take: the words for a length of time, the name under which a piece of work is remembered, and the usual time of a run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spell, middle, workName, usualRun, clock } from '../public/ui.js';
import { spell as deskSpell, usual } from '../engines/intel_engines/web/kit.js';

test('a length of time is written in plain words', () => {
  for (const say of [spell, deskSpell]) {
    assert.equal(say(40), '0.04 s');
    assert.equal(say(420), '0.4 s');
    assert.equal(say(4200), '4.2 s');
    assert.equal(say(43000), '43 s');
    assert.equal(say(125000), '2 min 5 s');
    assert.equal(say(120000), '2 min');
    assert.equal(say(3840000), '1 h 4 min');
    assert.equal(say(3), 'under 0.01 s');
    assert.equal(say(-5), 'under 0.01 s');
    assert.equal(say('nonsense'), 'under 0.01 s');
    // a guess is rounded, so that it does not look more exact than it is
    assert.equal(say(300, true), 'a second');
    assert.equal(say(7400, true), '7 s');
    assert.equal(say(43000, true), '45 s');
    assert.equal(say(125000, true), '2 min');
  }
});

test('the time of a piece of work is remembered under what was asked, never under what was typed', () => {
  assert.equal(workName('POST', '/api/check', { text: 'my OTP is 123456' }), 'POST /api/check');
  assert.equal(workName('POST', '/api/admin/agent?view=x&token=abc', { action: 'engines', case_id: 'c1' }), 'POST /api/admin/agent engines');
  assert.equal(workName('DELETE', '/api/admin/cases?id=7'), 'DELETE /api/admin/cases');
  assert.equal(middle([9, 1, 5]), 5);
  assert.equal(middle([]), 0);
  assert.equal(middle([4, NaN, 2]), 4);
  assert.equal(clock('anything')(), 0);                    // without a page there is no clock, and nothing breaks
});

test('the usual time of a run comes from the nearest earlier runs', () => {
  const h = [{ mode: 'balanced', ai: false, live: false, tools: false, seconds: 3 }, { mode: 'balanced', ai: false, live: false, tools: false, seconds: 5 }, { mode: 'balanced', ai: false, live: false, tools: false, seconds: 40 },
    { mode: 'everyone', ai: true, live: false, tools: false, seconds: 300 }, { mode: 'fast', ai: false, live: false, tools: true, seconds: 9 }, { mode: 'fast', ai: false, live: false, tools: false, seconds: 0 }];
  assert.deepEqual(usualRun(h, { mode: 'balanced' }), { seconds: 5, runs: 3, exact: true });
  assert.deepEqual(usual(h, { mode: 'balanced' }), { seconds: 5, runs: 3, exact: true });
  assert.deepEqual(usual(h, { mode: 'fast', tools: true }), { seconds: 9, runs: 1, exact: true });
  assert.deepEqual(usual(h, { mode: 'verification', ai: true }), { seconds: 300, runs: 1, exact: false });   // nothing like it yet: the nearest runs with an AI
  assert.equal(usual([], { mode: 'fast' }), null);
  assert.equal(usualRun([], {}), null);
});

test('every page of the site gets the clock, and it is not announced every second', () => {
  const ui = readFileSync(new URL('../public/ui.js', import.meta.url), 'utf8');
  assert.ok(ui.includes("pillSaid = h('span', { role: 'status' })") && !/pillNow = h\('span', \{[^}]*status/.test(ui), 'only the final time is a status');
  assert.ok(ui.includes('clock(workName(method, path, body))'), 'every request that asks for work is timed');
  for (const f of ['agent.js', 'forensics.js', 'explain.js']) assert.ok(readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8').includes('clock('), f);
  assert.ok(readFileSync(new URL('../public/app.css', import.meta.url), 'utf8').includes('.clockpill{'));
});
