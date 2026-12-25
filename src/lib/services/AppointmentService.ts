import { randomCode, randomToken, sameSecret, sha256, type LinkVault } from '../crypto';
import { addDays, addMonths, daysOfMonth, isWeekend, longDate, type IsoDate, type IsoTime, type LocalClock } from '../dates';
import { BookingError, InvalidInput, NotFound } from '../errors';
import { Applicant } from '../models/Applicant';
import { Appointment } from '../models/Appointment';
import { Business } from '../models/Business';
import { CounterPayment } from '../models/CounterPayment';
import { cents } from '../models/FeeBreakdown';
import type { Office } from '../models/Office';
import { checklist, OfficePolicy, type Closure } from '../models/OfficePolicy';
import { Payment } from '../models/Payment';
import type { PermitService, Quote } from '../models/PermitService';
import type { AppointmentRepository, OfficePolicyRepository } from '../repositories/types';
import type { Catalog } from './Catalog';
import type { Holiday, HolidayCalendar } from './holidays';
import { sampleCityRate } from './sampleCityRates';

/** Bookings open up to this many months ahead. */
export const MAX_MONTHS_AHEAD = 3;

/** Hourly slots, 8:00 to 16:00, with a lunch break at 12:00. */
export const SLOT_TIMES: readonly IsoTime[] = ['08:00', '09:00', '10:00', '11:00', '13:00', '14:00', '15:00', '16:00'];

/** A verified person may hold at most this many active bookings at once (anti-spam). */
export const MAX_ACTIVE_PER_PERSON = 3;

/** The ways to pay a real LGU e-payment page usually offers; here they only label the demo receipt. */
const PAYMENT_CHANNELS = new Map([
  ['qrph', 'QR Ph'],
  ['ewallet', 'E-wallet'],
  ['online-banking', 'Online banking'],
  ['landbank', 'LANDBANK Link.BizPortal'],
]);

const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** Letters and digits that can't be mistaken for each other when copied by hand (no 0/O, 1/I/L). */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** The raw access code is returned once; only its SHA-256 hash is stored. */
export interface BookingResult { appointment: Appointment; managementToken: string }

export interface SlotInfo { time: IsoTime; capacity: number; remaining: number; available: boolean }

/** One day on the booking calendar: whether the office is open, why not, and places left across its slots. */
export interface DayAvailability { date: IsoDate; open: boolean; reason: string | null; remaining: number; capacity: number }

/**
 * The code as it was issued, or null if it can't be one. Short codes are forgiving: any case, with or without the
 * dash or spaces. Long codes from bookings made before short codes keep working exactly as issued.
 */
export function normaliseAccessCode(code: string | null | undefined): string | null {
  const trimmed = code?.trim() ?? '';
  if (/^[A-Za-z0-9_-]{43}$/.test(trimmed)) return trimmed;
  const compact = trimmed.toUpperCase().replace(/[\s-]/g, '');
  if (compact.length !== 8 || [...compact].some((c) => !CODE_ALPHABET.includes(c))) return null;
  return compact.slice(0, 4) + '-' + compact.slice(4);
}

/**
 * A private access code short enough to note down, e.g. "7KQ4-M2XP": 8 random characters from 31, about 40 bits.
 * It only works together with its booking reference, so guessing it is out of reach.
 */
const newAccessCode = () => randomCode(CODE_ALPHABET, 4) + '-' + randomCode(CODE_ALPHABET, 4);

/**
 * All booking rules live here: weekdays that aren't regular holidays, up to 3 months ahead, fixed hourly slots,
 * per-slot capacity, offices that only offer some services and serve some business sizes, one active booking per
 * business per service, and at most 3 active bookings per verified person (eGovPH or ID scan).
 */
export class AppointmentService {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly repository: AppointmentRepository,
    readonly catalog: Catalog,
    private readonly clock: LocalClock,
    private readonly holidays: HolidayCalendar,
    private readonly policies: OfficePolicyRepository,
    private readonly vault: LinkVault,
  ) {}

  /** Runs one change at a time in this server, so a check and the save that relies on it aren't interleaved. */
  private exclusive<T>(change: () => Promise<T>): Promise<T> {
    const run = this.queue.then(change);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private now(): string { return this.clock.now().toISOString(); }

  // ---- office settings ----

  async policy(officeId: string): Promise<OfficePolicy> {
    const office = this.catalog.office(officeId);
    return await this.policies.find(officeId)
      ?? new OfficePolicy(officeId, SLOT_TIMES, office.capacityPerSlot, new Map(), new Map());
  }

  private updatePolicy(officeId: string, change: (policy: OfficePolicy) => OfficePolicy): Promise<OfficePolicy> {
    return this.exclusive(async () => {
      const updated = change(await this.policy(officeId));
      await this.policies.save(updated);
      return updated;
    });
  }

  updateSchedule(officeId: string, times: IsoTime[], capacity: number) {
    return this.updatePolicy(officeId, (policy) => policy.withSchedule(times, capacity));
  }

  async updateClosure(officeId: string, date: IsoDate, closed: Closure | null) {
    if (date < addDays(this.today(), -1) || date > addMonths(this.today(), 12)) {
      throw new InvalidInput('Choose a closure date within the next year.');
    }
    return this.updatePolicy(officeId, (policy) => policy.withClosure(date, closed));
  }

  async updateChecklist(officeId: string, serviceId: string | undefined, documents: string[], instructions: string) {
    const service = this.catalog.service(serviceId);
    const list = checklist(documents, instructions, this.today());
    return this.updatePolicy(officeId, (policy) => policy.withChecklist(service.id, list));
  }

  // ---- reading ----

  today(): IsoDate { return this.clock.today(); }

  /** The last day that can be booked: 3 months from today. */
  lastBookableDate(): IsoDate { return addMonths(this.today(), MAX_MONTHS_AHEAD); }

  /** Regular holidays from today to the last bookable day, when offices are closed. */
  upcomingHolidays(): Holiday[] { return this.holidays.between(this.today(), this.lastBookableDate()); }

  /** Office-scoped staff view. Authorization is enforced by the API before calling this method. */
  async listForOffice(officeId: string, from: IsoDate, to: IsoDate): Promise<Appointment[]> {
    this.catalog.office(officeId);
    if (from > to || to > addMonths(from, 12)) throw new InvalidInput('Choose a valid date range up to one year.');
    return this.repository.listByOfficeRange(officeId, from, to);
  }

  /** Prices a service for a type of business and head count, without booking anything. */
  quote(serviceId: string | undefined, industryId: string | undefined, employees: number): Quote {
    const service = this.catalog.service(serviceId);
    return service.quote(Business.forEstimate(this.catalog.industry(industryId), employees));
  }

  /** The service's quote plus the documents this office asks for. */
  private async quoteForOffice(service: PermitService, business: Business, officeId: string): Promise<Quote> {
    const base = service.quote(business);
    const extra = (await this.policy(officeId)).checklists.get(service.id)?.documents ?? [];
    return { ...base, requirements: [...new Set([...base.requirements, ...extra])] };
  }

  async slots(officeId: string | undefined, date: IsoDate): Promise<SlotInfo[]> {
    const office = this.catalog.office(officeId);
    const policy = await this.policy(office.id);
    this.checkDate(office, policy, date);
    const taken = (await this.repository.countActiveByDateTime(office.id, date, date)).get(date);
    return policy.slotTimes.map((time) => {
      const remaining = Math.max(0, policy.capacityPerSlot - (taken?.get(time) ?? 0));
      return { time, capacity: policy.capacityPerSlot, remaining, available: remaining > 0 && !this.clock.isPast(date, time) };
    });
  }

  /** Every day of a month for an office: closed days with their reason, open days with places left. */
  async monthAvailability(officeId: string | undefined, month: string): Promise<DayAvailability[]> {
    const office = this.catalog.office(officeId);
    const days = daysOfMonth(month);
    const [policy, taken] = await Promise.all([
      this.policy(office.id),
      this.repository.countActiveByDateTime(office.id, days[0], days[days.length - 1]),
    ]);
    return days.map((date) => {
      let reason = this.closedReason(policy, date);
      let remaining = 0, capacity = 0;
      if (!reason) {
        for (const time of policy.slotTimes) {
          if (this.clock.isPast(date, time)) continue;   // slots already gone today
          capacity += policy.capacityPerSlot;
          remaining += Math.max(0, policy.capacityPerSlot - (taken.get(date)?.get(time) ?? 0));
        }
        if (capacity === 0) reason = 'No slots left today';
      }
      return { date, open: !reason, reason, remaining, capacity };
    });
  }

  private closedReason(policy: OfficePolicy, date: IsoDate): string | null {
    if (date < this.today()) return 'Past';
    if (date > this.lastBookableDate()) return 'Not open for booking yet';
    if (isWeekend(date)) return 'Weekend';
    return this.holidays.holidayOn(date)?.name ?? policy.closures.get(date)?.reason ?? null;
  }

  async find(referenceNo: string): Promise<Appointment> {
    const a = await this.repository.findByReference(referenceNo);
    if (!a) throw new NotFound('No booking found for that reference number.');
    return a;
  }

  /** A booking reference is public and never authorizes an applicant-facing lookup or change. */
  async findManaged(referenceNo: string, accessCode: string | null | undefined): Promise<Appointment> {
    const code = normaliseAccessCode(accessCode);
    const a = code ? await this.repository.findByReference(referenceNo) : null;
    if (!code || !a?.managementTokenHash || !sameSecret(a.managementTokenHash, sha256(code))) {
      throw new NotFound('Booking not found or private access code is invalid.');
    }
    return a;
  }

  /** An opaque QR code only locates a booking for a separately authenticated office worker. */
  async findByCheckInCode(code: string): Promise<Appointment> {
    const a = await this.repository.findByCheckInCode(code);
    if (!a) throw new NotFound('No booking found for that check-in code.');
    return a;
  }

  // ---- booking, moving, cancelling ----

  book(serviceId: string | undefined, officeId: string | undefined, date: IsoDate, time: IsoTime,
       applicant: Applicant, business: Business): Promise<BookingResult> {
    return this.exclusive(async () => {
      const service = this.catalog.service(serviceId);
      const office = this.catalog.office(officeId);
      const serviceName = service.name.toLowerCase();
      if (!office.offers(service.id)) {
        throw new BookingError(`${office.name} does not offer ${serviceName}. Please choose another office.`);
      }
      if (!office.serves(business.size)) {
        throw new BookingError(`${office.name} does not serve ${business.size.label.toLowerCase()} businesses. Please choose the main office.`);
      }
      const policy = await this.checkSlot(office, date, time);

      if (applicant.verifiedId
        && await this.repository.countActiveByVerifiedId(applicant.verifiedId) >= MAX_ACTIVE_PER_PERSON) {
        throw new BookingError(`You already have ${MAX_ACTIVE_PER_PERSON} active bookings. `
          + 'Cancel one on Track a booking to book another.');
      }
      const mine = await this.repository.findActiveByEmail(applicant.email);
      if (mine.some((a) => a.service.id === service.id && a.business.name.toLowerCase() === business.name.toLowerCase())) {
        throw new BookingError(`You already have an active booking for ${serviceName} for ${business.name}. Cancel it first to book a new one.`);
      }

      const appointment = await this.newAppointment(service, office, applicant, business, date, time);
      const managementToken = this.issueAccessCode(appointment);
      appointment.checkInCode = randomToken(24);
      await this.repository.save(appointment);
      await this.keepPlace(policy, appointment, () => this.repository.remove(appointment.referenceNo));
      return { appointment, managementToken };
    });
  }

  cancel(referenceNo: string, accessCode: string | null): Promise<Appointment> {
    return this.exclusive(async () => {
      const a = await this.findManaged(referenceNo, accessCode);
      a.cancel();
      await this.repository.save(a);
      return a;
    });
  }

  /** Returns the moved booking and the day it left. */
  reschedule(referenceNo: string, date: IsoDate, time: IsoTime, accessCode: string | null) {
    return this.exclusive(async () => {
      const a = await this.findManaged(referenceNo, accessCode);
      if (!a.isActive) throw new BookingError('A cancelled booking cannot be moved.');
      if (date === a.date && time === a.time) throw new BookingError('Please choose a different date or time.');
      return this.move(a, date, time);
    });
  }

  /** District-head initiated move, with the same capacity and acceptance protections as applicant moves. */
  moveAtOffice(referenceNo: string, date: IsoDate, time: IsoTime) {
    return this.exclusive(async () => {
      const a = await this.find(referenceNo);
      if (!a.isActive || a.acceptedAt || a.walkIn) throw new BookingError('Only an unaccepted scheduled booking can be moved.');
      if (date === a.date && time === a.time) throw new BookingError('Choose a different date or time.');
      return this.move(a, date, time);
    });
  }

  private async move(a: Appointment, date: IsoDate, time: IsoTime) {
    const policy = await this.checkSlot(a.office, date, time);
    const before = { date: a.date, time: a.time };
    a.moveTo(date, time);
    await this.repository.save(a);
    await this.keepPlace(policy, a, () => {
      a.moveTo(before.date, before.time);
      return this.repository.save(a);
    });
    return { appointment: a, leftDate: before.date };
  }

  /** Staff-assisted recovery for existing bookings and lost private codes. Revokes the old code. */
  resetManagement(referenceNo: string): Promise<BookingResult> {
    return this.exclusive(async () => {
      const appointment = await this.find(referenceNo);
      const managementToken = this.issueAccessCode(appointment);
      appointment.checkInCode ??= randomToken(24);
      await this.repository.save(appointment);
      return { appointment, managementToken };
    });
  }

  private issueAccessCode(a: Appointment): string {
    const code = newAccessCode();
    a.managementTokenHash = sha256(code);
    a.managementTokenCiphertext = this.vault.encrypt(code);
    return code;
  }

  private async newAppointment(service: PermitService, office: Office, applicant: Applicant, business: Business,
                               date: IsoDate, time: IsoTime): Promise<Appointment> {
    const quote = await this.quoteForOffice(service, business, office.id);
    let referenceNo: string;
    do referenceNo = `BPL-${date.replaceAll('-', '')}-${randomCode(REF_ALPHABET, 5)}`;
    while (await this.repository.findByReference(referenceNo));
    return new Appointment({ referenceNo, applicant, business, service, office, quote, createdAt: this.now() }, date, time);
  }

  // ---- rules ----

  private checkDate(office: Office, policy: OfficePolicy, date: IsoDate): void {
    if (date < this.today()) throw new BookingError('That date has already passed.');
    if (date > this.lastBookableDate()) {
      throw new BookingError(`Slots open up to ${MAX_MONTHS_AHEAD} months in advance, until ${longDate(this.lastBookableDate())}.`);
    }
    if (isWeekend(date)) throw new BookingError('Offices are closed on weekends. Please choose a weekday.');
    const holiday = this.holidays.holidayOn(date);
    if (holiday) throw new BookingError(`Offices are closed on ${holiday.name}, a regular holiday. Please choose another day.`);
    const closed = policy.closures.get(date);
    if (closed) throw new BookingError(`${office.name} is closed: ${closed.reason}`);
  }

  private async checkSlot(office: Office, date: IsoDate, time: IsoTime): Promise<OfficePolicy> {
    const policy = await this.policy(office.id);
    this.checkDate(office, policy, date);
    if (!policy.slotTimes.includes(time)) throw new BookingError('Please choose one of the available time slots.');
    if (this.clock.isPast(date, time)) throw new BookingError('That time has already passed.');
    if (await this.repository.countActive(office.id, date, time) >= policy.capacityPerSlot) {
      throw new BookingError('That time slot is full. Please pick another.');
    }
    return policy;
  }

  /**
   * Counts the slot again after saving. The site may run as several server instances, and two of them can each see
   * the last place free at the same moment; whoever finds the slot over capacity gives the place back.
   */
  private async keepPlace(policy: OfficePolicy, a: Appointment, undo: () => Promise<void>): Promise<void> {
    if (await this.repository.countActive(a.office.id, a.date, a.time) <= policy.capacityPerSlot) return;
    await undo();
    throw new BookingError('That time slot is full. Please pick another.');
  }

  // ---- demo fee payment (no money moves) ----

  /** What the applicant owes: the booking's fee snapshot scaled by its city's sample rate, rounded like the page. */
  amountDue(a: Appointment): number {
    const rate = sampleCityRate(a.office.id);
    return cents(a.quote.fee.lines.reduce((total, line) => total + cents(line.amount * rate), 0));
  }

  /** Starts (or restarts) a demo payment for a confirmed, unpaid booking through the chosen channel. */
  startPayment(referenceNo: string, channelId: string | undefined, accessCode: string | null): Promise<Appointment> {
    return this.exclusive(async () => {
      const a = await this.findManaged(referenceNo, accessCode);
      if (!a.isActive) throw new BookingError("A cancelled booking can't be paid.");
      if (a.payment?.isPaid) throw new BookingError('This booking is already paid.');
      const channel = PAYMENT_CHANNELS.get(channelId ?? '');
      if (!channel) throw new BookingError("Choose how you'd like to pay.");
      a.payment = Payment.start(`${a.referenceNo}-P${randomCode(REF_ALPHABET, 16)}`, channel, this.amountDue(a), this.now());
      await this.repository.save(a);
      return a;
    });
  }

  /** The booking a payment transaction belongs to. Transaction ids are the booking reference plus "-P" and a code. */
  async findByPaymentTxn(txn: string): Promise<Appointment> {
    const id = txn.trim().toUpperCase();
    const cut = id.lastIndexOf('-P');
    const a = cut > 0 ? await this.repository.findByReference(id.slice(0, cut)) : null;
    if (!a || a.payment?.transactionId !== id) throw new NotFound("This payment link isn't valid or has expired.");
    return a;
  }

  /** Marks a demo payment paid and issues a demo acknowledgement receipt number. Paying twice changes nothing. */
  completePayment(txn: string): Promise<Appointment> {
    return this.exclusive(async () => {
      const a = await this.findByPaymentTxn(txn);
      if (!a.isActive) throw new BookingError("This booking was cancelled, so it can't be paid.");
      if (a.payment && !a.payment.isPaid) {
        a.payment.markPaid(`AR-DEMO-${this.today().replaceAll('-', '')}-${randomCode(REF_ALPHABET, 5)}`, this.now());
        await this.repository.save(a);
      }
      return a;
    });
  }

  // ---- office counter ----

  /** Office check-in is idempotent; payment remains a separate, live status. */
  acceptAtOffice(referenceNo: string): Promise<Appointment> {
    return this.exclusive(async () => {
      const a = await this.find(referenceNo);
      if (!a.isActive) throw new BookingError('This booking cannot be accepted.');
      return this.repository.acceptAtOffice(a, this.now());
    });
  }

  markNoShow(referenceNo: string): Promise<Appointment> {
    return this.exclusive(async () => {
      const a = await this.find(referenceNo);
      if (!this.clock.isPast(a.date, a.time, 30)) {
        throw new BookingError('Wait at least 30 minutes after the appointment time before marking a no-show.');
      }
      a.markNoShow(this.now());
      await this.repository.save(a);
      return a;
    });
  }

  /** Treasurer-verified city hall payment. Online demo payments remain a separate record. */
  recordCounterPayment(referenceNo: string, amount: number, receiptNo: string | undefined, treasurer: string) {
    return this.exclusive(async () => {
      const a = await this.find(referenceNo);
      if (!a.isActive) throw new BookingError('Payment cannot be recorded for a closed booking.');
      if (a.counterPayment) throw new BookingError('A city hall payment is already recorded for this booking.');
      const payment = new CounterPayment(amount, receiptNo, this.now(), treasurer);
      if (await this.repository.officialReceiptExists(a.office.id, payment.officialReceiptNo)) {
        throw new BookingError('This official receipt number is already recorded for this office.');
      }
      a.counterPayment = payment;
      await this.repository.save(a);
      return a;
    });
  }

  /** Records an arriving visitor without consuming an online appointment slot. */
  createWalkIn(serviceId: string | undefined, officeId: string, applicant: Applicant, business: Business) {
    return this.exclusive(async () => {
      const service = this.catalog.service(serviceId);
      const office = this.catalog.office(officeId);
      if (!office.offers(service.id) || !office.serves(business.size)) {
        throw new BookingError('This office does not serve the chosen service or business size.');
      }
      const a = await this.newAppointment(service, office, applicant, business, this.today(), this.clock.time());
      a.walkIn = true;
      await this.repository.save(a);
      return this.repository.acceptAtOffice(a, this.now());
    });
  }

  /** Admin-only demo data: fill every remaining slot on an open day with clearly synthetic records. */
  seedFullyBookedDay(officeId: string, date: IsoDate): Promise<number> {
    return this.exclusive(async () => {
      const office = this.catalog.office(officeId);
      const policy = await this.policy(officeId);
      this.checkDate(office, policy, date);
      if (policy.slotTimes.length * policy.capacityPerSlot > 200) {
        throw new BookingError('For a demo seed, set no more than 200 total daily places.');
      }
      let created = 0;
      for (const time of policy.slotTimes) {
        if (this.clock.isPast(date, time)) continue;
        const taken = await this.repository.countActive(officeId, date, time);
        for (let place = taken; place < policy.capacityPerSlot; place++) {
          const number = ++created;
          // the random part keeps a second fill of the same day from repeating an earlier demo booking
          const suffix = `${date.replaceAll('-', '')}-${time.replace(':', '')}-${number}-${randomCode(CODE_ALPHABET, 4)}`;
          const applicant = new Applicant(`Demo Visitor ${number}`, `demo-${officeId}-${suffix}@example.invalid`, '09123456789');
          const business = Business.of(`Demo Business ${suffix}`, `Simulation record only, ${office.name}`, this.catalog.industry('retail'), 2);
          const a = await this.newAppointment(this.catalog.service('new-permit'), office, applicant, business, date, time);
          a.managementTokenHash = sha256(newAccessCode());
          a.checkInCode = randomToken(24);
          a.demoRecord = true;
          await this.repository.save(a);
        }
      }
      return created;
    });
  }
}
