import { app } from '@/lib/app';
import { daysOfMonth, monthOf, parseMonth } from '@/lib/dates';
import { query, staffApi } from '@/lib/http';
import type { Appointment } from '@/lib/models/Appointment';

export const prerender = false;

/** ?month=YYYY-MM. Daily traffic for the head's charts. */
export const GET = staffApi(['DISTRICT_HEAD'], async (ctx, user) => {
  const { staff, appointments } = app();
  const q = query(ctx);
  const officeId = staff.officeFor(user, q.officeId);
  const month = parseMonth(q.month ?? monthOf(appointments.today()));
  const dates = daysOfMonth(month);
  const bookings = await appointments.listForOffice(officeId, dates[0], dates[dates.length - 1]);
  const days = dates.map((date) => {
    const daily = bookings.filter((a) => a.date === date);
    const count = (test: (a: Appointment) => boolean) => daily.filter(test).length;
    return {
      date,
      booked: daily.length,
      active: count((a) => a.isActive),
      checkedIn: count((a) => a.acceptedAt !== null),
      noShows: count((a) => a.status === 'NO_SHOW'),
      walkIns: count((a) => a.walkIn),
      paidOnline: count((a) => a.payment?.isPaid === true),
    };
  });
  return {
    officeId, month, days,
    totalBookings: bookings.length,
    totalCheckIns: bookings.filter((a) => a.acceptedAt).length,
  };
});

export { unknownStaffEndpoint as ALL } from '@/lib/http';
