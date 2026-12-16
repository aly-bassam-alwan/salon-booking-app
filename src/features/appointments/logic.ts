import type { BadgeTone } from '@/components/ui';

import type { Appointment } from './api';

/**
 * Upcoming = still booked and not started yet, soonest first.
 * Past = everything else (started, cancelled, completed, no-show), newest first.
 */
export function splitAppointments(
  appointments: readonly Appointment[],
  now: Date,
): { upcoming: Appointment[]; past: Appointment[] } {
  const isUpcoming = (a: Appointment) =>
    a.status === 'booked' && new Date(a.startsAt).getTime() >= now.getTime();
  const byStart = (a: Appointment, b: Appointment) =>
    new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime();
  return {
    upcoming: appointments.filter(isUpcoming).sort(byStart),
    past: appointments.filter((a) => !isUpcoming(a)).sort((a, b) => byStart(b, a)),
  };
}

/**
 * Status shown to people. A booked appointment whose time has passed is shown
 * as "Completed" (nobody marks it by hand in v1; see SPEC §11 open question 4).
 */
export function statusBadge(
  appointment: Pick<Appointment, 'status' | 'endsAt'>,
  now: Date,
): { label: string; tone: BadgeTone } {
  switch (appointment.status) {
    case 'cancelled':
      return { label: 'Cancelled', tone: 'danger' };
    case 'no_show':
      return { label: 'No-show', tone: 'danger' };
    case 'completed':
      return { label: 'Completed', tone: 'success' };
    case 'booked':
      return new Date(appointment.endsAt).getTime() <= now.getTime()
        ? { label: 'Completed', tone: 'success' }
        : { label: 'Booked', tone: 'info' };
  }
}

/**
 * Whether the customer may still cancel in the app: booked, and before
 * `cancellation_cutoff_minutes` ahead of the start (SPEC §3.6). The database
 * makes the real decision; this only decides whether to show the button.
 */
export function canCustomerCancel(
  appointment: Pick<Appointment, 'status' | 'startsAt'>,
  now: Date,
  cutoffMinutes: number,
): boolean {
  if (appointment.status !== 'booked') return false;
  const deadline = new Date(appointment.startsAt).getTime() - cutoffMinutes * 60_000;
  return now.getTime() < deadline;
}
