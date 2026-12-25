import { app } from '@/lib/app';
import { bookingApi } from '@/lib/http';
import { bookingResultJson } from '@/lib/json';

export const prerender = false;

/** Issues a new private access code; the old one stops working. */
export const POST = bookingApi(['STAFF', 'DISTRICT_HEAD'], async (_ctx, _user, booking) =>
  bookingResultJson(await app().appointments.resetManagement(booking.referenceNo)));

export { unknownStaffEndpoint as ALL } from '@/lib/http';
