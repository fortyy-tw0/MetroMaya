import { app } from '@/lib/app';
import { api, parseEmployees, query } from '@/lib/http';
import { quoteJson } from '@/lib/json';

export const prerender = false;

/** ?serviceId=&industryId=&employees= */
export const GET = api((ctx) => {
  const q = query(ctx);
  return { quote: quoteJson(app().appointments.quote(q.serviceId, q.industryId, parseEmployees(q.employees))) };
});

export { unknownEndpoint as ALL } from '@/lib/http';
