import { app } from '@/lib/app';
import { parseTime } from '@/lib/dates';
import { readForm, staffApi } from '@/lib/http';
import { policyJson } from '@/lib/json';

export const prerender = false;

/** (times: "08:00, 09:00", capacity) */
export const POST = staffApi(['DISTRICT_HEAD'], async (ctx, user) => {
  const { staff, appointments } = app();
  const form = await readForm(ctx);
  const times = (form.times ?? '').split(',').map((t) => t.trim()).filter(Boolean).map(parseTime);
  return policyJson(await appointments.updateSchedule(staff.officeFor(user, form.officeId), times, Number(form.capacity || 0)));
});

export { unknownStaffEndpoint as ALL } from '@/lib/http';
