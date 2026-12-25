import type { Business } from './Business';
import type { BusinessSize } from './BusinessSize';
import type { FeeBreakdown } from './FeeBreakdown';
import type { InspectionType } from './InspectionType';

/**
 * Everything a business owner needs to know before booking: the fee, the inspections that apply, the documents
 * to bring and how long the visit takes.
 */
export interface Quote {
  size: BusinessSize;
  fee: FeeBreakdown;
  inspections: InspectionType[];
  requirements: string[];
  estimatedMinutes: number;
}

/**
 * Something a business can book a slot for. Each subclass works out its own fee, inspections, documents and
 * visit length for a given business (polymorphism), while quote() stays the same for all of them.
 */
export abstract class PermitService {
  protected constructor(readonly id: string, readonly name: string, readonly description: string) {}

  /** Documents everyone using this service must bring. */
  abstract baseDocuments(): string[];

  /** Extra documents that depend on the business. */
  protected abstract extraDocumentsFor(business: Business): string[];

  abstract inspectionsFor(business: Business): InspectionType[];

  abstract computeFee(business: Business): FeeBreakdown;

  /** Time the owner should expect to spend at the counter or with the inspectors. */
  abstract estimatedMinutes(business: Business): number;

  /** Template method: the same steps for every service. Subclasses change the steps, never the recipe. */
  readonly quote = (business: Business): Quote => ({
    size: business.size,
    fee: this.computeFee(business),
    inspections: this.inspectionsFor(business),
    requirements: [...this.baseDocuments(), ...this.extraDocumentsFor(business)],
    estimatedMinutes: this.estimatedMinutes(business),
  });

  // ---- helpers shared by the subclasses ----

  /** Every inspection the business needs: its industry's, then its size tier's, without repeats. */
  protected static allInspections(business: Business): InspectionType[] {
    return [...new Set([...business.industry.requiredInspections(), ...business.size.extraInspections()])];
  }

  /** Inspection fees grow with the size of the premises. */
  protected static addInspectionLines(fee: FeeBreakdown, inspections: InspectionType[], size: BusinessSize): void {
    inspections.forEach((type) => fee.add(type.label, type.fee * size.inspectionFactor));
  }

  protected static scaledMinutes(baseMinutes: number, size: BusinessSize): number {
    return Math.round(baseMinutes * size.inspectionFactor);
  }
}
