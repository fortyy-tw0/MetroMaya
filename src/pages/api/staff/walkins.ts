import { app } from '@/lib/app';
import { json, parseEmployees, readForm, staffApi } from '@/lib/http';
import { appointmentJson } from '@/lib/json';
import { Applicant } from '@/lib/models/Applicant';
import { Business } from '@/lib/models/Business';

export const prerender = false;

/** Adds a visitor who came without a booking and gives them a queue number. */
export const POST = staffApi(['STAFF', 'DISTRICT_HEAD'], async (ctx, user) => {
  const { staff, appointments, catalog } = app();
  const form = await readForm(ctx);
  const officeId = staff.officeFor(user, form.officeId);
  const business = Business.of(form.businessName, form.businessAddress, catalog.industry(form.industryId), parseEmployees(form.employees));
  const applicant = new Applicant(form.ownerName, form.email, form.phone);
  return json(appointmentJson(await appointments.createWalkIn(form.serviceId, officeId, applicant, business)), 201);
});

export { unknownStaffEndpoint as ALL } from '@/lib/http';
