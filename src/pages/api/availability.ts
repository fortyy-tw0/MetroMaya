import { app } from '@/lib/app';
import { parseMonth } from '@/lib/dates';
import { api, query } from '@/lib/http';

export const prerender = false;

/** ?officeId=&month=YYYY-MM. Every day of the month: open or why closed, and places left. */
export const GET = api(async (ctx) => {
  const q = query(ctx);
  const month = parseMonth(q.month, 'Month must look like 2026-11.');
  return { month, days: await app().appointments.monthAvailability(q.officeId, month) };
});

export { unknownEndpoint as ALL } from '@/lib/http';
