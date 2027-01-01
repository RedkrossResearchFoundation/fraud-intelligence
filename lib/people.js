// People who work here. Each gets a key of their own, shown once, and a role. The owner (ADMIN_TOKEN) adds and removes them.
// A key is 32 random bytes, so its plain fingerprint is enough to recognise it and useless to anyone who reads the database.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { dbConfigured, query } from './db.js';
import { HttpError, ROLES } from './http.js';

const print = key => createHash('sha256').update(`fraud-intelligence|${key}`).digest('hex');
const iso = v => (v instanceof Date ? v.toISOString() : v || null);
export const ROLE_WORDS = { viewer: 'Reads only', investigator: 'Works on cases and approves what the agent proposes', lead: 'Also deletes, adds people and changes the AI model' };

export async function findPerson(key) {
  if (!dbConfigured()) return null;
  const r = (await query('select id, name, role, last_seen from people where key_hash = $1 and off = false', [print(key)]))[0];
  if (!r || !Object.hasOwn(ROLES, r.role)) return null;
  if (!r.last_seen || Date.now() - new Date(r.last_seen).getTime() > 600_000) await query('update people set last_seen = now() where id = $1', [r.id]);
  return { id: r.id, name: r.name, role: r.role };
}
export const listPeople = async () => (await query('select id, name, role, created_at, created_by, last_seen, off from people order by off, created_at')).map(r => ({ ...r, created_at: iso(r.created_at), last_seen: iso(r.last_seen) }));

const cleanName = v => { const n = String(v ?? '').replace(/[<>\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60); if (n.length < 2) throw new HttpError(400, 'Write the person\'s name.'); return n; };
const cleanRole = v => { if (!Object.hasOwn(ROLES, v)) throw new HttpError(400, `The role must be one of: ${Object.keys(ROLES).join(', ')}.`); return v; };
const newKey = () => `rk_${randomBytes(32).toString('base64url')}`;

export async function addPerson({ name, role }, by) {
  const n = cleanName(name), r = cleanRole(role), key = newKey(), id = randomUUID();
  if ((await query('select count(*)::int as n from people where off = false'))[0].n >= 200) throw new HttpError(400, 'There are already 200 people here.');
  await query('insert into people (id, name, role, key_hash, created_by) values ($1, $2, $3, $4, $5)', [id, n, r, print(key), by]);
  return { id, name: n, role: r, key };                         // the only time the key is shown
}
// action: 'role', 'off', 'on' or 'new_key'
export async function changePerson({ id, action, role }) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id || '')) || !(await query('select id from people where id = $1', [id])).length) throw new HttpError(404, 'No such person.');
  if (action === 'role') await query('update people set role = $2 where id = $1', [id, cleanRole(role)]);
  else if (action === 'off' || action === 'on') await query('update people set off = $2 where id = $1', [id, action === 'off']);
  else if (action === 'new_key') { const key = newKey(); await query('update people set key_hash = $2 where id = $1', [id, print(key)]); return { id, key }; }
  else throw new HttpError(400, 'That change is not known.');
  return { id };
}
