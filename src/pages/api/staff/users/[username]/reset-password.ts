import { app } from '@/lib/app';
import { readForm, staffApi } from '@/lib/http';

export const prerender = false;

/** (password) */
export const POST = staffApi(['ADMIN'], async (ctx) => {
  const { password } = await readForm(ctx);
  return { user: (await app().staff.resetPassword(ctx.params.username!, password)).toPublic() };
});

export { unknownStaffEndpoint as ALL } from '@/lib/http';
