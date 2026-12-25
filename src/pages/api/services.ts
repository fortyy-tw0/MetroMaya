import { app } from '@/lib/app';
import { api } from '@/lib/http';

export const prerender = false;

/** New permit, renewal, inspection visit. */
export const GET = api(() => ({
  services: app().catalog.services.map((s) => ({
    id: s.id, name: s.name, description: s.description, baseDocuments: s.baseDocuments(),
  })),
}));

export { unknownEndpoint as ALL } from '@/lib/http';
