import { app } from '@/lib/app';
import { api } from '@/lib/http';

export const prerender = false;

/** Types of business and what each one requires. */
export const GET = api(() => ({
  industries: app().catalog.industries.map((i) => ({
    id: i.id,
    name: i.name,
    description: i.description,
    baseFee: i.baseFee,
    inspections: i.requiredInspections().map((type) => type.label),
    documents: i.requiredDocuments(),
    surcharges: i.surcharges(),
  })),
}));

export { unknownEndpoint as ALL } from '@/lib/http';
