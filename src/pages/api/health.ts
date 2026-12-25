import { api } from '@/lib/http';

export const prerender = false;

export const GET = api(() => ({ status: 'ok' }));

export { unknownEndpoint as ALL } from '@/lib/http';
