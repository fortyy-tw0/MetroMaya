import type { FeeLine } from './FeeBreakdown';
import { Industry } from './Industry';
import { InspectionType } from './InspectionType';

/** Restaurants, bakeries, caterers, food stalls and beverage makers. */
export class FoodIndustry extends Industry {
  constructor() {
    super('food', 'Food & beverage', 'Restaurants, bakeries, caterers and food stalls.', 2200);
  }

  requiredInspections(): InspectionType[] {
    return [InspectionType.SANITARY, InspectionType.FIRE_SAFETY];
  }

  requiredDocuments(): string[] {
    return ['Health certificates for all food handlers', 'Water potability test result'];
  }

  override surcharges(): FeeLine[] {
    return [{ label: 'Sanitary permit fee', amount: 350 }];
  }
}
