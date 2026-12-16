import { unwrap } from '@/lib/api-error';
import { supabase } from '@/lib/supabase';

/**
 * The signed-in customer's appointments. RLS returns only their own rows;
 * cancelling goes only through the `cancel_appointment` RPC.
 */

export type AppointmentStatus = 'booked' | 'cancelled' | 'completed' | 'no_show';

export type AppointmentService = { name: string; durationMinutes: number; priceMinor: number };

export type Appointment = {
  id: string;
  barberId: string;
  /** null if the barber is no longer visible to customers (deactivated). */
  barberName: string | null;
  startsAt: string;
  endsAt: string;
  status: AppointmentStatus;
  totalDurationMinutes: number;
  totalPriceMinor: number;
  /** Snapshot of the salon currency at booking time (SPEC §3.9). */
  currency: string;
  note: string | null;
  services: AppointmentService[];
};

const SELECT = `
  id, barber_id, starts_at, ends_at, status, total_duration_minutes,
  total_price_minor, currency, customer_note,
  barber:barbers ( display_name ),
  appointment_services ( service_name, duration_minutes, price_minor, position )
`;

type Row = {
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
  appointment_services: {
    service_name: string;
    duration_minutes: number;
    price_minor: number;
    position: number;
  }[];
};

export function toAppointment(row: Row): Appointment {
  return {
    id: row.id,
    barberId: row.barber_id,
    barberName: row.barber?.display_name ?? null,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    status: row.status,
    totalDurationMinutes: row.total_duration_minutes,
    totalPriceMinor: row.total_price_minor,
    currency: row.currency,
    note: row.customer_note,
    services: [...row.appointment_services]
      .sort((a, b) => a.position - b.position)
      .map((s) => ({
        name: s.service_name,
        durationMinutes: s.duration_minutes,
        priceMinor: s.price_minor,
      })),
  };
}

export async function fetchMyAppointments(userId: string): Promise<Appointment[]> {
  const rows = unwrap(
    await supabase
      .from('appointments')
      .select(SELECT)
      .eq('customer_id', userId)
      .order('starts_at', { ascending: false })
      .limit(200),
  );
  return (rows as unknown as Row[]).map(toAppointment);
}

export async function fetchAppointment(id: string): Promise<Appointment | null> {
  const row = unwrap(await supabase.from('appointments').select(SELECT).eq('id', id).maybeSingle());
  return row ? toAppointment(row as unknown as Row) : null;
}

/** `cancel_appointment` RPC. Throws ApiError (PAST_CUTOFF, NOT_FOUND, NOT_CANCELLABLE...). */
export async function cancelAppointment(id: string): Promise<void> {
  unwrap(await supabase.rpc('cancel_appointment', { p_appointment_id: id }));
}
