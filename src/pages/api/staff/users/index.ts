import { app } from '@/lib/app';
import { json, readForm, staffApi } from '@/lib/http';
import { parseRole } from '@/lib/models/StaffAccount';

export const prerender = false;

export const GET = staffApi(['ADMIN'], async () => ({ users: await app().staff.users() }));

/** (username, password, role, officeId) */
export const POST = staffApi(['ADMIN'], async (ctx) => {
  const form = await readForm(ctx);
  const created = await app().staff.create(form.username, form.password, parseRole(form.role), form.officeId);
  return json({ user: created.toPublic() }, 201);
});

export { unknownStaffEndpoint as ALL } from '@/lib/http';
