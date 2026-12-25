import { randomUUID } from 'node:crypto';
import type { IsoDate, IsoTime } from '../dates';
import type { Appointment } from '../models/Appointment';
import type { OfficePolicy } from '../models/OfficePolicy';
import type { StaffAccount } from '../models/StaffAccount';
import {
  tally, type AppointmentRepository, type CountByTime, type NotificationEventRepository, type OfficePolicyRepository,
  type RateLimitRepository, type StaffAccountRepository, type WaitlistEntry, type WaitlistRepository,
} from './types';

/** Keeps appointments in memory for a quick local run. Data is lost when the server restarts. */
export class InMemoryAppointmentRepository implements AppointmentRepository {
  private readonly byReference = new Map<string, Appointment>();

  private active(): Appointment[] {
    return [...this.byReference.values()].filter((a) => a.isActive && !a.walkIn);
  }

  async save(a: Appointment) { this.byReference.set(a.referenceNo, a); }
  async remove(referenceNo: string) { this.byReference.delete(referenceNo); }

  async findByReference(referenceNo: string | null | undefined) {
    return this.byReference.get(referenceNo?.trim().toUpperCase() ?? '') ?? null;
  }

  async findByCheckInCode(code: string) {
    return (code && [...this.byReference.values()].find((a) => a.checkInCode === code)) || null;
  }

  async listByOfficeRange(officeId: string, from: IsoDate, to: IsoDate) {
    const key = (a: Appointment) => a.date + a.time + a.referenceNo;
    return [...this.byReference.values()]
      .filter((a) => a.office.id === officeId && a.date >= from && a.date <= to)
      .sort((a, b) => (key(a) < key(b) ? -1 : 1));
  }

  async officialReceiptExists(officeId: string, receiptNo: string) {
    return [...this.byReference.values()].some((a) => a.office.id === officeId
      && a.counterPayment?.officialReceiptNo.toLowerCase() === receiptNo.toLowerCase());
  }

  async acceptAtOffice(a: Appointment, when: string) {
    if (a.acceptedAt) return a;
    const sameDay = await this.listByOfficeRange(a.office.id, a.date, a.date);
    const next = Math.max(0, ...sameDay.map((other) => other.queueNumber ?? 0)) + 1;
    a.accept(when);
    a.queueNumber = next;
    await this.save(a);
    return a;
  }

  async countActive(officeId: string, date: IsoDate, time: IsoTime) {
    return this.active().filter((a) => a.office.id === officeId && a.date === date && a.time === time).length;
  }

  async countActiveByDateTime(officeId: string, from: IsoDate, to: IsoDate) {
    const counts = new Map<IsoDate, CountByTime>();
    this.active().filter((a) => a.office.id === officeId && a.date >= from && a.date <= to)
      .forEach((a) => tally(counts, a.date, a.time));
    return counts;
  }

  async findActiveByEmail(email: string) {
    return this.active().filter((a) => a.applicant.email === email.toLowerCase());
  }

  async countActiveByVerifiedId(verifiedId: string) {
    return this.active().filter((a) => a.applicant.verifiedId === verifiedId).length;
  }
}

export class InMemoryOfficePolicyRepository implements OfficePolicyRepository {
  private readonly policies = new Map<string, OfficePolicy>();
  async find(officeId: string) { return this.policies.get(officeId) ?? null; }
  async save(policy: OfficePolicy) { this.policies.set(policy.officeId, policy); }
}

export class InMemoryStaffAccountRepository implements StaffAccountRepository {
  private readonly accounts = new Map<string, StaffAccount>();
  async find(username: string) { return this.accounts.get(username) ?? null; }
  async all() { return [...this.accounts.values()].sort((a, b) => (a.username < b.username ? -1 : 1)); }
  async save(account: StaffAccount) { this.accounts.set(account.username, account); }
}

export class InMemoryNotificationEventRepository implements NotificationEventRepository {
  private readonly sent = new Set<string>();
  async hasSent(eventKey: string) { return this.sent.has(eventKey); }
  async markSent(eventKey: string) { this.sent.add(eventKey); }
}

export class InMemoryWaitlistRepository implements WaitlistRepository {
  private entries: WaitlistEntry[] = [];

  async add(officeId: string, date: IsoDate, email: string) {
    if (this.entries.some((e) => e.officeId === officeId && e.date === date && e.email === email)) return;
    this.entries.push({ id: randomUUID(), officeId, date, email });
  }

  async waiting(officeId: string, date: IsoDate) {
    return this.entries.filter((e) => e.officeId === officeId && e.date === date);
  }

  async countWaiting(email: string, from: IsoDate) {
    return this.entries.filter((e) => e.email === email && e.date >= from).length;
  }

  async markNotified(id: string) { this.entries = this.entries.filter((e) => e.id !== id); }
}

export class InMemoryRateLimitRepository implements RateLimitRepository {
  private readonly counts = new Map<string, { hits: number; expiresAt: number }>();

  async hit(bucket: string, windowSeconds: number, amount: number) {
    const now = Date.now();
    if (this.counts.size > 10_000) for (const [key, c] of this.counts) if (c.expiresAt <= now) this.counts.delete(key);
    const current = this.counts.get(bucket);
    const live = current && current.expiresAt > now ? current : { hits: 0, expiresAt: now + windowSeconds * 1000 };
    live.hits = Math.max(0, live.hits + amount);
    this.counts.set(bucket, live);
    return live.hits;
  }
}
