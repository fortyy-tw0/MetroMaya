import { app } from '@/lib/app';
import { staffApi } from '@/lib/http';

export const prerender = false;

export const POST = staffApi(['ADMIN'], async (ctx) =>
  ({ user: (await app().staff.setActive(ctx.params.username!, false)).toPublic() }));

export { unknownStaffEndpoint as ALL } from '@/lib/http';
