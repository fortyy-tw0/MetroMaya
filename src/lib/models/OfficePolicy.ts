import type { IsoDate, IsoTime } from '../dates';
import { InvalidInput } from '../errors';

export interface Closure { kind: string; reason: string }
export interface Checklist { documents: string[]; instructions: string; updatedAt: IsoDate }

export function closure(kind: string, reason: string | null | undefined): Closure {
  if (kind !== 'LOCAL_HOLIDAY' && kind !== 'EMERGENCY') throw new InvalidInput('Choose local holiday or emergency closure.');
  if (!reason?.trim() || reason.length > 160) throw new InvalidInput('Enter a closure reason up to 160 characters.');
  return { kind, reason: reason.trim() };
}

export function checklist(documents: string[], instructions: string, updatedAt: IsoDate): Checklist {
  if (documents.length > 20 || documents.some((d) => !d.trim() || d.length > 200)) {
    throw new InvalidInput('Use up to 20 documents, each under 200 characters.');
  }
  if (instructions.length > 2000) throw new InvalidInput('Instructions must be under 2,000 characters.');
  return { documents: [...documents], instructions: instructions.trim(), updatedAt };
}

/** Office-managed booking hours, capacity, local closures and service instructions. Never changed in place. */
export class OfficePolicy {
  constructor(
    readonly officeId: string,
    readonly slotTimes: readonly IsoTime[],
    readonly capacityPerSlot: number,
    readonly closures: ReadonlyMap<IsoDate, Closure>,
    readonly checklists: ReadonlyMap<string, Checklist>,
  ) {
    if (!Number.isInteger(capacityPerSlot) || capacityPerSlot < 1 || capacityPerSlot > 50) {
      throw new InvalidInput('Capacity must be between 1 and 50 per slot.');
    }
    if (!slotTimes.length || slotTimes.length > 20 || new Set(slotTimes).size !== slotTimes.length) {
      throw new InvalidInput('Choose 1–20 distinct appointment times.');
    }
    if (slotTimes.some((t) => t < '06:00' || t > '20:00')) {
      throw new InvalidInput('Appointment times must be between 06:00 and 20:00.');
    }
    if (slotTimes.some((t, i) => i > 0 && t <= slotTimes[i - 1])) {
      throw new InvalidInput('List appointment times in order.');
    }
  }

  withSchedule(times: IsoTime[], capacity: number): OfficePolicy {
    return new OfficePolicy(this.officeId, times, capacity, this.closures, this.checklists);
  }

  /** Closes a day, or opens it again when `closed` is null. */
  withClosure(date: IsoDate, closed: Closure | null): OfficePolicy {
    const updated = new Map(this.closures);
    if (closed) updated.set(date, closed); else updated.delete(date);
    return new OfficePolicy(this.officeId, this.slotTimes, this.capacityPerSlot, updated, this.checklists);
  }

  withChecklist(serviceId: string, list: Checklist): OfficePolicy {
    return new OfficePolicy(this.officeId, this.slotTimes, this.capacityPerSlot, this.closures,
      new Map(this.checklists).set(serviceId, list));
  }
}
