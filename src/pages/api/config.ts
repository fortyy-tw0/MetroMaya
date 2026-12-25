import { app } from '@/lib/app';
import { api } from '@/lib/http';
import { windowJson } from '@/lib/json';
import { BusinessSize } from '@/lib/models/BusinessSize';

export const prerender = false;

/** Today's date, the booking window, the size tiers and which optional features are on. */
export const GET = api(() => {
  const { appointments, waitlist, passes, egov, idScanner } = app();
  return {
    today: appointments.today(),
    ...windowJson(),
    sizes: BusinessSize.values().map((size) => ({
      id: size.id,
      label: size.label,
      range: size.range,
      feeMultiplier: size.feeMultiplier,
      inspectionFactor: size.inspectionFactor,
      extraInspections: size.extraInspections().map((type) => type.label),
      extraDocuments: size.extraDocuments(),
    })),
    waitlist: waitlist.enabled,
    // verification comes first on the booking page; the widget needs partnerCode and host (secrets stay here)
    ...(passes && {
      verify: {
        egov: egov && { partnerCode: egov.partnerCode, host: egov.baseUrl },
        idScan: idScanner !== null,
      },
    }),
  };
});

export { unknownEndpoint as ALL } from '@/lib/http';
