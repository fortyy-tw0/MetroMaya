import { app } from '@/lib/app';
import { accessCode, api, readForm } from '@/lib/http';
import { appointmentJson } from '@/lib/json';

export const prerender = false;

/** (channel) Starts a DEMO fee payment. No money moves. */
export const POST = api(async (ctx) => {
  const { channel } = await readForm(ctx);
  return appointmentJson(await app().appointments.startPayment(ctx.params.ref!, channel, accessCode(ctx)));
});

export { unknownEndpoint as ALL } from '@/lib/http';
