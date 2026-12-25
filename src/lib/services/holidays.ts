import { addDays, dayOfWeek, type IsoDate } from '../dates';

export interface Holiday { date: IsoDate; name: string }

/** Which days government offices are closed for a holiday. Swap the calendar without touching the booking rules. */
export interface HolidayCalendar {
  holidayOn(date: IsoDate): Holiday | null;
  /** Every holiday from `from` to `to`, both included, in date order. */
  between(from: IsoDate, to: IsoDate): Holiday[];
}

/** Holidays proclaimed one by one (Eid'l Fitr, Eid'l Adha). Add each new proclamation here. */
// e.g. { date: '2027-03-10', name: "Eid'l Fitr" }. None for 2027 have been proclaimed yet (Nov 2026).
const PROCLAIMED: Holiday[] = [];

/** Western Easter Sunday (the anonymous Gregorian algorithm). */
export function easterSunday(year: number): IsoDate {
  const div = (x: number, y: number) => Math.floor(x / y);
  const a = year % 19, b = div(year, 100), c = year % 100, d = div(b, 4), e = b % 4;
  const f = div(b + 8, 25), g = div(b - f + 1, 3), h = (19 * a + b - d - g + 15) % 30;
  const i = div(c, 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = div(a + 11 * h + 22 * l, 451);
  const n = h + l - 7 * m + 114;
  return `${year}-${String(div(n, 31)).padStart(2, '0')}-${String((n % 31) + 1).padStart(2, '0')}`;
}

/**
 * The Philippines' regular holidays (Republic Act No. 9492, as amended), when government offices are closed.
 *
 * Most are worked out from the calendar, so every year is covered: the fixed dates, Maundy Thursday and Good Friday
 * (from Easter), and National Heroes Day (last Monday of August). This matches Proclamation No. 1006 (2026) and
 * Proclamation No. 1427 (2027). Eid'l Fitr and Eid'l Adha are proclaimed separately each year: see PROCLAIMED.
 */
export class PhilippineHolidayCalendar implements HolidayCalendar {
  holidayOn(date: IsoDate): Holiday | null {
    return this.forYear(Number(date.slice(0, 4))).find((h) => h.date === date) ?? null;
  }

  between(from: IsoDate, to: IsoDate): Holiday[] {
    const out: Holiday[] = [];
    for (let year = Number(from.slice(0, 4)); year <= Number(to.slice(0, 4)); year++) {
      out.push(...this.forYear(year).filter((h) => h.date >= from && h.date <= to));
    }
    return out.sort((a, b) => (a.date < b.date ? -1 : 1));
  }

  private forYear(year: number): Holiday[] {
    const easter = easterSunday(year);
    const lastOfAugust = `${year}-08-31`;
    return [
      { date: `${year}-01-01`, name: "New Year's Day" },
      { date: addDays(easter, -3), name: 'Maundy Thursday' },
      { date: addDays(easter, -2), name: 'Good Friday' },
      { date: `${year}-04-09`, name: 'Araw ng Kagitingan' },
      { date: `${year}-05-01`, name: 'Labor Day' },
      { date: `${year}-06-12`, name: 'Independence Day' },
      { date: addDays(lastOfAugust, -((dayOfWeek(lastOfAugust) + 6) % 7)), name: 'National Heroes Day' },
      { date: `${year}-11-30`, name: 'Bonifacio Day' },
      { date: `${year}-12-25`, name: 'Christmas Day' },
      { date: `${year}-12-30`, name: 'Rizal Day' },
      ...PROCLAIMED.filter((h) => h.date.startsWith(String(year))),
    ];
  }
}
