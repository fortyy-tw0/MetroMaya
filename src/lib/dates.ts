import { InvalidInput } from './errors';

/** Calendar dates are "YYYY-MM-DD" and times are "HH:mm" strings, so they compare correctly with < and >. */
export type IsoDate = string;
export type IsoTime = string;

/** Tells the time; tests or tools can swap it. */
export type Clock = () => Date;

const BAD_FORMAT = 'Invalid date or time format.';
const pad = (n: number, width = 2) => String(n).padStart(width, '0');

function utc(date: IsoDate): Date {
  return new Date(date + 'T00:00:00Z');
}

function iso(d: Date): IsoDate {
  return pad(d.getUTCFullYear(), 4) + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
}

export function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = utc(value);
  return !Number.isNaN(d.getTime()) && iso(d) === value;   // rejects 2026-02-30
}

export function parseDate(value: string | null | undefined): IsoDate {
  if (!value || !isDate(value)) throw new InvalidInput(BAD_FORMAT);
  return value;
}

/** "08:00" or "08:00:00" → "08:00". */
export function parseTime(value: string | null | undefined): IsoTime {
  const m = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:\.0+)?)?$/.exec(value ?? '');
  if (!m) throw new InvalidInput(BAD_FORMAT);
  return m[1] + ':' + m[2] + (m[3] && m[3] !== '00' ? ':' + m[3] : '');
}

/** "2026-11" → "2026-11", or an error with the given message. */
export function parseMonth(value: string | null | undefined, message = BAD_FORMAT): string {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value ?? '')) throw new InvalidInput(message);
  return value as string;
}

export function monthOf(date: IsoDate): string { return date.slice(0, 7); }

/** Every date in a "YYYY-MM" month. */
export function daysOfMonth(month: string): IsoDate[] {
  const [y, m] = month.split('-').map(Number);
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => month + '-' + pad(i + 1));
}

export function addDays(date: IsoDate, days: number): IsoDate {
  const d = utc(date);
  d.setUTCDate(d.getUTCDate() + days);
  return iso(d);
}

/** Same day of the month `months` later, or that month's last day when it is shorter. */
export function addMonths(date: IsoDate, months: number): IsoDate {
  const [y, m, day] = date.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return iso(new Date(Date.UTC(y, m - 1 + months, Math.min(day, last))));
}

export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((utc(to).getTime() - utc(from).getTime()) / 86_400_000);
}

/** 0 = Sunday … 6 = Saturday. */
export function dayOfWeek(date: IsoDate): number { return utc(date).getUTCDay(); }
export function isWeekend(date: IsoDate): boolean { return dayOfWeek(date) % 6 === 0; }

/** "November 16, 2026" */
export function longDate(date: IsoDate): string {
  return utc(date).toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' });
}

/** "Monday, November 16" */
export function weekdayDate(date: IsoDate): string {
  return utc(date).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' });
}

/** "13:00" → "1:00 PM" */
export function clockTime(time: IsoTime): string {
  const h = Number(time.slice(0, 2));
  return (h % 12 || 12) + ':' + time.slice(3, 5) + ' ' + (h < 12 ? 'AM' : 'PM');
}

/** Today's date and the current time in the city's time zone, whatever zone the server runs in. */
export class LocalClock {
  constructor(private readonly zone: string, readonly now: Clock = () => new Date()) {}

  /** "YYYY-MM-DDTHH:mm:ss" local time. */
  dateTime(): string {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
      timeZone: this.zone, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).formatToParts(this.now()).map((p) => [p.type, p.value]));
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
  }

  today(): IsoDate { return this.dateTime().slice(0, 10); }
  time(): IsoTime { return this.dateTime().slice(11, 16); }

  /** True when that local date and time is already behind us. */
  isPast(date: IsoDate, time: IsoTime, plusMinutes = 0): boolean {
    const at = new Date(`${date}T${time.length === 5 ? time + ':00' : time}Z`).getTime() + plusMinutes * 60_000;
    return at < new Date(this.dateTime() + 'Z').getTime();
  }
}
