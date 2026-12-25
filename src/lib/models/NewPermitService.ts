import type { Business } from './Business';
import { FeeBreakdown } from './FeeBreakdown';
import type { InspectionType } from './InspectionType';
import { PermitService } from './PermitService';

/** First-time application for a mayor's permit. Needs every inspection the business is subject to. */
export class NewPermitService extends PermitService {
  constructor() {
    super('new-permit', 'New business permit', 'Apply for a permit to open a new business in the city.');
  }

  baseDocuments(): string[] {
    return [
      'DTI, SEC or CDA registration certificate',
      'Barangay business clearance',
      'Lease contract or land title for the business location',
      'Community tax certificate (cedula)',
      'Zoning or location clearance',
    ];
  }

  protected extraDocumentsFor(business: Business): string[] {
    return [...business.industry.requiredDocuments(), ...business.size.extraDocuments()];
  }

  inspectionsFor(business: Business): InspectionType[] {
    return PermitService.allInspections(business);
  }

  computeFee(business: Business): FeeBreakdown {
    const size = business.size;
    const fee = new FeeBreakdown()
      .add(`Business permit fee (${size.label.toLowerCase()})`, business.industry.baseFee * size.feeMultiplier)
      .addAll(business.industry.surcharges());
    PermitService.addInspectionLines(fee, this.inspectionsFor(business), size);
    return fee.add('Filing and processing fee', 150);
  }

  estimatedMinutes(business: Business): number {
    return PermitService.scaledMinutes(30, business.size);
  }
}
