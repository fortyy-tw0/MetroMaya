import { hmac } from '../crypto';
import { TooManyRequests } from '../errors';
import type { RateLimitRepository } from '../repositories/types';

export const MINUTE = 60;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** At most `max` in `seconds`. `name` keeps the counts of different limits apart. */
export interface Limit { name: string; max: number; seconds: number; message: string }

const later = (what: string) => `Too many ${what} from your connection. Please wait a while and try again.`;

/**
 * Generous on purpose: a whole class, office or mobile network can share one internet address. They are there to stop
 * a script, not a busy room.
 */
export const LIMITS = {
  idScanHour: { name: 'id-scan-hour', max: 40, seconds: HOUR, message: later('ID scans') },
  idScanDay: { name: 'id-scan-day', max: 120, seconds: DAY, message: later('ID scans') },
  /** Everyone together: caps what a flood from many addresses can cost. */
  idScanSite: { name: 'id-scan-site', max: 500, seconds: DAY,
    message: 'ID scanning has reached its limit for now. Please verify with eGovPH, or try again tomorrow.' },
  egov: { name: 'egov', max: 60, seconds: HOUR, message: later('verification attempts') },
  book: { name: 'book', max: 60, seconds: HOUR, message: later('booking attempts') },
  waitlist: { name: 'waitlist', max: 40, seconds: HOUR, message: later('waitlist requests') },
  /** Wrong private access codes. Right ones are never counted. */
  wrongCode: { name: 'wrong-code', max: 30, seconds: 15 * MINUTE, message: later('wrong access codes') },
  /** Confirmation emails to one address, so booking and cancelling can't be used to flood someone's inbox. */
  emailTo: { name: 'email-to', max: 6, seconds: DAY, message: 'Too many emails to that address today.' },
  /** Failed sign-ins from one connection, to one username and to all of them. */
  login: { name: 'login', max: 5, seconds: 15 * MINUTE, message: 'Too many sign-in attempts. Try again in 15 minutes.' },
  loginAny: { name: 'login-any', max: 30, seconds: 15 * MINUTE, message: 'Too many sign-in attempts. Try again in 15 minutes.' },
} satisfies Record<string, Limit>;

export class RateLimiter {
  /** Buckets this instance knows are full, and until when. */
  private readonly full = new Map<string, number>();

  /** `key` keeps the stored names from being turned back into addresses. */
  constructor(private readonly repository: RateLimitRepository, private readonly key: string) {}

  private bucket(limit: Limit, who: string) {
    return limit.name + ':' + hmac('metromaya-rate-limit:' + this.key, limit.name + '|' + who).toString('base64url').slice(0, 27);
  }

  /** Counts one more, and says whether it is still within the limit. */
  async allow(limit: Limit, who: string): Promise<boolean> {
    const bucket = this.bucket(limit, who);
    if (await this.repository.hit(bucket, limit.seconds, 1) <= limit.max) return true;
    if (this.full.size > 5000) this.full.clear();
    this.full.set(bucket, Date.now() + MINUTE * 1000);
    return false;
  }

  /** Counts one more; throws once it is over the limit. */
  async check(limit: Limit, who: string): Promise<void> {
    if (!await this.allow(limit, who)) throw new TooManyRequests(limit.message);
  }

  /** Throws if this instance recently saw the limit passed. Counts nothing and asks nobody. */
  refuseIfFull(limit: Limit, who: string): void {
    if ((this.full.get(this.bucket(limit, who)) ?? 0) > Date.now()) throw new TooManyRequests(limit.message);
  }

  /** Takes one back, for something that turned out to be fine. */
  async forgive(limit: Limit, who: string): Promise<void> {
    await this.repository.hit(this.bucket(limit, who), limit.seconds, -1);
  }
}

/**
 * Who a request comes from, as far as limits are concerned: the IPv4 address, or the first half of an IPv6 one (a
 * single home or phone gets that whole range).
 */
export function network(address: string): string {
  const ip = address.trim().toLowerCase();
  const v4 = /^(?:::ffff:)?(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
  if (v4) return v4[1];
  if (!ip.includes(':')) return ip || 'unknown';
  const [head, tail] = ip.split('::');
  const start = head ? head.split(':') : [], end = tail ? tail.split(':') : [];
  const groups = tail === undefined ? start : [...start, ...Array(Math.max(0, 8 - start.length - end.length)).fill('0'), ...end];
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':');
}
