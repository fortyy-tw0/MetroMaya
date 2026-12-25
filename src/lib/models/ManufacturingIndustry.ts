import type { FeeLine } from './FeeBreakdown';
import { Industry } from './Industry';
import { InspectionType } from './InspectionType';

/** Factories, workshops, fabrication and processing. */
export class ManufacturingIndustry extends Industry {
  constructor() {
    super('manufacturing', 'Manufacturing', 'Factories, workshops, fabrication and processing.', 3500);
  }

  requiredInspections(): InspectionType[] {
    return [InspectionType.BUILDING, InspectionType.FIRE_SAFETY, InspectionType.ENVIRONMENTAL];
  }

  requiredDocuments(): string[] {
    return [
      'Environmental compliance certificate or certificate of non-coverage',
      'Inventory of hazardous materials (if any)',
    ];
  }

  override surcharges(): FeeLine[] {
    return [{ label: 'Pollution control fee', amount: 800 }];
  }
}
