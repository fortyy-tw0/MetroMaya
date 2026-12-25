import { app, demoSeedAllowed } from '@/lib/app';
import { parseDate } from '@/lib/dates';
import { AccessDenied } from '@/lib/errors';
import { readForm, staffApi } from '@/lib/http';

export const prerender = false;

/** (officeId, date) Fills a day with demo bookings, on test servers only. */
export const POST = staffApi(['ADMIN'], async (ctx, user) => {
  if (!demoSeedAllowed()) {
    throw new AccessDenied(403, 'Demo data seeding is off. Set ALLOW_DEMO_SEED=true on a test server.');
  }
  const { staff, appointments } = app();
  const form = await readForm(ctx);
  const officeId = staff.officeFor(user, form.officeId);
  const date = parseDate(form.date);
  return { officeId, date, created: await appointments.seedFullyBookedDay(officeId, date) };
});

export { unknownStaffEndpoint as ALL } from '@/lib/http';
