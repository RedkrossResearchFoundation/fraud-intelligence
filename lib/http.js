// Small helpers shared by every API function: JSON replies, body reading with a size cap,
// a per-instance rate limiter, same-site checks and the admin token check.
import { createHmac, timingSafeEqual, randomBytes } from 'node:crypto';

const SECURITY = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...SECURITY, ...headers }
  });
}

export const fail = (status, error, extra = {}) => json({ error, ...extra }, status);

// Read replies that anyone may fetch and a CDN may keep for a few minutes.
export const PUBLIC_READ = { 'cache-control': 'public, max-age=60, s-maxage=600', 'access-control-allow-origin': '*' };

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export async function readJson(request, maxBytes = 16 * 1024) {
  const type = request.headers.get('content-type') || '';
  if (!type.toLowerCase().includes('application/json')) throw new HttpError(415, 'Send JSON with the header content-type: application/json.');
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > maxBytes) throw new HttpError(413, 'The request is too large.');
  const raw = await request.text();
  if (Buffer.byteLength(raw) > maxBytes) throw new HttpError(413, 'The request is too large.');
  let body;
  try { body = JSON.parse(raw); } catch { throw new HttpError(400, 'The request body is not valid JSON.'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'The request body must be a JSON object.');
  return body;
}

export function clientIp(request) {
  const fwd = request.headers.get('x-forwarded-for');
  return (fwd ? fwd.split(',')[0] : request.headers.get('x-real-ip') || 'unknown').trim().slice(0, 64);
}

// Addresses are never stored as they are. They are hashed with a secret, and the hash changes every day.
const fallbackSalt = randomBytes(16).toString('hex');
export function ipHash(request, now = new Date()) {
  const salt = process.env.IP_HASH_SALT || fallbackSalt;
  return createHmac('sha256', salt).update(`${now.toISOString().slice(0, 10)}|${clientIp(request)}`).digest('hex').slice(0, 32);
}

// A simple counter per address, kept in this function instance. It slows down a flood; it is not a hard guarantee,
// because a busy site runs several instances. Durable limits for reports live in the database (lib/store.js).
const buckets = new Map();
export function rateLimit(key, limit, windowMs, now = Date.now()) {
  if (buckets.size > 5000) for (const [k, b] of buckets) if (b.reset <= now) buckets.delete(k);
  let b = buckets.get(key);
  if (!b || b.reset <= now) { b = { count: 0, reset: now + windowMs }; buckets.set(key, b); }
  b.count += 1;
  return { ok: b.count <= limit, retryAfter: Math.max(1, Math.ceil((b.reset - now) / 1000)) };
}
export const resetRateLimits = () => buckets.clear();
const peek = (key, now = Date.now()) => { const b = buckets.get(key); return b && b.reset > now ? b.count : 0; };

export function limited(request, name, limit, windowMs) {
  const r = rateLimit(`${name}|${clientIp(request)}`, limit, windowMs);
  return r.ok ? null : json({ error: 'Too many requests. Please wait and try again.' }, 429, { 'retry-after': String(r.retryAfter) });
}

// Forms on this site post from this site. A request that names another origin is refused.
export function sameSite(request) {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try { return new URL(origin).host === new URL(request.url).host; } catch { return false; }
}

// Admin requests carry the token from the ADMIN_TOKEN environment variable. Without that variable the admin API is off.
export function adminCheck(request) {
  const expected = process.env.ADMIN_TOKEN || '';
  if (expected.length < 24) return fail(503, 'The admin area is switched off. Set ADMIN_TOKEN (24 characters or more) in the project settings to turn it on.');
  // After ten wrong tokens from one address, every further attempt is refused for ten minutes, right or wrong,
  // so the reply never tells a guesser whether a guess was correct.
  const failKey = `admin-fail|${clientIp(request)}`;
  if (peek(failKey) >= 10) return json({ error: 'Too many wrong tokens. Try again later.' }, 429, { 'retry-after': '600' });
  const header = request.headers.get('authorization') || '';
  const given = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const a = createHmac('sha256', 'admin-compare').update(given).digest();
  const b = createHmac('sha256', 'admin-compare').update(expected).digest();
  if (!given || !timingSafeEqual(a, b)) {
    rateLimit(failKey, 10, 10 * 60 * 1000);
    return json({ error: 'A valid admin token is required.' }, 401, { 'www-authenticate': 'Bearer' });
  }
  return null;
}

// Wraps a handler so that a thrown HttpError becomes a tidy reply and anything else becomes a 500 without details.
export function handle(fn) {
  return async (request) => {
    try { return await fn(request); } catch (err) {
      if (err instanceof HttpError) return fail(err.status, err.message);
      if (err && err.code === 'DB_NOT_CONFIGURED') return fail(503, 'The database is not connected yet, so this feature is switched off.');
      console.error('[api error]', request.method, new URL(request.url).pathname, err);
      return fail(500, 'Something went wrong on the server.');
    }
  };
}

export const methodNotAllowed = allow => json({ error: 'Method not allowed.' }, 405, { allow });
export const clampInt = (value, min, max, fallback) => { const n = Number.parseInt(value, 10); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback; };
