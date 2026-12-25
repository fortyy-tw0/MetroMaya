import { app, demoSeedAllowed } from '@/lib/app';
import { staffApi } from '@/lib/http';

export const prerender = false;

/** Which parts of the server are set up, for the IT admin. */
export const GET = staffApi(['ADMIN'], () => {
  const { staff, notifications, egov, idScanner, persistent } = app();
  return {
    staffLogin: staff.configured,
    emailNotifications: notifications.configured,
    demoSeedEnabled: demoSeedAllowed(),
    egovVerification: egov !== null,
    idScan: idScanner !== null,
    persistentStorage: persistent,
  };
});

export { unknownStaffEndpoint as ALL } from '@/lib/http';
