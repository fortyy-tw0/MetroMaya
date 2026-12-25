import { InvalidInput } from '../errors';
import { InspectionType } from './InspectionType';

export type SizeId = 'MICRO' | 'SMALL' | 'MEDIUM' | 'LARGE';

/**
 * Size tier, worked out from the number of employees. Each tier carries its own pricing factors and decides
 * which extra inspections and documents it adds. Every constant overrides the abstract methods, so callers
 * never switch on the tier themselves.
 */
export abstract class BusinessSize {
  static readonly MICRO: BusinessSize = new (class extends BusinessSize {
    extraInspections() { return []; }
    extraDocuments() { return []; }
  })('MICRO', 'Micro', 1, 9, 1.00, 1.00);

  static readonly SMALL: BusinessSize = new (class extends BusinessSize {
    extraInspections() { return []; }
    extraDocuments() { return []; }
  })('SMALL', 'Small', 10, 99, 1.75, 1.25);

  static readonly MEDIUM: BusinessSize = new (class extends BusinessSize {
    extraInspections() { return [InspectionType.BUILDING]; }
    extraDocuments() { return ['Latest audited financial statements']; }
  })('MEDIUM', 'Medium', 100, 199, 3.00, 1.50);

  static readonly LARGE: BusinessSize = new (class extends BusinessSize {
    extraInspections() { return [InspectionType.BUILDING, InspectionType.ENVIRONMENTAL]; }
    extraDocuments() { return ['Latest audited financial statements', 'Certificate of occupancy for the premises']; }
  })('LARGE', 'Large', 200, Infinity, 5.00, 2.00);

  protected constructor(
    readonly id: SizeId,
    readonly label: string,
    private readonly minEmployees: number,
    private readonly maxEmployees: number,
    /** Multiplies the industry's base permit fee. */
    readonly feeMultiplier: number,
    /** Multiplies inspection fees and on-site time, because bigger premises take longer to check. */
    readonly inspectionFactor: number,
  ) {}

  /** Inspections this tier requires on top of the ones its industry requires. */
  abstract extraInspections(): InspectionType[];

  /** Documents this tier must bring on top of the standard and industry documents. */
  abstract extraDocuments(): string[];

  static values(): BusinessSize[] {
    return [BusinessSize.MICRO, BusinessSize.SMALL, BusinessSize.MEDIUM, BusinessSize.LARGE];
  }

  static of(id: string): BusinessSize {
    const size = BusinessSize.values().find((s) => s.id === id);
    if (!size) throw new Error('Unknown business size: ' + id);
    return size;
  }

  static fromEmployees(employees: number): BusinessSize {
    const size = BusinessSize.values().find((s) => employees >= s.minEmployees && employees <= s.maxEmployees);
    if (!size) throw new InvalidInput('Number of employees must be at least 1.');
    return size;
  }

  /** Plain-language range, for example "10 to 99 employees". */
  get range(): string {
    return this.maxEmployees === Infinity
      ? `${this.minEmployees} or more employees`
      : `${this.minEmployees} to ${this.maxEmployees} employees`;
  }
}
