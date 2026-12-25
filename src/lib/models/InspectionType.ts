export type InspectionId = 'SANITARY' | 'FIRE_SAFETY' | 'BUILDING' | 'ENVIRONMENTAL';

/** The kinds of on-site inspection an LGU can require before it issues or renews a business permit. */
export class InspectionType {
  static readonly SANITARY = new InspectionType('SANITARY', 'Sanitary & health inspection', 250, 45, true);
  static readonly FIRE_SAFETY = new InspectionType('FIRE_SAFETY', 'Fire safety inspection', 400, 45, true);
  static readonly BUILDING = new InspectionType('BUILDING', 'Building & occupancy inspection', 350, 60, false);
  static readonly ENVIRONMENTAL = new InspectionType('ENVIRONMENTAL', 'Environmental compliance inspection', 600, 90, true);

  private constructor(
    readonly id: InspectionId,
    readonly label: string,
    /** Base fee for a micro business. Larger businesses pay more (see BusinessSize.inspectionFactor). */
    readonly fee: number,
    /** Base on-site time for a micro business. */
    readonly minutes: number,
    /** True if this inspection is repeated every year at renewal. */
    readonly recurringOnRenewal: boolean,
  ) {}

  static of(id: string): InspectionType {
    switch (id) {
      case 'SANITARY': return InspectionType.SANITARY;
      case 'FIRE_SAFETY': return InspectionType.FIRE_SAFETY;
      case 'BUILDING': return InspectionType.BUILDING;
      case 'ENVIRONMENTAL': return InspectionType.ENVIRONMENTAL;
      default: throw new Error('Unknown inspection type: ' + id);
    }
  }
}
