import { app } from '@/lib/app';
import { NotFound } from '@/lib/errors';
import { api, limit, readBody } from '@/lib/http';
import { LIMITS } from '@/lib/services/RateLimiter';
import { verifiedJson } from '@/lib/json';
import { MAX_PHOTO_BYTES } from '@/lib/services/IdScanner';

export const prerender = false;

/** (the raw ID photo as the body) → pass and the name read from the ID. */
export const POST = api(async (ctx) => {
  const { idScanner } = app();
  if (!idScanner) throw new NotFound('That verification method is not turned on.');
  await limit(ctx, LIMITS.idScanHour, LIMITS.idScanDay);
  const photo = await readBody(ctx.request, MAX_PHOTO_BYTES, 'That file is too large. Use a photo under 8 MB.');
  await app().limits.check(LIMITS.idScanSite, 'everyone');
  return verifiedJson(await idScanner.scan(photo));
});

export { unknownEndpoint as ALL } from '@/lib/http';
