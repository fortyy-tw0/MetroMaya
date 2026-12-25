import { app } from '@/lib/app';
import { managedApi, readForm } from '@/lib/http';
import { appointmentJson } from '@/lib/json';

export const prerender = false;

/** (channel) Starts a DEMO fee payment. No money moves. */
export const POST = managedApi(async (ctx, code) => {
  const { channel } = await readForm(ctx);
  return appointmentJson(await app().appointments.startPayment(ctx.params.ref!, channel, code));
});

export { unknownEndpoint as ALL } from '@/lib/http';
