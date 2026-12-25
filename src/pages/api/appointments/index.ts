import { app } from '@/lib/app';
import { parseDate, parseTime } from '@/lib/dates';
import { api, json, limit, parseEmployees, readForm } from '@/lib/http';
import { LIMITS } from '@/lib/services/RateLimiter';
import { bookingResultJson } from '@/lib/json';
import { Applicant } from '@/lib/models/Applicant';
import { Business } from '@/lib/models/Business';

export const prerender = false;

/** Books a slot. Needs verifyPass when verification is on. The private access code is in this reply only. */
export const POST = api(async (ctx) => {
  await limit(ctx, LIMITS.book);
  const { appointments, catalog, notifications, passes } = app();
  const form = await readForm(ctx);
  const business = Business.of(form.businessName, form.businessAddress, catalog.industry(form.industryId), parseEmployees(form.employees));
  // when verification is on, the booker's name and ID come from the signed pass, never from the form
  const person = passes?.check(form.verifyPass);
  const applicant = new Applicant(person ? person.fullName : form.ownerName, form.email, form.phone, person?.id);
  const booked = await appointments.book(form.serviceId, form.officeId, parseDate(form.date), parseTime(form.time), applicant, business);
  const emailSent = await notifications.confirmation(booked);
  return json({ ...bookingResultJson(booked), emailSent }, 201);
});

export { unknownEndpoint as ALL } from '@/lib/http';
