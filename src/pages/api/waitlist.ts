import { app } from '@/lib/app';
import { parseDate } from '@/lib/dates';
import { api, json, readForm } from '@/lib/http';

export const prerender = false;

/** (officeId, date, email) "Notify me if a place opens" on a full day. */
export const POST = api(async (ctx) => {
  const form = await readForm(ctx);
  await app().waitlist.join(form.officeId, parseDate(form.date), form.email);
  return json({ waiting: true }, 201);
});

export { unknownEndpoint as ALL } from '@/lib/http';
