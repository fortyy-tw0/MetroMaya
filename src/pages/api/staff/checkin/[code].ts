import { app } from '@/lib/app';
import { staffApi } from '@/lib/http';
import { appointmentJson } from '@/lib/json';

export const prerender = false;

/** The booking behind a scanned check-in QR. */
export const GET = staffApi(['STAFF', 'DISTRICT_HEAD'], async (ctx, user) => {
  const { staff, appointments } = app();
  const booking = await appointments.findByCheckInCode(ctx.params.code!);
  staff.requireOffice(user, booking.office.id);
  return appointmentJson(booking);
});

export { unknownStaffEndpoint as ALL } from '@/lib/http';
