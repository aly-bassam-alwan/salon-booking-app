import type { BusyInterval, WorkingHours } from './availability';
import { getSlotsFromBusyTimes } from './busy-times';
import type { BarberChoice } from './draft';

/**
 * Free start times for every date of the booking window, for one barber or
 * "any available barber" (the union over active barbers). Used to fill the
 * time grid and to grey out dates with nothing left.
 */
export function slotsByDate(params: {
  dates: readonly string[];
  choice: BarberChoice;
  /** Active barber ids. */
  barberIds: readonly string[];
  workingHours: readonly WorkingHours[];
  busy: readonly BusyInterval[];
  durationMinutes: number;
  timezone: string;
  now: Date;
  minLeadMinutes: number;
  slotIntervalMinutes: number;
}): Map<string, Date[]> {
  const barber =
    params.choice.kind === 'any'
      ? params.barberIds.map((id) => ({ id }))
      : { id: params.choice.id, isActive: params.barberIds.includes(params.choice.id) };

  const result = new Map<string, Date[]>();
  for (const date of params.dates) {
    result.set(
      date,
      getSlotsFromBusyTimes({
        date,
        barber,
        workingHours: params.workingHours,
        busy: params.busy,
        totalDurationMinutes: params.durationMinutes,
        salonTimezone: params.timezone,
        options: {
          now: params.now,
          minLeadMinutes: params.minLeadMinutes,
          slotIntervalMinutes: params.slotIntervalMinutes,
        },
      }),
    );
  }
  return result;
}
