import { unwrap } from '@/lib/api-error';
import { supabase } from '@/lib/supabase';

import type { BusyInterval, WorkingHours } from './availability';
import { fetchBusyTimes, fetchWorkingHours } from './busy-times';

/**
 * Data access for the customer booking flow. Screens use these through the
 * hooks in `./queries`; tests replace this module with jest.mock.
 */

export type Service = {
  id: string;
  name: string;
  description: string | null;
  durationMinutes: number;
  priceMinor: number;
};

export type BarberSummary = {
  id: string;
  displayName: string;
  bio: string | null;
  photoUrl: string | null;
};

/** Active services, in the salon's order. */
export async function fetchServices(): Promise<Service[]> {
  const rows = unwrap(
    await supabase
      .from('services')
      .select('id, name, description, duration_minutes, price_minor')
      .eq('is_active', true)
      .order('sort_order')
      .order('name'),
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    durationMinutes: r.duration_minutes,
    priceMinor: r.price_minor,
  }));
}

/** Active (bookable) barbers, in the salon's order. */
export async function fetchBarbers(): Promise<BarberSummary[]> {
  const rows = unwrap(
    await supabase
      .from('barbers')
      .select('id, display_name, bio, photo_url')
      .eq('is_active', true)
      .order('sort_order')
      .order('display_name'),
  );
  return rows.map((r) => ({
    id: r.id,
    displayName: r.display_name,
    bio: r.bio,
    photoUrl: r.photo_url,
  }));
}

/** Bookable salon-local dates ("YYYY-MM-DD"), from the server. */
export async function fetchBookingWindow(): Promise<string[]> {
  const rows = unwrap(await supabase.rpc('get_booking_window'));
  return rows.map((r) => r.day);
}

export type AvailabilityData = { busy: BusyInterval[]; workingHours: WorkingHours[] };

/** Everything needed to compute free slots for the whole booking window. */
export async function fetchAvailabilityData(): Promise<AvailabilityData> {
  const [busy, workingHours] = await Promise.all([
    fetchBusyTimes(supabase),
    fetchWorkingHours(supabase),
  ]);
  return { busy, workingHours };
}

export type BookingRequest = {
  /** null = any available barber (the server picks, SPEC §3.5). */
  barberId: string | null;
  serviceIds: string[];
  /** ISO instant of the chosen slot. */
  startsAt: string;
  note?: string;
};

export type BookingResult = { id: string; barberId: string; startsAt: string; endsAt: string };

/** `book_appointment` RPC: the only way to create a booking. Throws ApiError with a code. */
export async function bookAppointment(request: BookingRequest): Promise<BookingResult> {
  const row = unwrap(
    await supabase.rpc('book_appointment', {
      // Generated types say string; the function takes null for "any barber".
      p_barber_id: request.barberId as string,
      p_service_ids: request.serviceIds,
      p_start_time: request.startsAt,
      p_note: request.note?.trim() || undefined,
    }),
  );
  return { id: row.id, barberId: row.barber_id, startsAt: row.starts_at, endsAt: row.ends_at };
}
