import { unwrap } from '@/lib/api-error';
import { supabase } from '@/lib/supabase';

import type { AppointmentService, AppointmentStatus } from '../appointments/api';

/** One row of `get_barber_schedule` (SPEC §5), typed by kind. */
export type ScheduleItem =
  | {
      kind: 'hours';
      id: string;
      barberId: string;
      barberName: string;
      startsAt: string;
      endsAt: string;
    }
  | {
      kind: 'appointment';
      id: string;
      barberId: string;
      barberName: string;
      startsAt: string;
      endsAt: string;
      status: AppointmentStatus;
      customerName: string;
      customerPhone: string | null;
      services: AppointmentService[];
      note: string | null;
      totalDurationMinutes: number;
      totalPriceMinor: number;
      currency: string;
    }
  | {
      kind: 'time_off';
      id: string;
      /** null = salon-wide closure. */
      barberId: string | null;
      barberName: string | null;
      startsAt: string;
      endsAt: string;
      reason: string | null;
    };

type ScheduleRow = {
  kind: string;
  id: string;
  barber_id: string | null;
  barber_name: string | null;
  starts_at: string;
  ends_at: string;
  status: AppointmentStatus | null;
  customer_name: string | null;
  customer_phone: string | null;
  services: unknown;
  customer_note: string | null;
  total_duration_minutes: number | null;
  total_price_minor: number | null;
  currency: string | null;
  reason: string | null;
};

export function toScheduleItem(row: ScheduleRow): ScheduleItem {
  const base = { id: row.id, startsAt: row.starts_at, endsAt: row.ends_at };
  if (row.kind === 'hours') {
    return {
      ...base,
      kind: 'hours',
      barberId: row.barber_id ?? '',
      barberName: row.barber_name ?? '',
    };
  }
  if (row.kind === 'time_off') {
    return {
      ...base,
      kind: 'time_off',
      barberId: row.barber_id,
      barberName: row.barber_name,
      reason: row.reason,
    };
  }
  const services = Array.isArray(row.services)
    ? (row.services as { name: string; duration_minutes: number; price_minor: number }[]).map(
        (s) => ({ name: s.name, durationMinutes: s.duration_minutes, priceMinor: s.price_minor }),
      )
    : [];
  return {
    ...base,
    kind: 'appointment',
    barberId: row.barber_id ?? '',
    barberName: row.barber_name ?? '',
    status: row.status ?? 'booked',
    customerName: row.customer_name?.trim() || 'Customer',
    customerPhone: row.customer_phone || null,
    services,
    note: row.customer_note,
    totalDurationMinutes: row.total_duration_minutes ?? 0,
    totalPriceMinor: row.total_price_minor ?? 0,
    currency: row.currency ?? '',
  };
}

/**
 * A salon-local day. Barbers get their own schedule (barberId ignored/checked
 * by the server); admins get one barber, or everyone with barberId = null.
 */
export async function fetchSchedule(
  date: string,
  barberId: string | null,
): Promise<ScheduleItem[]> {
  const args: { p_date: string; p_barber_id?: string } = { p_date: date };
  if (barberId) args.p_barber_id = barberId;
  const rows = unwrap(await supabase.rpc('get_barber_schedule', args));
  return (rows as unknown as ScheduleRow[]).map(toScheduleItem);
}

/** Appointment detail for staff: RLS lets a barber read their own appointments and those customers. */
export type StaffAppointment = Extract<ScheduleItem, { kind: 'appointment' }>;

export async function fetchStaffAppointment(id: string): Promise<StaffAppointment | null> {
  const row = unwrap(
    await supabase
      .from('appointments')
      .select(
        `id, barber_id, starts_at, ends_at, status, total_duration_minutes, total_price_minor,
         currency, customer_note,
         barber:barbers ( display_name ),
         customer:profiles!appointments_customer_id_fkey ( full_name, phone ),
         appointment_services ( service_name, duration_minutes, price_minor, position )`,
      )
      .eq('id', id)
      .maybeSingle(),
  );
  if (!row) return null;
  const r = row as unknown as {
    id: string;
    barber_id: string;
    starts_at: string;
    ends_at: string;
    status: AppointmentStatus;
    total_duration_minutes: number;
    total_price_minor: number;
    currency: string;
    customer_note: string | null;
    barber: { display_name: string } | null;
    customer: { full_name: string; phone: string | null } | null;
    appointment_services: {
      service_name: string;
      duration_minutes: number;
      price_minor: number;
      position: number;
    }[];
  };
  return {
    kind: 'appointment',
    id: r.id,
    barberId: r.barber_id,
    barberName: r.barber?.display_name ?? '',
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    status: r.status,
    customerName: r.customer?.full_name?.trim() || 'Customer',
    customerPhone: r.customer?.phone || null,
    services: [...r.appointment_services]
      .sort((a, b) => a.position - b.position)
      .map((s) => ({
        name: s.service_name,
        durationMinutes: s.duration_minutes,
        priceMinor: s.price_minor,
      })),
    note: r.customer_note,
    totalDurationMinutes: r.total_duration_minutes,
    totalPriceMinor: r.total_price_minor,
    currency: r.currency,
  };
}
