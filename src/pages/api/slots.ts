import { app } from '@/lib/app';
import { parseDate } from '@/lib/dates';
import { api, query } from '@/lib/http';
import { windowJson } from '@/lib/json';

export const prerender = false;

/** ?officeId=&date=YYYY-MM-DD */
export const GET = api(async (ctx) => {
  const { appointments } = app();
  const q = query(ctx);
  const slots = await appointments.slots(q.officeId, parseDate(q.date));
  return { today: appointments.today(), ...windowJson(), slots };
});

export { unknownEndpoint as ALL } from '@/lib/http';
