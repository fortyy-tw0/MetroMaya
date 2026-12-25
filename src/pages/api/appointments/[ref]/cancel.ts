import { waitUntil } from '@vercel/functions';
import { app } from '@/lib/app';
import { managedApi } from '@/lib/http';
import { appointmentJson } from '@/lib/json';

export const prerender = false;

export const POST = managedApi(async (ctx, code) => {
  const { appointments, waitlist } = app();
  const cancelled = await appointments.cancel(ctx.params.ref!, code);
  waitUntil(waitlist.placeOpened(cancelled.office.id, cancelled.date));   // carries on after the reply is sent
  return appointmentJson(cancelled);
});

export { unknownEndpoint as ALL } from '@/lib/http';
