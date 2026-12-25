import { app } from '@/lib/app';
import { api, query } from '@/lib/http';

export const prerender = false;

/** ?officeId=&serviceId=. What an office asks people to bring, on top of the standard documents. */
export const GET = api(async (ctx) => {
  const { catalog, appointments } = app();
  const q = query(ctx);
  const office = catalog.office(q.officeId), service = catalog.service(q.serviceId);
  const list = (await appointments.policy(office.id)).checklists.get(service.id);
  return {
    checklist: {
      officeId: office.id,
      serviceId: service.id,
      documents: list?.documents ?? [],
      instructions: list?.instructions ?? '',
      updatedAt: list?.updatedAt ?? null,
    },
  };
});

export { unknownEndpoint as ALL } from '@/lib/http';
