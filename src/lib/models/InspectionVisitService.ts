import type { Business } from './Business';
import { FeeBreakdown } from './FeeBreakdown';
import type { InspectionType } from './InspectionType';
import { PermitService } from './PermitService';

/** Books an inspection team to visit the premises. No permit fee, only the inspections themselves. */
export class InspectionVisitService extends PermitService {
  constructor() {
    super('inspection', 'Inspection visit', 'Schedule the inspectors to check your premises.');
  }

  baseDocuments(): string[] {
    return [
      'A representative of the business with a valid ID',
      'Copy of your permit or application receipt',
      'Floor plan or sketch of the premises',
    ];
  }

  protected extraDocumentsFor(): string[] {
    return [];
  }

  inspectionsFor(business: Business): InspectionType[] {
    return PermitService.allInspections(business);
  }

  computeFee(business: Business): FeeBreakdown {
    const fee = new FeeBreakdown();
    PermitService.addInspectionLines(fee, this.inspectionsFor(business), business.size);
    return fee.add('Inspector dispatch fee', 100);
  }

  /** The team checks everything in one visit, so the time adds up. */
  estimatedMinutes(business: Business): number {
    const total = this.inspectionsFor(business).reduce((sum, type) => sum + type.minutes, 0);
    return PermitService.scaledMinutes(total, business.size);
  }
}
