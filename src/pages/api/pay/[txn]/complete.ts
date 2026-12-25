import { app } from '@/lib/app';
import { api } from '@/lib/http';
import { checkoutJson } from '@/lib/json';

export const prerender = false;

/** Marks the demo payment paid and issues a demo receipt. */
export const POST = api(async (ctx) => checkoutJson(await app().appointments.completePayment(ctx.params.txn!)));

export { unknownEndpoint as ALL } from '@/lib/http';
