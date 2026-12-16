import {
  addDays,
  formatDate,
  formatDuration,
  formatLocalDateLong,
  formatMoney,
  formatTime,
  formatTimeRange,
  localDateOf,
  localDateParts,
  minorToMajorText,
  parseMoneyToMinor,
  salonInstant,
  weekdayOf,
} from '../format';

describe('formatDuration', () => {
  it.each([
    [0, '0 min'],
    [30, '30 min'],
    [60, '1 h'],
    [90, '1 h 30 min'],
    [120, '2 h'],
  ])('formats %i minutes as "%s"', (minutes, expected) => {
    expect(formatDuration(minutes)).toBe(expected);
  });

  it('rejects negative or fractional values', () => {
    expect(() => formatDuration(-30)).toThrow(RangeError);
    expect(() => formatDuration(12.5)).toThrow(RangeError);
  });
});

describe('formatMoney', () => {
  it.each([
    [1250, 'USD', '$12.50'],
    [0, 'USD', '$0.00'],
    [3500, 'QAR', 'QAR 35.00'],
    [12500, 'KWD', 'KWD 12.500'],
    [1500, 'JPY', '¥1,500'],
  ])('formats %i %s as "%s"', (minor, currency, expected) => {
    expect(formatMoney(minor, currency).replace(/ /g, ' ')).toBe(expected);
  });

  it('rejects fractional minor units', () => {
    expect(() => formatMoney(12.5, 'USD')).toThrow(RangeError);
  });
});

describe('parseMoneyToMinor / minorToMajorText', () => {
  it.each([
    ['12.5', 'USD', 1250],
    ['12', 'USD', 1200],
    ['12,05', 'USD', 1205],
    ['12.5', 'KWD', 12500],
    ['0.001', 'KWD', 1],
    ['1500', 'JPY', 1500],
  ])('parses "%s" %s as %i', (text, currency, expected) => {
    expect(parseMoneyToMinor(text, currency)).toBe(expected);
  });

  it.each([
    ['', 'USD'],
    ['abc', 'USD'],
    ['-1', 'USD'],
    ['1.234', 'USD'],
    ['1.5', 'JPY'],
  ])('rejects "%s" for %s', (text, currency) => {
    expect(parseMoneyToMinor(text, currency)).toBeNull();
  });

  it('round-trips', () => {
    expect(minorToMajorText(1250, 'USD')).toBe('12.50');
    expect(minorToMajorText(12500, 'KWD')).toBe('12.500');
    expect(parseMoneyToMinor(minorToMajorText(999, 'USD'), 'USD')).toBe(999);
  });
});

describe('salon-timezone formatting', () => {
  // 2026-12-21 08:30 UTC = 10:30 in Beirut (UTC+2), 11:30 in Qatar (UTC+3).
  const instant = '2026-12-21T08:30:00Z';

  it('shows the same instant in the salon timezone, not the device one', () => {
    expect(formatTime(instant, 'Asia/Beirut')).toBe('10:30');
    expect(formatTime(instant, 'Asia/Qatar')).toBe('11:30');
  });

  it('formats ranges and dates', () => {
    expect(formatTimeRange(instant, '2026-12-21T09:30:00Z', 'Asia/Beirut')).toBe('10:30–11:30');
    expect(formatDate(instant, 'Asia/Beirut')).toBe('Mon, Dec 21');
    expect(formatLocalDateLong('2026-12-21')).toBe('Monday, December 21');
    expect(localDateParts('2026-12-21')).toEqual({ weekday: 'Mon', day: '21', month: 'Dec' });
  });

  it('finds the salon-local date of an instant', () => {
    // 23:30 UTC on the 20th is already the 21st in Beirut.
    expect(localDateOf('2026-12-20T23:30:00Z', 'Asia/Beirut')).toBe('2026-12-21');
    expect(localDateOf('2026-12-20T21:30:00Z', 'Asia/Beirut')).toBe('2026-12-20');
  });

  it('does calendar arithmetic', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(weekdayOf('2026-12-20')).toBe(0);
    expect(weekdayOf('2026-12-21')).toBe(1);
  });

  it('turns salon wall-clock time into instants across DST', () => {
    // Beirut: UTC+2 in winter, UTC+3 in summer.
    expect(salonInstant('2026-12-21', '09:00', 'Asia/Beirut').toISOString()).toBe(
      '2026-12-21T07:00:00.000Z',
    );
    expect(salonInstant('2026-07-21', '09:00', 'Asia/Beirut').toISOString()).toBe(
      '2026-07-21T06:00:00.000Z',
    );
  });
});
