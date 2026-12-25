import type { Business } from './Business';
import { FeeBreakdown } from './FeeBreakdown';
import type { InspectionType } from './InspectionType';
import { PermitService } from './PermitService';

const RENEWAL_DISCOUNT = 0.80;

/**
 * Yearly renewal of an existing permit. Cheaper than a new permit, and only the inspections that repeat every
 * year are charged again.
 */
export class RenewalService extends PermitService {
  constructor() {
    super('renewal', 'Annual renewal', 'Renew your business permit for the new year.');
  }

  baseDocuments(): string[] {
    return [
      "Last year's mayor's permit",
      'Renewed barangay business clearance',
      'Sworn statement of gross sales or receipts for last year',
      'Community tax certificate (cedula)',
    ];
  }

  protected extraDocumentsFor(business: Business): string[] {
    return business.size.extraDocuments();
  }

  inspectionsFor(business: Business): InspectionType[] {
    return PermitService.allInspections(business).filter((type) => type.recurringOnRenewal);
  }

  computeFee(business: Business): FeeBreakdown {
    const size = business.size;
    const fee = new FeeBreakdown()
      .add(`Annual renewal fee (${size.label.toLowerCase()})`,
        business.industry.baseFee * RENEWAL_DISCOUNT * size.feeMultiplier)
      .addAll(business.industry.surcharges());
    PermitService.addInspectionLines(fee, this.inspectionsFor(business), size);
    return fee.add('Filing and processing fee', 100);
  }

  estimatedMinutes(business: Business): number {
    return PermitService.scaledMinutes(20, business.size);
  }
}
