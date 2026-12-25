import { app } from '@/lib/app';
import { bookingApi } from '@/lib/http';
import { appointmentJson } from '@/lib/json';

export const prerender = false;

export const POST = bookingApi(['STAFF', 'DISTRICT_HEAD'], async (_ctx, _user, booking) =>
  appointmentJson(await app().appointments.markNoShow(booking.referenceNo)));

export { unknownStaffEndpoint as ALL } from '@/lib/http';
