import { useSalonSettings } from '@/features/settings/use-salon-settings';
import { useNow } from '@/hooks/use-now';

import { selectedServices, type BarberChoice } from './draft';
import { useAvailabilityData, useBarbers, useBookingWindow, useServices } from './queries';
import { slotsByDate } from './slots';

export type SlotsByDateResult =
  | { status: 'loading' }
  | { status: 'error'; retry: () => void }
  | {
      status: 'ready';
      /** Salon-local dates of the booking window (from the server). */
      dates: readonly string[];
      byDate: Map<string, Date[]>;
      timezone: string;
      /** Today's salon-local date, from the server. */
      today: string;
      barberName: string;
      refreshing: boolean;
      refresh: () => void;
    };

/**
 * Free start times for every day of the booking window, for the chosen
 * services and barber. Shared by the Date and Time steps, so both read the
 * same cached busy times (and both refresh after "that time was just taken").
 */
export function useSlotsByDate(serviceIds: readonly string[], choice: BarberChoice | null) {
  const now = useNow();
  const settings = useSalonSettings();
  const services = useServices();
  const barbers = useBarbers();
  const bookingWindow = useBookingWindow();
  const availability = useAvailabilityData();
  const queries = [settings, services, barbers, bookingWindow, availability];

  if (!choice || queries.some((q) => q.isPending)) return { status: 'loading' } as const;
  if (
    !settings.data ||
    !services.data ||
    !barbers.data ||
    !bookingWindow.data ||
    !availability.data
  ) {
    return {
      status: 'error',
      retry: () => queries.forEach((q) => void q.refetch()),
    } as const;
  }

  const { durationMinutes } = selectedServices(services.data, serviceIds);
  const byDate = slotsByDate({
    dates: bookingWindow.data,
    choice,
    barberIds: barbers.data.map((b) => b.id),
    workingHours: availability.data.workingHours,
    busy: availability.data.busy,
    durationMinutes,
    timezone: settings.data.timezone,
    now,
    minLeadMinutes: settings.data.minLeadMinutes,
    slotIntervalMinutes: settings.data.slotIntervalMinutes,
  });
  const barberName =
    choice.kind === 'any'
      ? 'any available barber'
      : (barbers.data.find((b) => b.id === choice.id)?.displayName ?? 'this barber');

  return {
    status: 'ready',
    dates: bookingWindow.data,
    byDate,
    timezone: settings.data.timezone,
    today: settings.data.today,
    barberName,
    refreshing: availability.isRefetching,
    refresh: () => void availability.refetch(),
  } as const satisfies SlotsByDateResult;
}
