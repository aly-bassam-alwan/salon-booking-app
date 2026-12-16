import { ApiError } from '@/lib/api-error';

import { conflictsFromError } from '../api';
import {
  expandTimeOff,
  formToHours,
  fromMinutes,
  hoursToForm,
  isValidCurrency,
  isValidTimeZone,
  stepTime,
  toMinutes,
  type TimeOffForm,
} from '../logic';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

describe('time helpers', () => {
  it('converts and steps in 30-minute increments, clamped', () => {
    expect(toMinutes('09:30')).toBe(570);
    expect(fromMinutes(570)).toBe('09:30');
    expect(stepTime('09:30', 1)).toBe('10:00');
    expect(stepTime('09:30', -2)).toBe('08:30');
    expect(stepTime('00:00', -1)).toBe('00:00');
    expect(stepTime('23:30', 1)).toBe('23:30');
  });
});

describe('weekly hours form', () => {
  it('shows all 7 days Monday first; missing days are off', () => {
    const form = hoursToForm([{ weekday: 1, startTime: '10:00', endTime: '18:00' }]);
    expect(form.map((d) => d.weekday)).toEqual([1, 2, 3, 4, 5, 6, 0]);
    expect(form[0]).toEqual({ weekday: 1, enabled: true, startTime: '10:00', endTime: '18:00' });
    expect(form[1].enabled).toBe(false);
  });

  it('turns the enabled days back into rows', () => {
    const form = hoursToForm([{ weekday: 2, startTime: '09:00', endTime: '17:30' }]);
    expect(formToHours(form)).toEqual({
      ok: true,
      rows: [{ weekday: 2, startTime: '09:00', endTime: '17:30' }],
    });
  });

  it('rejects an end before the start, naming the day', () => {
    const form = hoursToForm([{ weekday: 3, startTime: '12:00', endTime: '11:00' }]);
    expect(formToHours(form)).toEqual({ ok: false, weekday: 3 });
  });
});

describe('expandTimeOff (salon timezone, DST-safe)', () => {
  const TZ = 'Asia/Beirut'; // UTC+2 in winter, UTC+3 in summer (DST from 2030-03-31)
  const base: TimeOffForm = {
    fromDate: '2030-01-07',
    toDate: '2030-01-07',
    allDay: false,
    startTime: '13:00',
    endTime: '14:00',
    repeat: null,
  };

  it('a single block on one day', () => {
    expect(expandTimeOff(base, TZ)).toEqual({
      ok: true,
      periods: [{ starts_at: '2030-01-07T11:00:00.000Z', ends_at: '2030-01-07T12:00:00.000Z' }],
    });
  });

  it('all day, over several days, is one block from midnight to midnight', () => {
    expect(expandTimeOff({ ...base, allDay: true, toDate: '2030-01-09' }, TZ)).toEqual({
      ok: true,
      periods: [{ starts_at: '2030-01-06T22:00:00.000Z', ends_at: '2030-01-09T22:00:00.000Z' }],
    });
  });

  it('a weekly lunch break stays at 13:00 local across the DST change', () => {
    const result = expandTimeOff(
      {
        ...base,
        startTime: '13:00',
        endTime: '13:30',
        fromDate: '2030-03-25',
        repeat: { weekdays: [1], until: '2030-04-01' },
      },
      TZ,
    );
    expect(result).toEqual({
      ok: true,
      periods: [
        { starts_at: '2030-03-25T11:00:00.000Z', ends_at: '2030-03-25T11:30:00.000Z' }, // UTC+2
        { starts_at: '2030-04-01T10:00:00.000Z', ends_at: '2030-04-01T10:30:00.000Z' }, // UTC+3
      ],
    });
  });

  it('repeats only on the chosen weekdays, up to and including the end date', () => {
    const result = expandTimeOff(
      { ...base, repeat: { weekdays: [1, 3], until: '2030-01-14' } },
      TZ,
    );
    expect(result.ok && result.periods.map((p) => p.starts_at.slice(0, 10))).toEqual([
      '2030-01-07',
      '2030-01-09',
      '2030-01-14',
    ]);
  });

  it.each([
    [{ endTime: '13:00' }, 'The end time must be after the start time.'],
    [{ repeat: { weekdays: [], until: '2030-02-01' } }, 'Pick at least one weekday to repeat on.'],
    [
      { repeat: { weekdays: [1], until: '2030-01-01' } },
      'The repeat end date must be on or after the start date.',
    ],
    [
      { repeat: { weekdays: [0], until: '2030-01-08' } },
      'None of the chosen weekdays fall in that date range.',
    ],
  ] as [Partial<TimeOffForm>, string][])('rejects %j', (change, error) => {
    expect(expandTimeOff({ ...base, ...change }, TZ)).toEqual({ ok: false, error });
  });

  it('caps very long repeats', () => {
    const result = expandTimeOff(
      { ...base, repeat: { weekdays: [0, 1, 2, 3, 4, 5, 6], until: '2032-01-01' } },
      TZ,
    );
    expect(result.ok).toBe(false);
  });
});

describe('settings validation helpers', () => {
  it.each(['Asia/Beirut', 'Asia/Qatar', 'America/New_York', 'UTC'])('accepts %s', (tz) => {
    expect(isValidTimeZone(tz)).toBe(true);
  });
  it.each(['', 'Beirut', 'Mars/Olympus', 'asia beirut'])('rejects timezone %j', (tz) => {
    expect(isValidTimeZone(tz)).toBe(false);
  });
  it.each(['USD', 'QAR', 'KWD', 'EUR'])('accepts currency %s', (code) => {
    expect(isValidCurrency(code)).toBe(true);
  });
  it.each(['usd', 'US', 'DOLLAR', ''])('rejects currency %j', (code) => {
    expect(isValidCurrency(code)).toBe(false);
  });
});

describe('conflictsFromError', () => {
  it('reads the bookings listed in a TIME_OFF_CONFLICT error', () => {
    const error = new ApiError({
      message: 'TIME_OFF_CONFLICT',
      details: JSON.stringify([
        {
          id: 'a1',
          barber_id: 'b1',
          barber_name: 'Karim',
          customer_name: 'Ali',
          starts_at: '2030-01-07T08:00:00+00:00',
          ends_at: '2030-01-07T08:30:00+00:00',
        },
      ]),
    });
    expect(conflictsFromError(error)).toEqual([
      {
        id: 'a1',
        barberName: 'Karim',
        customerName: 'Ali',
        startsAt: '2030-01-07T08:00:00+00:00',
        endsAt: '2030-01-07T08:30:00+00:00',
      },
    ]);
  });

  it('returns nothing for other errors or bad details', () => {
    expect(conflictsFromError(new ApiError({ message: 'NOT_ALLOWED' }))).toEqual([]);
    expect(
      conflictsFromError(new ApiError({ message: 'TIME_OFF_CONFLICT', details: 'nope' })),
    ).toEqual([]);
    expect(conflictsFromError(new Error('TIME_OFF_CONFLICT'))).toEqual([]);
  });
});
