import { app } from '@/lib/app';
import { api } from '@/lib/http';
import { checkoutJson } from '@/lib/json';

export const prerender = false;

/** Demo checkout details, opened by scanning the payment QR. */
export const GET = api(async (ctx) => checkoutJson(await app().appointments.findByPaymentTxn(ctx.params.txn!)));

export { unknownEndpoint as ALL } from '@/lib/http';
