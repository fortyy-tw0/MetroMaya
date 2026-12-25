import type { FeeLine } from './FeeBreakdown';
import { Industry } from './Industry';
import { InspectionType } from './InspectionType';

/** Clinics, pharmacies, laboratories and other health facilities. */
export class HealthcareIndustry extends Industry {
  constructor() {
    super('healthcare', 'Healthcare', 'Clinics, pharmacies and laboratories.', 3000);
  }

  requiredInspections(): InspectionType[] {
    return [InspectionType.SANITARY, InspectionType.FIRE_SAFETY, InspectionType.BUILDING];
  }

  requiredDocuments(): string[] {
    return ['Health department licence to operate', 'Medical waste disposal contract'];
  }

  override surcharges(): FeeLine[] {
    return [{ label: 'Health facility regulatory fee', amount: 700 }];
  }
}
