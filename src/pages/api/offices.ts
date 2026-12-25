import { app } from '@/lib/app';
import { api } from '@/lib/http';

export const prerender = false;

export const GET = api(() => ({
  offices: app().catalog.offices.map((o) => ({
    id: o.id, name: o.name, address: o.address, serviceIds: [...o.serviceIds].sort(), sizesServed: o.sizesServed,
  })),
}));

export { unknownEndpoint as ALL } from '@/lib/http';
