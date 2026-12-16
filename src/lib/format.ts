import { TZDate } from '@date-fns/tz';

/**
 * Display helpers. Every date/time is shown in the SALON timezone (from
 * salon_settings), never the device timezone, and every price in the salon
 * currency, from integer minor units (SPEC.md §3.1, §3.8).
 */

/** Locale used for formatting. Fixed so labels are the same on every device. */
const LOCALE = 'en-US';

/**
 * Formats a duration in minutes for display, e.g. 30 -> "30 min", 90 -> "1 h 30 min".
 */
export function formatDuration(minutes: number): string {
  if (!Number.isInteger(minutes) || minutes < 0) {
    throw new RangeError(`Invalid duration: ${minutes}`);
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  if (rest === 0) return `${hours} h`;
  return `${hours} h ${rest} min`;
}

/** Number of decimal places of a currency (USD 2, KWD 3, JPY 0), from Intl. */
export function currencyDigits(currency: string): number {
  return new Intl.NumberFormat(LOCALE, { style: 'currency', currency }).resolvedOptions()
    .maximumFractionDigits as number;
}

/**
 * Integer minor units -> "$12.50" / "KWD 12.500". Nothing assumes "100 cents":
 * the number of decimals comes from the currency itself.
 */
export function formatMoney(minor: number, currency: string): string {
  if (!Number.isInteger(minor)) throw new RangeError(`Invalid amount: ${minor}`);
  const digits = currencyDigits(currency);
  return new Intl.NumberFormat(LOCALE, {
    style: 'currency',
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(minor / 10 ** digits);
}

/** Major-unit text typed by an admin ("12.5") -> minor units (1250), or null if invalid. */
export function parseMoneyToMinor(text: string, currency: string): number | null {
  const digits = currencyDigits(currency);
  const trimmed = text.trim().replace(',', '.');
  const pattern = digits === 0 ? /^\d+$/ : new RegExp(`^\\d+(\\.\\d{1,${digits}})?$`);
  if (!pattern.test(trimmed)) return null;
  const [whole, fraction = ''] = trimmed.split('.');
  return Number(whole) * 10 ** digits + Number(fraction.padEnd(digits, '0') || '0');
}

/** Minor units -> plain editable text in major units ("12.50"), for forms. */
export function minorToMajorText(minor: number, currency: string): string {
  const digits = currencyDigits(currency);
  return (minor / 10 ** digits).toFixed(digits);
}

type Instant = Date | string;

function toDate(value: Instant): Date {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new RangeError(`Invalid timestamp: "${String(value)}"`);
  return date;
}

/** "14:30" in the salon timezone (24-hour clock). */
export function formatTime(value: Instant, timeZone: string): string {
  return new Intl.DateTimeFormat(LOCALE, {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(toDate(value));
}

/** "14:30–15:30". */
export function formatTimeRange(start: Instant, end: Instant, timeZone: string): string {
  return `${formatTime(start, timeZone)}–${formatTime(end, timeZone)}`;
}

/** "Mon, Dec 21" for an instant, in the salon timezone. */
export function formatDate(value: Instant, timeZone: string): string {
  return new Intl.DateTimeFormat(LOCALE, {
    timeZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(toDate(value));
}

/** "Monday, December 21" for a salon-local calendar date "YYYY-MM-DD". */
export function formatLocalDateLong(date: string): string {
  return new Intl.DateTimeFormat(LOCALE, {
    timeZone: 'UTC',
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(dateAtUtcNoon(date));
}

/** Parts for a date strip chip: { weekday: "Mon", day: "21", month: "Dec" }. */
export function localDateParts(date: string): { weekday: string; day: string; month: string } {
  const d = dateAtUtcNoon(date);
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(LOCALE, { timeZone: 'UTC', ...options }).format(d);
  return {
    weekday: part({ weekday: 'short' }),
    day: part({ day: 'numeric' }),
    month: part({ month: 'short' }),
  };
}

/** The salon-local calendar date "YYYY-MM-DD" of an instant. */
export function localDateOf(value: Instant, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(toDate(value));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** "YYYY-MM-DD" + n days (calendar arithmetic, no timezone involved). */
export function addDays(date: string, days: number): string {
  const d = dateAtUtcNoon(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** 0 = Sunday ... 6 = Saturday for a calendar date (like Postgres extract(dow)). */
export function weekdayOf(date: string): number {
  return dateAtUtcNoon(date).getUTCDay();
}

/** A salon-local date + "HH:mm" -> the real instant (DST-safe). */
export function salonInstant(date: string, time: string, timeZone: string): Date {
  const [y, m, d] = parseDate(date);
  const match = /^(\d{2}):(\d{2})/.exec(time);
  if (!match) throw new RangeError(`Invalid time: "${time}"`);
  return new Date(
    new TZDate(y, m - 1, d, Number(match[1]), Number(match[2]), 0, timeZone).getTime(),
  );
}

function parseDate(date: string): [number, number, number] {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) throw new RangeError(`Invalid date (expected YYYY-MM-DD): "${date}"`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function dateAtUtcNoon(date: string): Date {
  const [y, m, d] = parseDate(date);
  return new Date(Date.UTC(y, m - 1, d, 12));
}
