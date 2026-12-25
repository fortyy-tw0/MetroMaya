import type { FeeLine } from './FeeBreakdown';
import type { InspectionType } from './InspectionType';

/**
 * A line of business. Each subclass decides its own base fee, required inspections, documents and any extra
 * regulatory charges, so the rest of the system just asks the industry.
 */
export abstract class Industry {
  protected constructor(
    readonly id: string,
    readonly name: string,
    readonly description: string,
    /** Permit fee for a micro business. Larger businesses pay a multiple of this. */
    readonly baseFee: number,
  ) {}

  /** Inspections this industry always needs, regardless of size. */
  abstract requiredInspections(): InspectionType[];

  /** Documents this industry must bring on top of the standard ones. */
  abstract requiredDocuments(): string[];

  /** Extra regulatory charges for this industry. None by default. */
  surcharges(): FeeLine[] { return []; }
}
