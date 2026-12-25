import type { IsoDate, IsoTime } from '../dates';
import type { Appointment } from '../models/Appointment';
import type { OfficePolicy } from '../models/OfficePolicy';
import type { StaffAccount } from '../models/StaffAccount';

/** How many active bookings each time of a day holds. */
export type CountByTime = Map<IsoTime, number>;

/** Storage contract. Swap the in-memory version for the database one without touching the service layer. */
export interface AppointmentRepository {
  save(appointment: Appointment): Promise<void>;
  /** Removes a booking that was only just saved and turned out not to fit (see AppointmentService.keepPlace). */
  remove(referenceNo: string): Promise<void>;
  findByReference(referenceNo: string | null | undefined): Promise<Appointment | null>;
  /** Staff-only lookup by the opaque code printed in a booking's check-in QR. */
  findByCheckInCode(checkInCode: string): Promise<Appointment | null>;
  /** All appointments (including cancelled) in one office and inclusive date range, for staff operations. */
  listByOfficeRange(officeId: string, from: IsoDate, to: IsoDate): Promise<Appointment[]>;
  officialReceiptExists(officeId: string, officialReceiptNo: string): Promise<boolean>;
  /** Atomically assigns the next office queue number on arrival. */
  acceptAtOffice(appointment: Appointment, when: string): Promise<Appointment>;
  /** Active appointments for an office at an exact date and time. */
  countActive(officeId: string, date: IsoDate, time: IsoTime): Promise<number>;
  /** Active appointments for an office over a date range, per day and time. */
  countActiveByDateTime(officeId: string, from: IsoDate, to: IsoDate): Promise<Map<IsoDate, CountByTime>>;
  /** Active appointments belonging to the given email address. */
  findActiveByEmail(email: string): Promise<Appointment[]>;
  /** How many active appointments the verified person with this ID holds. */
  countActiveByVerifiedId(verifiedId: string): Promise<number>;
}

export interface OfficePolicyRepository {
  find(officeId: string): Promise<OfficePolicy | null>;
  save(policy: OfficePolicy): Promise<void>;
}

export interface StaffAccountRepository {
  find(username: string): Promise<StaffAccount | null>;
  all(): Promise<StaffAccount[]>;
  save(account: StaffAccount): Promise<void>;
}

/** Which emails have gone out, so none is sent twice. */
export interface NotificationEventRepository {
  hasSent(eventKey: string): Promise<boolean>;
  markSent(eventKey: string): Promise<void>;
}

export interface WaitlistEntry { id: string; officeId: string; date: IsoDate; email: string }

/** People waiting for a place on a fully booked day ("Notify me if a place opens"). */
export interface WaitlistRepository {
  /** Adds the email to that day's list; joining the same day twice is not an error. */
  add(officeId: string, date: IsoDate, email: string): Promise<void>;
  /** Entries for that office and day that have not been emailed yet, oldest first. */
  waiting(officeId: string, date: IsoDate): Promise<WaitlistEntry[]>;
  /** How many days from `from` on this email is still waiting for. */
  countWaiting(email: string, from: IsoDate): Promise<number>;
  markNotified(id: string): Promise<void>;
}

/** Counts per bucket that start again when their window has passed. */
export interface RateLimitRepository {
  /** Adds `amount` (which may be negative) and returns the new count. */
  hit(bucket: string, windowSeconds: number, amount: number): Promise<number>;
}

/** Adds one booking to a per-day, per-time count. */
export function tally(counts: Map<IsoDate, CountByTime>, date: IsoDate, time: IsoTime): void {
  const day = counts.get(date) ?? new Map<IsoTime, number>();
  counts.set(date, day.set(time, (day.get(time) ?? 0) + 1));
}
