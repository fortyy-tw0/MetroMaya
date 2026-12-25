import { staffApi } from '@/lib/http';

export const prerender = false;

export const GET = staffApi([], (_ctx, user) => ({ user: user.toPublic() }));

export { unknownStaffEndpoint as ALL } from '@/lib/http';
