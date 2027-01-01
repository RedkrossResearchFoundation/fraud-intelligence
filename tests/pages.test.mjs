// The pages as people see them: one look, a light mode everywhere, and plain names for every stage of the matrix.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import data from '../data/matrix.js';

const read = f => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');
const PAGES = ['index', 'help', 'check', 'solve', 'studies', 'report', 'cases', 'admin', 'intel', 'phone', 'forensics', 'agent', 'talk'];

test('every page has the shared styles and the light mode button, and sets the colours before it draws', () => {
  for (const p of PAGES) {
    const html = read(`${p}.html`), head = html.split('</head>')[0];
    assert.ok(head.includes('<link rel="stylesheet" href="app.css">') && head.includes('<script src="theme.js"></script>'), p);
    assert.equal((html.match(/data-theme-toggle/g) || []).length, 1, p);
    assert.ok(html.includes('name="viewport"'), p);
  }
});

test('dark and light define the same colours', () => {
  const css = read('app.css');
  const names = block => [...block.matchAll(/(--[\w-]+):/g)].map(m => m[1]).filter(n => !n.startsWith('--font')).sort();
  assert.deepEqual(names(/:root\{(.*?)\}/.exec(css)[1]), names(/:root\[data-theme=light\]\{(.*?)\}/.exec(css)[1]));
});

test('every stage has a plain name, and the opening list points at real scams', () => {
  const html = read('index.html');
  const stage = /const STAGE = \{([\s\S]*?)\};/.exec(html)[1];
  const names = [...stage.matchAll(/(TA\d\d): "([^"]+)"/g)];
  assert.deepEqual(names.map(m => m[1]).sort(), data.tactics.map(t => t.id).sort());
  assert.equal(new Set(names.map(m => m[2])).size, names.length);
  const keys = JSON.parse(/const FIRST = (\[.*?\]);/.exec(html)[1]), patterns = new Set(data.patterns.map(p => p.key));
  for (const k of keys) assert.ok(patterns.has(k), k);
  assert.deepEqual(JSON.parse(/const CRIME_ORDER = (\[.*?\]);/.exec(html)[1]).sort(), Object.keys(data.crimes).sort());
});

test('every element the matrix script asks for is on the page', () => {
  const html = read('index.html'), [markup] = html.split('<script>\n');
  const script = html.slice(markup.length), made = new Set(['home', 'pSolve']);
  for (const [, id] of script.matchAll(/\$\("([\w-]+)"\)|on\("([\w-]+)"/g)) {
    if (id && !id.endsWith('-')) assert.ok(made.has(id) || markup.includes(`id="${id}"`), id);
  }
});

test('private pages are kept out of search engines and caches, and the function count stays within twelve', () => {
  const rules = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')).headers;
  for (const page of ['/admin', '/cases', '/intel', '/forensics']) {
    const keys = Object.fromEntries(rules.find(r => r.source === page).headers.map(h => [h.key, h.value]));
    assert.ok(keys['Cache-Control'] === 'no-store' && /noindex/.test(keys['X-Robots-Tag']) && keys['Content-Security-Policy'].includes("script-src 'self'"), page);
  }
  const files = d => readdirSync(new URL(`../api/${d}`, import.meta.url), { withFileTypes: true }).flatMap(e => (e.isDirectory() ? files(`${d}${e.name}/`) : [e.name]));
  assert.ok(files('').length <= 12, `${files('').length} functions`);
});

test('the intelligence page asks only for elements it has or makes', () => {
  const html = read('intel.html'), js = read('intel.js');
  for (const [, id] of js.matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(html.includes(`id="${id}"`) || js.includes(`id: '${id}'`) || js.includes(`id = '${id}'`), id);
});

test('every page shows the same menu, and the phone pages ask only for elements they have or make', () => {
  for (const p of ['index', 'help', 'check', 'solve', 'studies', 'report', 'phone']) assert.match(read(`${p}.html`), /href="\/phone"[^>]*>Phone check</, p);
  for (const p of ['cases', 'admin', 'intel', 'forensics', 'agent']) for (const [url, name] of [['cases', 'Cases'], ['intel', 'Intelligence'], ['forensics', 'Forensics'], ['agent', 'Agent']]) assert.match(read(`${p}.html`), new RegExp(`href="/${url}"[^>]*>${name}<`), p);
  for (const p of ['phone', 'forensics', 'agent', 'talk']) {
    const html = read(`${p}.html`), js = read(`${p}.js`);
    for (const [, id] of js.matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(html.includes(`id="${id}"`) || (id.startsWith('f-') && js.includes(`field('${id.slice(2)}'`)) || js.includes(`id: '${id}'`), `${p}: ${id}`);
    assert.doesNotMatch(html, /<script(?![^>]*src=)|style=|onclick=/, `${p}: nothing inline`);
  }
});

test('the public phone check sends nothing but the facts for an explanation', () => {
  const js = ['phone.js', 'apk-view.js', 'apk.js', 'phone-rules.js'].map(read).join('\n');
  assert.doesNotMatch(js, /fetch\(|XMLHttpRequest|sendBeacon|WebSocket/);
});
