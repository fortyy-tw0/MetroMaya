import { waitUntil } from '@vercel/functions';
import { app } from '@/lib/app';
import { parseDate, parseTime } from '@/lib/dates';
import { bookingApi, readForm } from '@/lib/http';
import { appointmentJson } from '@/lib/json';

export const prerender = false;

/** (date, time) Moves a booking and emails the applicant. */
export const POST = bookingApi(['DISTRICT_HEAD'], async (ctx, _user, booking) => {
  const { appointments, notifications, waitlist } = app();
  const form = await readForm(ctx);
  const { appointment, leftDate } = await appointments.moveAtOffice(booking.referenceNo, parseDate(form.date), parseTime(form.time));
  const emailSent = await notifications.moved(appointment);
  if (leftDate !== appointment.date) waitUntil(waitlist.placeOpened(appointment.office.id, leftDate));
  return { ...appointmentJson(appointment), emailSent };
});

export { unknownStaffEndpoint as ALL } from '@/lib/http';
