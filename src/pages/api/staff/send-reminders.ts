import { app } from '@/lib/app';
import { staffApi } from '@/lib/http';

export const prerender = false;

/** Sends tomorrow's reminders now, instead of waiting for the daily run. */
export const POST = staffApi(['ADMIN'], async () => {
  const { notifications } = app();
  return { emailsSent: await notifications.remindTomorrow(), configured: notifications.configured };
});

export { unknownStaffEndpoint as ALL } from '@/lib/http';
