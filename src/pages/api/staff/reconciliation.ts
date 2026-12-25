import { officeBookings, staffApi } from '@/lib/http';

export const prerender = false;

/** ?from=&to=. The same bookings, for checking payments against receipts. */
export const GET = staffApi(['TREASURER', 'DISTRICT_HEAD'], officeBookings);

export { unknownStaffEndpoint as ALL } from '@/lib/http';
