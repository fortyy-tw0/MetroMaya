import { app } from '@/lib/app';
import { bookingApi } from '@/lib/http';
import { appointmentJson } from '@/lib/json';

export const prerender = false;

/** Checks the applicant in and assigns their queue number. */
export const POST = bookingApi(['STAFF', 'DISTRICT_HEAD'], async (_ctx, _user, booking) =>
  appointmentJson(await app().appointments.acceptAtOffice(booking.referenceNo)));

export { unknownStaffEndpoint as ALL } from '@/lib/http';
