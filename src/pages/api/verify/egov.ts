import { app } from '@/lib/app';
import { NotFound } from '@/lib/errors';
import { api, limit, readForm } from '@/lib/http';
import { LIMITS } from '@/lib/services/RateLimiter';
import { verifiedJson } from '@/lib/json';

export const prerender = false;

/** (exchangeCode from the eGovPH widget) → pass, name, email, mobile. */
export const POST = api(async (ctx) => {
  const { egov } = app();
  if (!egov) throw new NotFound('That verification method is not turned on.');
  await limit(ctx, LIMITS.egov);
  return verifiedJson(await egov.redeem((await readForm(ctx)).exchangeCode));
});

export { unknownEndpoint as ALL } from '@/lib/http';
