import { Industry } from './Industry';
import { InspectionType } from './InspectionType';

/** Stores, trading and wholesale. */
export class RetailIndustry extends Industry {
  constructor() {
    super('retail', 'Retail & trading', 'Stores, groceries, trading and wholesale.', 1500);
  }

  requiredInspections(): InspectionType[] {
    return [InspectionType.FIRE_SAFETY, InspectionType.BUILDING];
  }

  requiredDocuments(): string[] {
    return [];
  }
}
