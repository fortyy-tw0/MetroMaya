import { Industry } from './Industry';
import { InspectionType } from './InspectionType';

/** Offices, consultancies, salons, repair shops and other service providers. */
export class ProfessionalServicesIndustry extends Industry {
  constructor() {
    super('services', 'Professional & personal services', 'Offices, consultancies, salons and repair shops.', 1200);
  }

  requiredInspections(): InspectionType[] {
    return [InspectionType.FIRE_SAFETY];
  }

  requiredDocuments(): string[] {
    return ['Professional licence or ID of the practitioner (if regulated)'];
  }
}
