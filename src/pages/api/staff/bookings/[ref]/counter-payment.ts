import { app } from '@/lib/app';
import { bookingApi, readForm } from '@/lib/http';
import { appointmentJson } from '@/lib/json';

export const prerender = false;

/** (amount, officialReceiptNo) A payment made at city hall, checked by the treasurer. */
export const POST = bookingApi(['TREASURER'], async (ctx, user, booking) => {
  const form = await readForm(ctx);
  return appointmentJson(await app().appointments.recordCounterPayment(
    booking.referenceNo, Number(form.amount || NaN), form.officialReceiptNo, user.username));
});

export { unknownStaffEndpoint as ALL } from '@/lib/http';
