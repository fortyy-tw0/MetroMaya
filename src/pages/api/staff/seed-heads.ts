import { app } from '@/lib/app';
import { staffApi } from '@/lib/http';

export const prerender = false;

/** One district-head account per office, each with a one-time random password. */
export const POST = staffApi(['ADMIN'], async () => ({ issued: await app().staff.seedDistrictHeads() }));

export { unknownStaffEndpoint as ALL } from '@/lib/http';
