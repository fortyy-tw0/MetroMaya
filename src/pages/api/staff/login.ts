import { app } from '@/lib/app';
import { api, readForm, visitor } from '@/lib/http';

export const prerender = false;

/** (username, password) → a signed session token. */
export const POST = api(async (ctx) => {
  const form = await readForm(ctx);
  const { token, account } = await app().staff.login(form.username, form.password, visitor(ctx));
  return { token, user: account.toPublic() };
});

export { unknownEndpoint as ALL } from '@/lib/http';
