import { app } from '@/lib/app';
import { parseDate } from '@/lib/dates';
import { readForm, staffApi } from '@/lib/http';
import { policyJson } from '@/lib/json';
import { closure } from '@/lib/models/OfficePolicy';

export const prerender = false;

/** (date, kind, reason, or action=remove) Closes or reopens a day, and emails the people booked on it. */
export const POST = staffApi(['DISTRICT_HEAD'], async (ctx, user) => {
  const { staff, appointments, notifications } = app();
  const form = await readForm(ctx);
  const officeId = staff.officeFor(user, form.officeId);
  const date = parseDate(form.date);
  const closed = form.action === 'remove' ? null : closure(form.kind ?? '', form.reason);
  const updated = await appointments.updateClosure(officeId, date, closed);
  const affected = (await appointments.listForOffice(officeId, date, date))
    .filter((a) => a.isActive && !a.walkIn && !a.acceptedAt);
  let emailsSent = 0;
  if (closed) for (const a of affected) if (await notifications.closure(a, closed.reason)) emailsSent++;
  return {
    ...policyJson(updated),
    affectedBookings: affected.map((a) => ({ referenceNo: a.referenceNo, email: a.applicant.email, time: a.time })),
    emailsSent,
  };
});

export { unknownStaffEndpoint as ALL } from '@/lib/http';
