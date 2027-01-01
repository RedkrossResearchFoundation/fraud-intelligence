// Small choices kept in the database, or only until the next restart when there is no database.
import { dbConfigured, query } from './db.js';

const memory = new Map(), seen = new Map();
export async function getSetting(key, now = Date.now()) {
  if (!dbConfigured()) return memory.get(key) ?? null;
  const old = seen.get(key);
  if (old && now - old.at < 5000) return old.value;
  const rows = await query('select value from settings where key = $1', [key]), value = rows.length ? rows[0].value : null;
  seen.set(key, { at: now, value });
  return value;
}
export async function setSetting(key, value) {
  if (!dbConfigured()) { memory.set(key, value); return value; }
  await query('insert into settings (key, value) values ($1, $2::jsonb) on conflict (key) do update set value = excluded.value, updated_at = now()', [key, JSON.stringify(value)]);
  seen.set(key, { at: Date.now(), value });
  return value;
}
export const forgetSettings = () => { memory.clear(); seen.clear(); };
