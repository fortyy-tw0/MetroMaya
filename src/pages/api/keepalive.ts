import { app } from '@/lib/app';
import { api } from '@/lib/http';

export const prerender = false;

/**
 * Reads every office's settings so the free Supabase project counts as in use; it is paused after about a week of
 * little activity. Vercel calls this once a day (vercel.json). It only reads and says nothing about bookings, so it
 * needs no secret.
 */
export const GET = api(async () => {
  const { catalog, appointments, persistent } = app();
  await Promise.all(catalog.offices.map((office) => appointments.policy(office.id)));
  if (persistent) console.log(`Daily database ping: ${catalog.offices.length} reads answered.`);
  return { status: 'ok', database: persistent, reads: catalog.offices.length };
});

export { unknownEndpoint as ALL } from '@/lib/http';
