import type { BusinessSize, SizeId } from './BusinessSize';

/**
 * A business permits office. Each office offers some services and serves some business sizes, and each of its
 * time slots holds `capacityPerSlot` bookings.
 */
export class Office {
  constructor(
    readonly id: string,
    readonly name: string,
    readonly address: string,
    readonly capacityPerSlot: number,
    readonly serviceIds: readonly string[],
    readonly sizesServed: readonly SizeId[],
  ) {}

  offers(serviceId: string): boolean { return this.serviceIds.includes(serviceId); }
  serves(size: BusinessSize): boolean { return this.sizesServed.includes(size.id); }
}
