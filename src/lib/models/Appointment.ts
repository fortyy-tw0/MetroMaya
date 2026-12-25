import type { IsoDate, IsoTime } from '../dates';
import { BookingError } from '../errors';
import type { Applicant } from './Applicant';
import type { Business } from './Business';
import type { CounterPayment } from './CounterPayment';
import type { Office } from './Office';
import type { Payment } from './Payment';
import type { PermitService, Quote } from './PermitService';

export type AppointmentStatus = 'CONFIRMED' | 'CANCELLED' | 'NO_SHOW';

export interface BookingDetails {
  referenceNo: string;
  applicant: Applicant;
  business: Business;
  service: PermitService;
  office: Office;
  /** Saved at booking time, so later price changes never alter an existing booking. */
  quote: Quote;
  createdAt: string;
}

/** One booked slot. */
export class Appointment implements BookingDetails {
  readonly referenceNo: string;
  readonly applicant: Applicant;
  readonly business: Business;
  readonly service: PermitService;
  readonly office: Office;
  readonly quote: Quote;
  readonly createdAt: string;

  /** The demo fee payment, or null when the fees haven't been paid online. */
  payment: Payment | null = null;
  /** The private access code is stored only as a hash. Null on bookings made before this feature. */
  managementTokenHash: string | null = null;
  managementTokenCiphertext: string | null = null;
  /** Opaque office lookup code. It grants no access without a scoped staff login. */
  checkInCode: string | null = null;
  /** Staff-arrival sequence, unique within the office and appointment date. */
  queueNumber: number | null = null;
  walkIn = false;
  demoRecord = false;
  counterPayment: CounterPayment | null = null;
  /** When office staff accepted the applicant's booking at the counter. */
  acceptedAt: string | null = null;
  noShowAt: string | null = null;

  constructor(details: BookingDetails, public date: IsoDate, public time: IsoTime,
              public status: AppointmentStatus = 'CONFIRMED') {
    this.referenceNo = details.referenceNo;
    this.applicant = details.applicant;
    this.business = details.business;
    this.service = details.service;
    this.office = details.office;
    this.quote = details.quote;
    this.createdAt = details.createdAt;
  }

  get isActive(): boolean { return this.status === 'CONFIRMED'; }

  cancel(): void {
    if (!this.isActive) throw new BookingError('This booking is no longer active.');
    if (this.acceptedAt) throw new BookingError('This booking was accepted at the office and cannot be cancelled online.');
    this.status = 'CANCELLED';
  }

  moveTo(date: IsoDate, time: IsoTime): void {
    if (!this.isActive) throw new BookingError('A cancelled booking cannot be moved.');
    if (this.acceptedAt) throw new BookingError('This booking was accepted at the office and cannot be moved online.');
    this.date = date;
    this.time = time;
  }

  accept(when: string): void {
    if (!this.isActive) throw new BookingError('A cancelled booking cannot be accepted.');
    this.acceptedAt ??= when;
  }

  markNoShow(when: string): void {
    if (!this.isActive || this.acceptedAt || this.walkIn) {
      throw new BookingError('Only an unaccepted scheduled booking can be marked as a no-show.');
    }
    this.status = 'NO_SHOW';
    this.noShowAt = when;
  }
}
