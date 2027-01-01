// Local server for development and tests: serves public/ and runs the files in api/ the way the hosting does.
// Usage: npm run dev            (port 3000; set PORT to change)
// With no DATABASE_URL it uses an in-process database: LOCAL_DB=memory (default here) or LOCAL_DB=<folder> to keep data.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

// The same response headers the hosting adds (from vercel.json), so a local run also proves the pages work under them.
const HOSTING = JSON.parse(readFileSync(path.join(root, 'vercel.json'), 'utf8')), RULES = HOSTING.headers || [], REWRITES = HOSTING.rewrites || [];
function extraHeaders(pathname) {
  const out = {};
  for (const rule of RULES) if (rule.source === '/(.*)' || rule.source === pathname) for (const { key, value } of rule.headers) out[key.toLowerCase()] = value;
  return out;
}

async function api(req, res, asked) {
  // The same rewrites as the hosting: the address stays, another function answers.
  const rule = REWRITES.find(r => r.source === asked.pathname.replace(/\/+$/, '')), url = rule ? new URL(rule.destination, asked) : asked;
  if (rule) for (const [k, v] of asked.searchParams) url.searchParams.append(k, v);
  const name = url.pathname.replace(/^\/api\//, '').replace(/\/+$/, '');
  if (!/^[a-z0-9/_-]+$/i.test(name)) return false;
  const file = path.join(root, 'api', `${name}.js`);
  try { await stat(file); } catch { return false; }
  const mod = await import(pathToFileURL(file).href);
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
  if (!headers.has('x-forwarded-for')) headers.set('x-forwarded-for', req.socket.remoteAddress || 'local');
  // When the visitor leaves the page, the function is told, so a model does not go on writing for no one.
  const left = new AbortController();
  res.on('close', () => { if (!res.writableEnded) left.abort(); });
  const request = new Request(url, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body, signal: left.signal });
  const handler = mod.default?.fetch || mod[req.method];
  const response = handler ? await handler(request) : new Response('Method not allowed', { status: 405 });
  res.writeHead(response.status, Object.fromEntries(response.headers));
  // Sent piece by piece, so an answer that is still being written shows up as it grows.
  if (response.body) {
    const reader = response.body.getReader();
    res.on('close', () => { reader.cancel().catch(() => { /* already finished */ }); });
    try { for (;;) { const { value, done } = await reader.read(); if (done) break; if (!res.write(value)) await new Promise(r => { res.once('drain', r); res.once('close', r); }); } } catch { /* the visitor left */ }
  }
  res.end();
  return true;
}

async function file(res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const base = path.join(root, 'public');
  for (const candidate of [rel, `${rel}.html`]) {
    const full = path.join(base, candidate);
    if (!full.startsWith(base + path.sep)) break;
    try {
      const data = await readFile(full);
      res.writeHead(200, { 'content-type': TYPES[path.extname(full)] || 'application/octet-stream', 'cache-control': 'no-store', ...extraHeaders(url.pathname) });
      res.end(data);
      return true;
    } catch { /* try the next candidate */ }
  }
  return false;
}

export function start(port = Number(process.env.PORT) || 3000) {
  if (!process.env.DATABASE_URL && !process.env.DATABASE_URL_POOLED && !process.env.POSTGRES_URL && !process.env.LOCAL_DB) process.env.LOCAL_DB = 'memory';
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    try {
      if (url.pathname.startsWith('/api/') && await api(req, res, url)) return;
      if (!url.pathname.startsWith('/api/') && await file(res, url)) return;
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'Not found.' }));
    } catch (err) {
      console.error(err);
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'Local server error.' }));
    }
  });
  // Only this computer can reach it: the server listens on the loopback address, never on the network.
  return new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', () => { server.off('error', reject); resolve(server); }); });
}

// Reads KEY=value lines from .env.local (then .env) into the environment. Values already set are left alone.
// The hosting has its own settings screen for these; this is only for a run on your own computer.
export function loadEnvFiles(dir = root) {
  const loaded = [];
  for (const name of ['.env.local', '.env']) {
    let raw;
    try { raw = readFileSync(path.join(dir, name), 'utf8'); } catch { continue; }
    for (const line of raw.split(/\r?\n/)) {
      const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
      if (!m || line.trimStart().startsWith('#')) continue;
      const value = m[2].replace(/^(['"])(.*)\1$/, '$2');
      if (process.env[m[1]] === undefined) process.env[m[1]] = value;
    }
    loaded.push(name);
  }
  return loaded;
}

// Loads the settings files and makes a relative LOCAL_DB folder mean "inside this project", wherever the command was run from.
export function prepareEnv(dir = root) {
  const loaded = loadEnvFiles(dir);
  if (process.env.LOCAL_DB && process.env.LOCAL_DB !== 'memory' && !path.isAbsolute(process.env.LOCAL_DB)) process.env.LOCAL_DB = path.resolve(dir, process.env.LOCAL_DB);
  return loaded;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  prepareEnv();
  const server = await start();
  const stop = async () => { try { const { closeDb } = await import('../lib/db.js'); await closeDb(); } catch { /* nothing to close */ } process.exit(0); };
  process.once('SIGINT', stop); process.once('SIGTERM', stop);
  const at = `http://localhost:${server.address().port}`;
  console.log(`Fraud intelligence running at ${at}`);
  console.log(`  Get help      ${at}/help`);
  console.log(`  Scam checker  ${at}/check`);
  console.log(`  Phone check   ${at}/phone`);
  console.log(`  Talk          ${at}/talk`);
  if ((process.env.ADMIN_TOKEN || '').length >= 24) console.log(`  Case desk     ${at}/cases   (asks for the admin token from .env.local)`);
  if ((process.env.ADMIN_TOKEN || '').length >= 24) console.log(`  Intelligence  ${at}/intel   (the same token)`);
  if ((process.env.ADMIN_TOKEN || '').length >= 24) console.log(`  Forensics     ${at}/forensics   (the same token)`);
  if ((process.env.ADMIN_TOKEN || '').length >= 24) console.log(`  Agent         ${at}/agent   (the same token)`);
  if (process.env.OLLAMA_MODEL) console.log(`  Local AI      ${process.env.OLLAMA_MODEL} through Ollama`);
  // Once a day the brief for the agent desk is made, also when nobody opens the page.
  const daily = async () => { try { const { dailyBrief } = await import('../lib/brief.js'); await dailyBrief(); } catch (err) { console.error('[brief]', err.message); } };
  setTimeout(daily, 30_000).unref(); setInterval(daily, 60 * 60_000).unref();
}
