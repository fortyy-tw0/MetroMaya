import { app } from '@/lib/app';
import { managedApi } from '@/lib/http';
import { appointmentJson } from '@/lib/json';

export const prerender = false;

export const GET = managedApi(async (ctx, code) =>
  appointmentJson(await app().appointments.findManaged(ctx.params.ref!, code)));

export { unknownEndpoint as ALL } from '@/lib/http';
