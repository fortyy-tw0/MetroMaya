import { app, env } from '@/lib/app';
import { sameSecret } from '@/lib/crypto';
import { api, json } from '@/lib/http';

export const prerender = false;

/** Emails tomorrow's reminders. Vercel calls this once a day (vercel.json) and sends CRON_SECRET along. */
export const GET = api(async (ctx) => {
  const secret = env('CRON_SECRET');
  if (!secret || !sameSecret(ctx.request.headers.get('Authorization') ?? '', 'Bearer ' + secret)) {
    return json({ error: 'Unauthorized' }, 401);
  }
  return { emailsSent: await app().notifications.remindTomorrow() };
});

export { unknownEndpoint as ALL } from '@/lib/http';
