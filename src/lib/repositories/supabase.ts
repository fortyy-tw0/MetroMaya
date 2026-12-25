import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { parseDate, parseTime, type IsoDate, type IsoTime } from '../dates';
import { BookingError, Unavailable } from '../errors';
import { Applicant } from '../models/Applicant';
import { Appointment, type AppointmentStatus } from '../models/Appointment';
import { Business } from '../models/Business';
import { BusinessSize } from '../models/BusinessSize';
import { CounterPayment } from '../models/CounterPayment';
import { FeeBreakdown, type FeeLine } from '../models/FeeBreakdown';
import { InspectionType } from '../models/InspectionType';
import { checklist, closure, OfficePolicy, type Checklist, type Closure } from '../models/OfficePolicy';
import { Payment } from '../models/Payment';
import type { Quote } from '../models/PermitService';
import { parseRole, StaffAccount, USERNAME } from '../models/StaffAccount';
import { InMemoryRateLimitRepository } from './memory';
import type { Catalog } from '../services/Catalog';
import {
  tally, type AppointmentRepository, type CountByTime, type NotificationEventRepository, type OfficePolicyRepository,
  type RateLimitRepository, type StaffAccountRepository, type WaitlistRepository,
} from './types';

// Rows come back as plain JSON; each repository turns them into checked model objects below.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
type Result<T> = { data: T | null; error: { code?: string; message: string } | null; status: number };

const PAGE = 500;

/**
 * The server's own Supabase client. It uses the project's secret (service role) key, which must never reach the
 * browser; row level security is on with no public policies, so nothing else can read or change the tables.
 */
export function supabaseAdmin(projectUrl: string, key: string): SupabaseClient {
  // accept the project URL with or without the REST path Supabase's dashboard shows ("…/rest/v1/")
  const url = projectUrl.trim().replace(/\/+$/, '').replace(/\/rest\/v1$/, '');
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (key.startsWith('sb_')) headers.delete('Authorization');   // the newer keys aren't tokens; apikey is enough
        const timeout = AbortSignal.timeout(10_000);
        return fetch(input, { ...init, headers, signal: init?.signal ? AbortSignal.any([timeout, init.signal]) : timeout });
      },
    },
  });
}

/** The rows, or an Unavailable error whose message is safe to show. */
function check<T>(res: Result<T>, message: string): T {
  if (res.error) {
    console.error(`Supabase ${res.status} (${message}): ${res.error.code ?? ''} ${res.error.message}`);
    throw new Unavailable(message);
  }
  return res.data as T;
}

const utcInstant = (value: string) => new Date(value).toISOString();

/** Bookings, in the table created by supabase/migrations/20261114000000_create_appointments.sql and later ones. */
export class SupabaseAppointmentRepository implements AppointmentRepository {
  constructor(private readonly db: SupabaseClient, private readonly catalog: Catalog) {}

  private table() { return this.db.from('appointments'); }
  private check<T>(res: Result<T>, what: string): T {
    return check(res, res.status === 0 ? 'The bookings database did not answer. Please try again.'
      : `Could not ${what} right now. Please try again in a moment.`);
  }

  async save(a: Appointment) {
    const res = await this.table().upsert(toRow(a), { onConflict: 'reference_no' });
    if (res.error?.code === '23505') {   // one of the database's own guards
      const text = res.error.message;
      if (text.includes('appointments_official_receipt_idx')) {
        throw new BookingError('This official receipt number is already recorded for this office.');
      }
      if (text.includes('appointments_office_queue_idx')) {
        throw new BookingError('The office queue changed while accepting this booking. Refresh and try again.');
      }
      throw new BookingError('You already have an active booking for this business and service. Cancel it first to book a new one.');
    }
    this.check(res, 'save the booking');
  }

  async remove(referenceNo: string) {
    this.check(await this.table().delete().eq('reference_no', referenceNo), 'save the booking');
  }

  async findByReference(referenceNo: string | null | undefined) {
    const ref = referenceNo?.trim().toUpperCase();
    return ref ? this.first('reference_no', ref) : null;
  }

  async findByCheckInCode(code: string) {
    return /^[A-Za-z0-9_-]{32}$/.test(code) ? this.first('checkin_code', code) : null;
  }

  private async first(column: string, value: string) {
    const rows = this.check(await this.table().select('*').eq(column, value).limit(1), 'read the bookings') as Row[];
    return rows.length ? this.toAppointment(rows[0]) : null;
  }

  async listByOfficeRange(officeId: string, from: IsoDate, to: IsoDate) {
    const rows = await this.paged((start) => this.table().select('*')
      .eq('office_id', officeId).gte('appt_date', from).lte('appt_date', to)
      .order('appt_date').order('appt_time').order('reference_no').range(start, start + PAGE - 1));
    return rows.map((row) => this.toAppointment(row));
  }

  async officialReceiptExists(officeId: string, receiptNo: string) {
    // An exact match; the case-insensitive unique index catches case variants when the row is saved.
    const rows = this.check(await this.table().select('reference_no').eq('office_id', officeId)
      .eq('counter_payment->>officialReceiptNo', receiptNo).limit(1), 'read the bookings') as Row[];
    return rows.length > 0;
  }

  async acceptAtOffice(a: Appointment, when: string) {
    const rows = this.check(await this.db.rpc('office_accept_booking',
      { p_reference_no: a.referenceNo, p_accepted_at: when }), 'accept the booking') as Row[];
    if (!rows.length) throw new Unavailable('The booking was not accepted.');
    return this.toAppointment(rows[0]);
  }

  async countActive(officeId: string, date: IsoDate, time: IsoTime) {
    const rows = this.check(await this.table().select('reference_no').eq('status', 'CONFIRMED').eq('walk_in', false)
      .eq('office_id', officeId).eq('appt_date', date).eq('appt_time', time), 'read the bookings') as Row[];
    return rows.length;
  }

  async countActiveByDateTime(officeId: string, from: IsoDate, to: IsoDate) {
    const rows = await this.paged((start) => this.table().select('reference_no,appt_date,appt_time')
      .eq('status', 'CONFIRMED').eq('walk_in', false).eq('office_id', officeId)
      .gte('appt_date', from).lte('appt_date', to)
      .order('appt_date').order('appt_time').order('reference_no').range(start, start + PAGE - 1));
    const counts = new Map<IsoDate, CountByTime>();
    rows.forEach((row) => tally(counts, row.appt_date, parseTime(row.appt_time)));
    return counts;
  }

  async findActiveByEmail(email: string) {
    const rows = this.check(await this.table().select('*').eq('status', 'CONFIRMED').eq('walk_in', false)
      .eq('email', email.trim().toLowerCase()), 'read the bookings') as Row[];
    return rows.map((row) => this.toAppointment(row));
  }

  async countActiveByVerifiedId(verifiedId: string) {
    const rows = this.check(await this.table().select('reference_no').eq('status', 'CONFIRMED').eq('walk_in', false)
      .eq('verified_id', verifiedId), 'read the bookings') as Row[];
    return rows.length;
  }

  private async paged(page: (start: number) => PromiseLike<Result<unknown>>): Promise<Row[]> {
    const rows: Row[] = [];
    for (;;) {
      const next = this.check(await page(rows.length), 'read the bookings') as Row[];
      rows.push(...next);
      if (next.length < PAGE) return rows;
    }
  }

  private toAppointment(row: Row): Appointment {
    const a = new Appointment({
      referenceNo: row.reference_no,
      applicant: new Applicant(row.owner_name, row.email, row.phone, row.verified_id),
      business: Business.of(row.business_name, row.business_address, this.catalog.industry(row.industry_id), Number(row.employees)),
      service: this.catalog.service(row.service_id),
      office: this.catalog.office(row.office_id),
      quote: quoteFromJson(row.quote),
      createdAt: utcInstant(row.created_at),
    }, parseDate(row.appt_date), parseTime(row.appt_time), row.status as AppointmentStatus);
    a.payment = Payment.fromRecord(row.payment);
    a.acceptedAt = row.accepted_at ? utcInstant(row.accepted_at) : null;
    a.managementTokenHash = row.management_token_hash ?? null;
    a.managementTokenCiphertext = row.management_token_ciphertext ?? null;
    a.checkInCode = row.checkin_code ?? null;
    a.queueNumber = row.queue_number ?? null;
    a.walkIn = row.walk_in === true;
    a.demoRecord = row.demo_record === true;
    a.counterPayment = CounterPayment.fromRecord(row.counter_payment);
    a.noShowAt = row.no_show_at ? utcInstant(row.no_show_at) : null;
    return a;
  }
}

function toRow(a: Appointment): Row {
  const row: Row = {
    reference_no: a.referenceNo,
    status: a.status,
    service_id: a.service.id,
    office_id: a.office.id,
    appt_date: a.date,
    appt_time: a.time,
    business_name: a.business.name,
    business_address: a.business.address,
    industry_id: a.business.industry.id,
    employees: a.business.employeeCount,
    owner_name: a.applicant.fullName,
    email: a.applicant.email,
    phone: a.applicant.phone,
    quote: quoteToJson(a.quote),
    created_at: a.createdAt,
    updated_at: new Date().toISOString(),
  };
  // Optional columns are only sent once they hold something, so bookings keep saving if a later migration hasn't run.
  const optional: Row = {
    verified_id: a.applicant.verifiedId,
    payment: a.payment?.toRecord(),
    accepted_at: a.acceptedAt,
    management_token_hash: a.managementTokenHash,
    management_token_ciphertext: a.managementTokenCiphertext,
    checkin_code: a.checkInCode,
    queue_number: a.queueNumber,
    walk_in: a.walkIn || null,
    demo_record: a.demoRecord || null,
    counter_payment: a.counterPayment?.toRecord(),
    no_show_at: a.noShowAt,
  };
  for (const [column, value] of Object.entries(optional)) if (value != null) row[column] = value;
  return row;
}

/** The quote is stored as a snapshot, so a booking keeps the fees it was made with. */
function quoteToJson(q: Quote) {
  return {
    size: q.size.id,
    fee: q.fee.lines,
    inspections: q.inspections.map((type) => type.id),
    requirements: q.requirements,
    estimatedMinutes: q.estimatedMinutes,
  };
}

function quoteFromJson(value: Row | string): Quote {
  const m: Row = typeof value === 'string' ? JSON.parse(value) : value;
  return {
    size: BusinessSize.of(m.size),
    fee: new FeeBreakdown().addAll(m.fee as FeeLine[]),
    inspections: (m.inspections as string[]).map((id) => InspectionType.of(id)),
    requirements: (m.requirements as unknown[]).map(String),
    estimatedMinutes: Number(m.estimatedMinutes),
  };
}

export class SupabaseOfficePolicyRepository implements OfficePolicyRepository {
  private static readonly DOWN = 'Office settings storage did not answer. Please try again in a moment.';
  constructor(private readonly db: SupabaseClient) {}

  async find(officeId: string) {
    const rows = check(await this.db.from('office_policies').select('*').eq('office_id', officeId).limit(1),
      SupabaseOfficePolicyRepository.DOWN) as Row[];
    if (!rows.length) return null;
    const row = rows[0];
    return new OfficePolicy(officeId, (row.slot_times as string[]).map(parseTime), Number(row.capacity_per_slot),
      new Map(Object.entries(row.closures as Record<string, Closure>).map(([date, c]) => [date, closure(c.kind, c.reason)])),
      new Map(Object.entries(row.checklists as Record<string, Checklist>)
        .map(([service, c]) => [service, checklist(c.documents, c.instructions, c.updatedAt)])));
  }

  async save(policy: OfficePolicy) {
    check(await this.db.from('office_policies').upsert({
      office_id: policy.officeId,
      slot_times: policy.slotTimes,
      capacity_per_slot: policy.capacityPerSlot,
      closures: Object.fromEntries(policy.closures),
      checklists: Object.fromEntries(policy.checklists),
      updated_at: new Date().toISOString(),
    }, { onConflict: 'office_id' }), SupabaseOfficePolicyRepository.DOWN);
  }
}

export class SupabaseStaffAccountRepository implements StaffAccountRepository {
  private static readonly DOWN = 'Staff account storage is unavailable. Please try again in a moment.';
  private static readonly COLUMNS = 'username,password_hash,role,office_id,active';
  constructor(private readonly db: SupabaseClient) {}

  async find(username: string) {
    if (!USERNAME.test(username)) return null;
    const rows = check(await this.db.from('staff_accounts').select(SupabaseStaffAccountRepository.COLUMNS)
      .eq('username', username).limit(1), SupabaseStaffAccountRepository.DOWN) as Row[];
    return rows.length ? this.account(rows[0]) : null;
  }

  async all() {
    const rows = check(await this.db.from('staff_accounts').select(SupabaseStaffAccountRepository.COLUMNS)
      .order('username'), SupabaseStaffAccountRepository.DOWN) as Row[];
    return rows.map((row) => this.account(row));
  }

  async save(a: StaffAccount) {
    check(await this.db.from('staff_accounts').upsert({
      username: a.username, password_hash: a.passwordHash, role: a.role, office_id: a.officeId, active: a.active,
    }, { onConflict: 'username' }), SupabaseStaffAccountRepository.DOWN);
  }

  private account(row: Row) {
    return new StaffAccount(row.username, row.password_hash, parseRole(row.role), row.office_id, row.active === true);
  }
}

export class SupabaseNotificationEventRepository implements NotificationEventRepository {
  private static readonly DOWN = 'The notification log did not answer.';
  constructor(private readonly db: SupabaseClient) {}

  async hasSent(eventKey: string) {
    const rows = check(await this.db.from('notification_events').select('event_key').eq('event_key', eventKey).limit(1),
      SupabaseNotificationEventRepository.DOWN) as Row[];
    return rows.length > 0;
  }

  async markSent(eventKey: string) {
    check(await this.db.from('notification_events').upsert({ event_key: eventKey },
      { onConflict: 'event_key', ignoreDuplicates: true }), SupabaseNotificationEventRepository.DOWN);
  }
}

/** The waitlist table (migration 20261123000000_add_waitlist.sql). */
export class SupabaseWaitlistRepository implements WaitlistRepository {
  private static readonly DOWN = 'The waitlist is not available right now. Please try again later.';
  constructor(private readonly db: SupabaseClient) {}

  async add(officeId: string, date: IsoDate, email: string) {
    const res = await this.db.from('waitlist').insert({ office_id: officeId, date, email });
    if (res.error?.code === '23505') return;   // already on the list for that day
    check(res, SupabaseWaitlistRepository.DOWN);
  }

  async waiting(officeId: string, date: IsoDate) {
    const rows = check(await this.db.from('waitlist').select('id,office_id,date,email').eq('office_id', officeId)
      .eq('date', date).is('notified_at', null).order('created_at').limit(200), SupabaseWaitlistRepository.DOWN) as Row[];
    return rows.map((row) => ({ id: String(row.id), officeId: row.office_id, date: row.date, email: row.email }));
  }

  async countWaiting(email: string, from: IsoDate) {
    const rows = check(await this.db.from('waitlist').select('id').eq('email', email).gte('date', from)
      .is('notified_at', null).limit(50), SupabaseWaitlistRepository.DOWN) as Row[];
    return rows.length;
  }

  async markNotified(id: string) {
    check(await this.db.from('waitlist').update({ notified_at: new Date().toISOString() }).eq('id', id),
      SupabaseWaitlistRepository.DOWN);
  }
}

/** Shared by all server instances. If the database can't count, this instance counts on its own instead. */
export class SupabaseRateLimitRepository implements RateLimitRepository {
  private readonly local = new InMemoryRateLimitRepository();
  constructor(private readonly db: SupabaseClient) {}

  async hit(bucket: string, windowSeconds: number, amount: number) {
    const { data, error } = await this.db.rpc('hit_rate_limit',
      { p_bucket: bucket, p_window_seconds: windowSeconds, p_amount: amount });
    if (!error && typeof data === 'number') return data;
    console.error(`Request limits are counted per server only (${error?.code ?? 'unexpected answer'}).`);
    return this.local.hit(bucket, windowSeconds, amount);
  }
}
