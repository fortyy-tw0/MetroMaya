import { waitUntil } from '@vercel/functions';
import { app } from '@/lib/app';
import { parseDate, parseTime } from '@/lib/dates';
import { accessCode, api, readForm } from '@/lib/http';
import { appointmentJson } from '@/lib/json';

export const prerender = false;

/** (date, time) */
export const POST = api(async (ctx) => {
  const { appointments, waitlist } = app();
  const form = await readForm(ctx);
  const { appointment, leftDate } = await appointments.reschedule(
    ctx.params.ref!, parseDate(form.date), parseTime(form.time), accessCode(ctx));
  if (leftDate !== appointment.date) waitUntil(waitlist.placeOpened(appointment.office.id, leftDate));
  return appointmentJson(appointment);
});

export { unknownEndpoint as ALL } from '@/lib/http';
