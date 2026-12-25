import { app } from '@/lib/app';
import { query, staffApi } from '@/lib/http';
import { policyJson } from '@/lib/json';

export const prerender = false;

/** An office's hours, capacity, closures and checklists. */
export const GET = staffApi([], async (ctx, user) => {
  const { staff, appointments } = app();
  return policyJson(await appointments.policy(staff.officeFor(user, query(ctx).officeId)));
});

export { unknownStaffEndpoint as ALL } from '@/lib/http';
