import { officeBookings, staffApi } from '@/lib/http';

export const prerender = false;

/** ?from=&to=. The office's bookings. */
export const GET = staffApi(['STAFF', 'DISTRICT_HEAD', 'TREASURER'], officeBookings);

export { unknownStaffEndpoint as ALL } from '@/lib/http';
