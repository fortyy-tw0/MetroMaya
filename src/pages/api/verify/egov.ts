import { app } from '@/lib/app';
import { NotFound } from '@/lib/errors';
import { api, readForm } from '@/lib/http';
import { verifiedJson } from '@/lib/json';

export const prerender = false;

/** (exchangeCode from the eGovPH widget) → pass, name, email, mobile. */
export const POST = api(async (ctx) => {
  const { egov } = app();
  if (!egov) throw new NotFound('That verification method is not turned on.');
  return verifiedJson(await egov.redeem((await readForm(ctx)).exchangeCode));
});

export { unknownEndpoint as ALL } from '@/lib/http';
