// Caps on AI use, shared by the checker and the help page: a few calls per address, and a daily total for a hosted model
// (counted in the database when there is one). A local model costs nothing per call, so only the per-address limit applies to it.
import { aiProvider } from './ai.js';
import { dbConfigured } from './db.js';
import { bump } from './store.js';
import { rateLimit, clientIp } from './http.js';

let localDay = '', localCount = 0;

export async function aiAllowed(request, { perAddress } = {}) {
  const local = aiProvider() === 'ollama';
  if (!rateLimit(`ai|${clientIp(request)}`, local ? 40 : perAddress || 6, 10 * 60_000).ok) return false;
  if (local) return true;
  const cap = Math.max(0, Number.parseInt(process.env.AI_DAILY_LIMIT || '200', 10) || 0);
  if (dbConfigured()) { try { return (await bump('ai_calls')) <= cap; } catch { /* fall through to the local count */ } }
  const today = new Date().toISOString().slice(0, 10);
  if (today !== localDay) { localDay = today; localCount = 0; }
  return ++localCount <= cap;
}
