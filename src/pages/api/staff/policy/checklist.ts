import { app } from '@/lib/app';
import { readForm, staffApi } from '@/lib/http';
import { policyJson } from '@/lib/json';

export const prerender = false;

/** (serviceId, documents: one per line, instructions) */
export const POST = staffApi(['DISTRICT_HEAD'], async (ctx, user) => {
  const { staff, appointments } = app();
  const form = await readForm(ctx);
  const officeId = staff.officeFor(user, form.officeId);
  const documents = (form.documents ?? '').split(/\r?\n/).map((d) => d.trim()).filter(Boolean);
  return policyJson(await appointments.updateChecklist(officeId, form.serviceId, documents, form.instructions ?? ''));
});

export { unknownStaffEndpoint as ALL } from '@/lib/http';
