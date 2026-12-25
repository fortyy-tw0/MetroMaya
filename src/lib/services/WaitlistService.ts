import { monthOf, type IsoDate } from '../dates';
import { BookingError } from '../errors';
import type { WaitlistRepository } from '../repositories/types';
import type { AppointmentService, DayAvailability } from './AppointmentService';
import type { NotificationService } from './NotificationService';

const MAX_DAYS_PER_EMAIL = 5;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * "Notify me if a place opens": someone can join the list for a fully booked day, and when a booking on that day is
 * cancelled or moved away, everyone waiting gets one email (whoever books first gets the place). Only on while
 * booking emails can be sent.
 */
export class WaitlistService {
  constructor(private readonly appointments: AppointmentService, private readonly repository: WaitlistRepository,
              private readonly notifications: NotificationService) {}

  get enabled(): boolean { return this.notifications.canSendConfirmation; }

  async join(officeId: string | undefined, date: IsoDate, rawEmail: string | undefined): Promise<void> {
    if (!this.enabled) throw new BookingError('The waitlist is turned off right now.');
    const email = rawEmail?.trim().toLowerCase() ?? '';
    if (email.length > 254 || !EMAIL.test(email)) throw new BookingError('Enter a valid email address.');
    const office = this.appointments.catalog.office(officeId);
    const day = await this.day(office.id, date);
    if (!day.open) throw new BookingError('That day is not open for booking.');
    if (day.remaining > 0) throw new BookingError('That day has open places again. Pick a time now.');
    if (await this.repository.countWaiting(email, this.appointments.today()) >= MAX_DAYS_PER_EMAIL) {
      throw new BookingError(`You're already waiting for ${MAX_DAYS_PER_EMAIL} days. Book an open day instead.`);
    }
    await this.repository.add(office.id, date, email);
  }

  /** Called after a booking leaves a day (cancelled or moved). Emails everyone waiting, once. Never throws. */
  async placeOpened(officeId: string, date: IsoDate): Promise<void> {
    if (!this.enabled || date < this.appointments.today()) return;
    try {
      const day = await this.day(officeId, date);
      if (!day.open || day.remaining === 0) return;
      const office = this.appointments.catalog.office(officeId);
      for (const entry of await this.repository.waiting(officeId, date)) {
        if (await this.notifications.placeOpened(office, date, entry.email, entry.id)) await this.repository.markNotified(entry.id);
      }
    } catch (e) {
      console.error('Waitlist check failed: ' + (e instanceof Error ? e.name : typeof e));
    }
  }

  private async day(officeId: string, date: IsoDate): Promise<DayAvailability> {
    const days = await this.appointments.monthAvailability(officeId, monthOf(date));
    return days.find((d) => d.date === date)!;
  }
}
