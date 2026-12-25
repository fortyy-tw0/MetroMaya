import { app } from '@/lib/app';
import { accessCode, api } from '@/lib/http';
import { appointmentJson } from '@/lib/json';

export const prerender = false;

export const GET = api(async (ctx) =>
  appointmentJson(await app().appointments.findManaged(ctx.params.ref!, accessCode(ctx))));

export { unknownEndpoint as ALL } from '@/lib/http';
