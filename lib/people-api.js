// /api/admin/people. GET without "list" tells who you are; the rest is for a lead.
import { json, fail, methodNotAllowed, requireRole, caller, readJson } from './http.js';
import { listPeople, addPerson, changePerson, ROLE_WORDS } from './people.js';
import { log } from './intel.js';

export async function peopleApi(request) {
  const me = caller(request), p = new URL(request.url).searchParams;
  if (request.method === 'GET' && !p.get('list')) return json({ me: { name: me.name, role: me.role, owner: me.id === null }, roles: ROLE_WORDS });
  const no = requireRole(request, 'lead'); if (no) return no;
  if (request.method === 'GET') return json({ people: await listPeople(), roles: ROLE_WORDS });
  if (request.method !== 'POST') return methodNotAllowed('GET, POST');
  const body = await readJson(request, 8 * 1024);
  if (body.action === 'add') { const r = await addPerson(body, me.name); await log('people.added', { name: r.name, role: r.role }); return json({ person: r }, 201); }
  if (['role', 'off', 'on', 'new_key'].includes(body.action)) {
    if (body.id && body.id === me.id) return fail(400, 'You cannot change your own access.');
    const r = await changePerson(body); await log(`people.${body.action}`, { id: r.id }); return json({ person: r });
  }
  return fail(400, 'That action is not known.');
}
