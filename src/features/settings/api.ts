import { unwrap } from '@/lib/api-error';
import { supabase } from '@/lib/supabase';

/** Public salon settings from `get_salon_settings()` (SPEC.md §3.9). */
export type SalonSettings = {
  name: string;
  phone: string | null;
  timezone: string;
  currency: string;
  slotIntervalMinutes: number;
  bookingWindowDays: number;
  minLeadMinutes: number;
  cancellationCutoffMinutes: number;
  /** Salon-local "today", "YYYY-MM-DD", computed by the server. */
  today: string;
};

export async function fetchSalonSettings(): Promise<SalonSettings> {
  const row = unwrap(await supabase.rpc('get_salon_settings').single());
  return {
    name: row.name,
    phone: row.phone || null,
    timezone: row.timezone,
    currency: row.currency,
    slotIntervalMinutes: row.slot_interval_minutes,
    bookingWindowDays: row.booking_window_days,
    minLeadMinutes: row.min_lead_minutes,
    cancellationCutoffMinutes: row.cancellation_cutoff_minutes,
    today: row.today,
  };
}

/** Editable fields (admin only; RLS + column grants + DB checks enforce it). */
export type SalonSettingsUpdate = Pick<
  SalonSettings,
  | 'name'
  | 'phone'
  | 'timezone'
  | 'currency'
  | 'bookingWindowDays'
  | 'minLeadMinutes'
  | 'cancellationCutoffMinutes'
>;

export async function updateSalonSettings(values: SalonSettingsUpdate): Promise<void> {
  unwrap(
    await supabase
      .from('salon_settings')
      .update({
        name: values.name,
        phone: values.phone,
        timezone: values.timezone,
        currency: values.currency,
        booking_window_days: values.bookingWindowDays,
        min_lead_minutes: values.minLeadMinutes,
        cancellation_cutoff_minutes: values.cancellationCutoffMinutes,
      })
      .eq('id', true),
  );
}
