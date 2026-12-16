import { addDays, salonInstant, weekdayOf } from '@/lib/format';

import type { HoursRow, Period } from './api';

// ------------------------------------------------------------ time helpers

/** "HH:mm" -> minutes after midnight. */
export function toMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

/** minutes after midnight -> "HH:mm" (0..1440). */
export function fromMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Moves a "HH:mm" by `steps` × 30 min, clamped to [min, max]. */
export function stepTime(time: string, steps: number, min = '00:00', max = '23:30'): string {
  const next = toMinutes(time) + steps * 30;
  return fromMinutes(Math.min(toMinutes(max), Math.max(toMinutes(min), next)));
}

// ----------------------------------------------------------- working hours

/** Monday first, as people read a week. Values are Postgres weekdays (0 = Sunday). */
export const WEEK = [
  { weekday: 1, label: 'Monday' },
  { weekday: 2, label: 'Tuesday' },
  { weekday: 3, label: 'Wednesday' },
  { weekday: 4, label: 'Thursday' },
  { weekday: 5, label: 'Friday' },
  { weekday: 6, label: 'Saturday' },
  { weekday: 0, label: 'Sunday' },
] as const;

export type DayHours = { weekday: number; enabled: boolean; startTime: string; endTime: string };

const DEFAULT_START = '09:00';
const DEFAULT_END = '18:00';

/** 7 rows (Mon–Sun) for the editor; days without a row are off. */
export function hoursToForm(rows: readonly HoursRow[]): DayHours[] {
  return WEEK.map(({ weekday }) => {
    const row = rows.find((r) => r.weekday === weekday);
    return row
      ? { weekday, enabled: true, startTime: row.startTime, endTime: row.endTime }
      : { weekday, enabled: false, startTime: DEFAULT_START, endTime: DEFAULT_END };
  });
}

/** Editor rows -> rows for set_working_hours, or the first invalid weekday. */
export function formToHours(
  days: readonly DayHours[],
): { ok: true; rows: HoursRow[] } | { ok: false; weekday: number } {
  const rows: HoursRow[] = [];
  for (const day of days) {
    if (!day.enabled) continue;
    if (toMinutes(day.endTime) <= toMinutes(day.startTime))
      return { ok: false, weekday: day.weekday };
    rows.push({ weekday: day.weekday, startTime: day.startTime, endTime: day.endTime });
  }
  return { ok: true, rows };
}

// ---------------------------------------------------------------- time off

export type TimeOffForm = {
  /** Salon-local "YYYY-MM-DD". */
  fromDate: string;
  /** Last day for an all-day block (defaults to fromDate). */
  toDate: string;
  allDay: boolean;
  startTime: string;
  endTime: string;
  /** Repeat weekly on these weekdays (0 = Sunday) until `repeatUntil`, inclusive. */
  repeat: { weekdays: number[]; until: string } | null;
};

export const MAX_PERIODS = 400;

/**
 * Turns the time-off form into concrete UTC periods for add_time_off. Wall
 * clock times are converted in the SALON timezone per date, so a repeating
 * 13:00 lunch stays at 13:00 across DST changes.
 */
export function expandTimeOff(
  form: TimeOffForm,
  timezone: string,
): { ok: true; periods: Period[] } | { ok: false; error: string } {
  const toDate = form.toDate < form.fromDate ? form.fromDate : form.toDate;

  if (!form.allDay && toMinutes(form.endTime) <= toMinutes(form.startTime)) {
    return { ok: false, error: 'The end time must be after the start time.' };
  }

  const period = (date: string, lastDate = date): Period => ({
    starts_at: (form.allDay
      ? salonInstant(date, '00:00', timezone)
      : salonInstant(date, form.startTime, timezone)
    ).toISOString(),
    ends_at: (form.allDay
      ? salonInstant(addDays(lastDate, 1), '00:00', timezone)
      : salonInstant(date, form.endTime, timezone)
    ).toISOString(),
  });

  if (!form.repeat) {
    return {
      ok: true,
      periods: [form.allDay ? period(form.fromDate, toDate) : period(form.fromDate)],
    };
  }

  if (form.repeat.weekdays.length === 0) {
    return { ok: false, error: 'Pick at least one weekday to repeat on.' };
  }
  if (form.repeat.until < form.fromDate) {
    return { ok: false, error: 'The repeat end date must be on or after the start date.' };
  }
  const periods: Period[] = [];
  for (let d = form.fromDate; d <= form.repeat.until; d = addDays(d, 1)) {
    if (form.repeat.weekdays.includes(weekdayOf(d))) periods.push(period(d));
    if (periods.length > MAX_PERIODS) {
      return { ok: false, error: 'That repeats too many times. Choose an earlier end date.' };
    }
  }
  if (periods.length === 0) {
    return { ok: false, error: 'None of the chosen weekdays fall in that date range.' };
  }
  return { ok: true, periods };
}

// ---------------------------------------------------------------- settings

/** A valid IANA timezone name for this JS engine. The database re-checks it. */
export function isValidTimeZone(name: string): boolean {
  if (!name || !name.includes('/')) return name === 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

/** All IANA names this device knows, if the engine can list them (for suggestions). */
export function knownTimeZones(): string[] {
  const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
  try {
    return intl.supportedValuesOf?.('timeZone') ?? [];
  } catch {
    return [];
  }
}

/** A recognised ISO 4217 code (3 uppercase letters that Intl can format). */
export function isValidCurrency(code: string): boolean {
  if (!/^[A-Z]{3}$/.test(code)) return false;
  try {
    new Intl.NumberFormat('en-US', { style: 'currency', currency: code });
    return true;
  } catch {
    return false;
  }
}
