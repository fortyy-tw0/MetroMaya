import { app } from '@/lib/app';
import { NotFound } from '@/lib/errors';
import { api, readBody } from '@/lib/http';
import { verifiedJson } from '@/lib/json';
import { MAX_PHOTO_BYTES } from '@/lib/services/IdScanner';

export const prerender = false;

/** (the raw ID photo as the body) → pass and the name read from the ID. */
export const POST = api(async (ctx) => {
  const { idScanner } = app();
  if (!idScanner) throw new NotFound('That verification method is not turned on.');
  const photo = await readBody(ctx.request, MAX_PHOTO_BYTES, 'That file is too large. Use a photo under 8 MB.');
  return verifiedJson(await idScanner.scan(photo));
});

export { unknownEndpoint as ALL } from '@/lib/http';
