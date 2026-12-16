import { ApiError, unwrap } from '@/lib/api-error';
import { supabase } from '@/lib/supabase';

/**
 * Admin data access. Plain table writes are allowed for admins by RLS
 * (services, barbers, time_off delete, salon_settings); anything with rules
 * across tables goes through RPCs (set_working_hours, add_time_off) or the
 * admin-invite-barber Edge Function (needs the service-role key).
 */

// ---------------------------------------------------------------- services
export type AdminService = {
  id: string;
  name: string;
  description: string | null;
  durationMinutes: number;
  priceMinor: number;
  isActive: boolean;
  sortOrder: number;
};

export async function fetchAllServices(): Promise<AdminService[]> {
  const rows = unwrap(
    await supabase
      .from('services')
      .select('id, name, description, duration_minutes, price_minor, is_active, sort_order')
      .order('sort_order')
      .order('name'),
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    durationMinutes: r.duration_minutes,
    priceMinor: r.price_minor,
    isActive: r.is_active,
    sortOrder: r.sort_order,
  }));
}

export type ServiceInput = {
  name: string;
  description: string | null;
  durationMinutes: number;
  priceMinor: number;
  isActive: boolean;
};

/** Creates (id null; added at the end) or updates a service. */
export async function saveService(id: string | null, input: ServiceInput): Promise<string> {
  const values = {
    name: input.name,
    description: input.description,
    duration_minutes: input.durationMinutes,
    price_minor: input.priceMinor,
    is_active: input.isActive,
  };
  if (id) {
    unwrap(await supabase.from('services').update(values).eq('id', id));
    return id;
  }
  const last = unwrap(
    await supabase
      .from('services')
      .select('sort_order')
      .order('sort_order', { ascending: false })
      .limit(1),
  );
  const row = unwrap(
    await supabase
      .from('services')
      .insert({ ...values, sort_order: (last[0]?.sort_order ?? 0) + 1 })
      .select('id')
      .single(),
  );
  return row.id;
}

export async function setServiceActive(id: string, isActive: boolean): Promise<void> {
  unwrap(await supabase.from('services').update({ is_active: isActive }).eq('id', id));
}

/** Saves a new order: sort_order = position in `ids`. */
export async function reorder(
  table: 'services' | 'barbers',
  ids: readonly string[],
): Promise<void> {
  const results = await Promise.all(
    ids.map((id, index) =>
      supabase
        .from(table)
        .update({ sort_order: index + 1 })
        .eq('id', id),
    ),
  );
  for (const result of results) unwrap(result);
}

// ----------------------------------------------------------------- barbers
export type AdminBarber = {
  id: string;
  displayName: string;
  bio: string | null;
  isActive: boolean;
  sortOrder: number;
  /** Linked login, or null until invited. */
  profileId: string | null;
};

export async function fetchAllBarbers(): Promise<AdminBarber[]> {
  const rows = unwrap(
    await supabase
      .from('barbers')
      .select('id, display_name, bio, is_active, sort_order, profile_id')
      .order('sort_order')
      .order('display_name'),
  );
  return rows.map((r) => ({
    id: r.id,
    displayName: r.display_name,
    bio: r.bio,
    isActive: r.is_active,
    sortOrder: r.sort_order,
    profileId: r.profile_id,
  }));
}

export type BarberInput = { displayName: string; bio: string | null; isActive: boolean };

export async function saveBarber(id: string | null, input: BarberInput): Promise<string> {
  const values = { display_name: input.displayName, bio: input.bio, is_active: input.isActive };
  if (id) {
    unwrap(await supabase.from('barbers').update(values).eq('id', id));
    return id;
  }
  const last = unwrap(
    await supabase
      .from('barbers')
      .select('sort_order')
      .order('sort_order', { ascending: false })
      .limit(1),
  );
  const row = unwrap(
    await supabase
      .from('barbers')
      .insert({ ...values, sort_order: (last[0]?.sort_order ?? 0) + 1 })
      .select('id')
      .single(),
  );
  return row.id;
}

/** Invites (or links an existing account) as this barber's login. Edge Function. */
export async function inviteBarber(input: {
  barberId: string;
  email: string;
}): Promise<{ invited: boolean }> {
  const { data, error } = await supabase.functions.invoke<{ invited: boolean; error?: string }>(
    'admin-invite-barber',
    { body: input },
  );
  if (error) {
    // FunctionsHttpError carries the Response; our function answers { error: CODE }.
    let code = error.message;
    const response = (error as { context?: Response }).context;
    if (response && typeof response.json === 'function') {
      try {
        code = ((await response.json()) as { error?: string }).error ?? code;
      } catch {
        // keep the generic message
      }
    }
    throw new ApiError({ message: code });
  }
  return { invited: Boolean(data?.invited) };
}

// ----------------------------------------------------------- working hours
export type HoursRow = { weekday: number; startTime: string; endTime: string };

export async function fetchBarberHours(barberId: string): Promise<HoursRow[]> {
  const rows = unwrap(
    await supabase
      .from('working_hours')
      .select('weekday, start_time, end_time')
      .eq('barber_id', barberId)
      .order('weekday'),
  );
  return rows.map((r) => ({
    weekday: r.weekday,
    startTime: r.start_time.slice(0, 5),
    endTime: r.end_time.slice(0, 5),
  }));
}

/** Replaces the weekly hours atomically. Returns future bookings now outside them. */
export async function setWorkingHours(
  barberId: string,
  rows: readonly HoursRow[],
): Promise<number> {
  return unwrap(
    await supabase.rpc('set_working_hours', {
      p_barber_id: barberId,
      p_rows: rows.map((r) => ({
        weekday: r.weekday,
        start_time: r.startTime,
        end_time: r.endTime,
      })),
    }),
  );
}

// ---------------------------------------------------------------- time off
export type TimeOffBlock = {
  id: string;
  barberId: string | null;
  startsAt: string;
  endsAt: string;
  reason: string | null;
};

/** Blocks for a barber (or salon-wide closures with null) that end after `fromIso`. */
export async function fetchTimeOff(
  barberId: string | null,
  fromIso: string,
): Promise<TimeOffBlock[]> {
  let query = supabase
    .from('time_off')
    .select('id, barber_id, starts_at, ends_at, reason')
    .gt('ends_at', fromIso)
    .order('starts_at')
    .limit(500);
  query = barberId ? query.eq('barber_id', barberId) : query.is('barber_id', null);
  const rows = unwrap(await query);
  return rows.map((r) => ({
    id: r.id,
    barberId: r.barber_id,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    reason: r.reason,
  }));
}

export type Period = { starts_at: string; ends_at: string };

/** add_time_off RPC. On TIME_OFF_CONFLICT the ApiError's `details` lists the bookings. */
export async function addTimeOff(
  barberId: string | null,
  periods: readonly Period[],
  reason: string | null,
): Promise<void> {
  unwrap(
    await supabase.rpc('add_time_off', {
      // Generated types say string; null means the whole salon.
      p_barber_id: barberId as string,
      p_periods: periods as unknown as Period[],
      p_reason: reason ?? undefined,
    }),
  );
}

export async function deleteTimeOff(id: string): Promise<void> {
  unwrap(await supabase.from('time_off').delete().eq('id', id));
}

export type TimeOffConflict = {
  id: string;
  barberName: string;
  customerName: string;
  startsAt: string;
  endsAt: string;
};

/** The conflicting bookings in a TIME_OFF_CONFLICT error (JSON in the error detail). */
export function conflictsFromError(error: unknown): TimeOffConflict[] {
  if (!(error instanceof ApiError) || error.message !== 'TIME_OFF_CONFLICT' || !error.details) {
    return [];
  }
  try {
    const rows = JSON.parse(error.details) as {
      id: string;
      barber_name: string;
      customer_name: string;
      starts_at: string;
      ends_at: string;
    }[];
    return rows.map((r) => ({
      id: r.id,
      barberName: r.barber_name,
      customerName: r.customer_name?.trim() || 'Customer',
      startsAt: r.starts_at,
      endsAt: r.ends_at,
    }));
  } catch {
    return [];
  }
}
