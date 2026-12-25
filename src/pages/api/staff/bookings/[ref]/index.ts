import { bookingApi } from '@/lib/http';
import { appointmentJson } from '@/lib/json';

export const prerender = false;

export const GET = bookingApi(['STAFF', 'DISTRICT_HEAD', 'TREASURER'], (_ctx, _user, booking) => appointmentJson(booking));

export { unknownStaffEndpoint as ALL } from '@/lib/http';
