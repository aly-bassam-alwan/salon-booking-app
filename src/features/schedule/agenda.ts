import type { ScheduleItem } from './api';

type Appt = Extract<ScheduleItem, { kind: 'appointment' }>;
type Block = Extract<ScheduleItem, { kind: 'time_off' }>;

export type AgendaRow =
  | { kind: 'appointment'; startsAt: string; endsAt: string; item: Appt }
  | { kind: 'time_off'; startsAt: string; endsAt: string; item: Block }
  | { kind: 'free'; startsAt: string; endsAt: string };

export type BarberDay = {
  barberId: string;
  barberName: string;
  /** Working hours that day, or null = day off. */
  hours: { startsAt: string; endsAt: string } | null;
  rows: AgendaRow[];
  /** Booked (not cancelled) appointments. */
  bookedCount: number;
};

const ms = (iso: string) => new Date(iso).getTime();
const iso = (n: number) => new Date(n).toISOString();

/**
 * Turns `get_barber_schedule` rows into one agenda per barber: appointments
 * and time off in time order, plus the FREE gaps inside working hours
 * (cancelled appointments don't take time). Salon-wide closures show for
 * every barber. Barbers are ordered by name.
 */
export function buildAgenda(items: readonly ScheduleItem[], minFreeMinutes = 30): BarberDay[] {
  const salonBlocks = items.filter((i): i is Block => i.kind === 'time_off' && !i.barberId);
  const names = new Map<string, string>();
  for (const i of items) {
    if (i.kind !== 'time_off' && i.barberId) names.set(i.barberId, i.barberName);
    if (i.kind === 'time_off' && i.barberId) names.set(i.barberId, i.barberName ?? '');
  }

  const days: BarberDay[] = [];
  for (const [barberId, barberName] of names) {
    const hoursItem = items.find((i) => i.kind === 'hours' && i.barberId === barberId);
    const appts = items.filter(
      (i): i is Appt => i.kind === 'appointment' && i.barberId === barberId,
    );
    const blocks = [
      ...items.filter((i): i is Block => i.kind === 'time_off' && i.barberId === barberId),
      ...salonBlocks,
    ];

    const rows: AgendaRow[] = [
      ...appts.map((item) => ({
        kind: 'appointment' as const,
        startsAt: item.startsAt,
        endsAt: item.endsAt,
        item,
      })),
      ...blocks.map((item) => ({
        kind: 'time_off' as const,
        startsAt: item.startsAt,
        endsAt: item.endsAt,
        item,
      })),
    ];

    const hours = hoursItem ? { startsAt: hoursItem.startsAt, endsAt: hoursItem.endsAt } : null;
    if (hours) {
      const busy = [...appts.filter((a) => a.status !== 'cancelled'), ...blocks]
        .map((b) => [ms(b.startsAt), ms(b.endsAt)] as const)
        .sort((a, b) => a[0] - b[0]);
      let cursor = ms(hours.startsAt);
      const close = ms(hours.endsAt);
      for (const [start, end] of busy) {
        if (start > cursor) pushFree(rows, cursor, Math.min(start, close), minFreeMinutes);
        cursor = Math.max(cursor, end);
        if (cursor >= close) break;
      }
      if (cursor < close) pushFree(rows, cursor, close, minFreeMinutes);
    }

    rows.sort(
      (a, b) =>
        ms(a.startsAt) - ms(b.startsAt) ||
        // cancelled after active at the same time
        Number(a.kind === 'appointment' && a.item.status === 'cancelled') -
          Number(b.kind === 'appointment' && b.item.status === 'cancelled'),
    );

    days.push({
      barberId,
      barberName,
      hours,
      rows,
      bookedCount: appts.filter((a) => a.status !== 'cancelled').length,
    });
  }
  return days.sort((a, b) => a.barberName.localeCompare(b.barberName));
}

function pushFree(rows: AgendaRow[], start: number, end: number, minMinutes: number) {
  if (end - start >= minMinutes * 60_000) {
    rows.push({ kind: 'free', startsAt: iso(start), endsAt: iso(end) });
  }
}
