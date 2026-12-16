/**
 * @jest-environment ./jest/integration-environment.js
 */
/* eslint-disable import/first */
// Integration test: the app's REAL data-access modules against a running
// local Supabase stack (auth + PostgREST + Edge Functions + seed data).
// It proves the queries the screens rely on (embeds, RPC arguments, error
// codes and details) work for real users under RLS.
//
//   npx supabase start            # full stack, not just `db start`
//   npm run test:integration
//
// Skipped unless SUPABASE_INTEGRATION=1. Creates its own users (unique
// emails) and removes them and their data afterwards.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const RUN = process.env.SUPABASE_INTEGRATION === '1';
const API_URL = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321';
// Default key of every local Supabase stack (public, local only).
const SERVICE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ??
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

// The app's supabase client, swapped for one pointed at the local stack.
jest.mock('@/lib/supabase', () => {
  const { createClient: create } = jest.requireActual('@supabase/supabase-js');
  return {
    supabase: create(
      process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321',
      process.env.SUPABASE_ANON_KEY ??
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0',
      {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { fetch: (globalThis as { __nodeFetch?: typeof fetch }).__nodeFetch },
      },
    ),
  };
});

import {
  addTimeOff,
  conflictsFromError,
  deleteTimeOff,
  fetchAllBarbers,
  fetchTimeOff,
  inviteBarber,
  saveBarber,
  setWorkingHours,
} from '@/features/admin/api';
import { expandTimeOff } from '@/features/admin/logic';
import { fetchProfile, updateProfile } from '@/features/auth/profile';
import {
  cancelAppointment,
  fetchAppointment,
  fetchMyAppointments,
} from '@/features/appointments/api';
import {
  bookAppointment,
  fetchAvailabilityData,
  fetchBarbers,
  fetchBookingWindow,
  fetchServices,
} from '@/features/booking/api';
import { bookingErrorCode } from '@/features/booking/errors';
import { slotsByDate } from '@/features/booking/slots';
import { fetchSchedule, fetchStaffAppointment } from '@/features/schedule/api';
import { fetchSalonSettings } from '@/features/settings/api';
import { addDays, weekdayOf } from '@/lib/format';
import { supabase } from '@/lib/supabase';

const describeIf = RUN ? describe : describe.skip;
const stamp = Date.now();
const PASSWORD = `pw-${stamp}-integration`;
const email = (who: string) => `${who}.${stamp}@integration.test`;

const nodeFetch = (globalThis as { __nodeFetch?: typeof fetch }).__nodeFetch;
let service: SupabaseClient;
const created = { users: [] as string[], barbers: [] as string[] };

async function createUser(who: string, role?: 'admin' | 'barber'): Promise<string> {
  const { data, error } = await service.auth.admin.createUser({
    email: email(who),
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: `${who} Test`, phone: '+961 70 123 456' },
  });
  if (error) throw error;
  created.users.push(data.user.id);
  if (role) {
    const { error: roleError } = await service
      .from('profiles')
      .update({ role })
      .eq('id', data.user.id);
    if (roleError) throw roleError;
  }
  return data.user.id;
}

async function signInAs(who: string) {
  await supabase.auth.signOut({ scope: 'local' });
  const { error } = await supabase.auth.signInWithPassword({
    email: email(who),
    password: PASSWORD,
  });
  if (error) throw error;
}

describeIf('app API against a local Supabase stack', () => {
  let customerId: string;
  let bookingId: string;
  let barberId: string;
  let slotIso: string;

  beforeAll(async () => {
    service = createClient(API_URL, SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: nodeFetch },
    });
    customerId = await createUser('customer');
    await createUser('admin', 'admin');
    await createUser('existing');
  });

  afterAll(async () => {
    if (!service) return;
    await service.from('appointments').delete().in('customer_id', created.users);
    if (created.barbers.length) {
      await service.from('time_off').delete().in('barber_id', created.barbers);
      await service.from('barbers').delete().in('id', created.barbers);
    }
    for (const id of created.users) await service.auth.admin.deleteUser(id);
    await supabase.auth.signOut({ scope: 'local' });
  });

  it('customer: settings, services, barbers and the booking window come from the server', async () => {
    await signInAs('customer');
    const settings = await fetchSalonSettings();
    expect(settings).toMatchObject({
      timezone: 'Asia/Beirut',
      currency: 'USD',
      slotIntervalMinutes: 30,
    });
    const window = await fetchBookingWindow();
    expect(window).toHaveLength(settings.bookingWindowDays);
    expect(window[0]).toBe(settings.today);
    expect((await fetchServices()).map((s) => s.name)).toEqual(
      expect.arrayContaining(['Haircut', 'Beard']),
    );
    expect((await fetchBarbers()).length).toBeGreaterThan(0);
  });

  it('customer: books "any barber" at a slot the app computed, and sees it in My appointments', async () => {
    const settings = await fetchSalonSettings();
    const [window, barbers, availability, services] = await Promise.all([
      fetchBookingWindow(),
      fetchBarbers(),
      fetchAvailabilityData(),
      fetchServices(),
    ]);
    const haircut = services.find((s) => s.name === 'Haircut')!;
    const beard = services.find((s) => s.name === 'Beard')!;
    // A Monday at least 2 days ahead (seed barbers work Mon–Sat).
    const monday = window.find((d) => d >= addDays(settings.today, 2) && weekdayOf(d) === 1)!;
    const slots = slotsByDate({
      dates: [monday],
      choice: { kind: 'any' },
      barberIds: barbers.map((b) => b.id),
      workingHours: availability.workingHours,
      busy: availability.busy,
      durationMinutes: 60,
      timezone: settings.timezone,
      now: new Date(),
      minLeadMinutes: settings.minLeadMinutes,
      slotIntervalMinutes: 30,
    }).get(monday)!;
    expect(slots.length).toBeGreaterThan(0);
    slotIso = slots[0].toISOString();

    const result = await bookAppointment({
      barberId: null,
      serviceIds: [haircut.id, beard.id],
      startsAt: slotIso,
      note: '  integration test  ',
    });
    bookingId = result.id;
    barberId = result.barberId;
    expect(new Date(result.startsAt).toISOString()).toBe(slotIso);

    const mine = await fetchMyAppointments(customerId);
    const booked = mine.find((a) => a.id === bookingId)!;
    expect(booked).toMatchObject({
      status: 'booked',
      totalDurationMinutes: 60,
      totalPriceMinor: haircut.priceMinor + beard.priceMinor,
      currency: 'USD',
      note: 'integration test',
      barberName: barbers.find((b) => b.id === barberId)!.displayName,
    });
    expect(booked.services.map((s) => s.name)).toEqual(['Haircut', 'Beard']);
    expect((await fetchAppointment(bookingId))?.id).toBe(bookingId);
  });

  it('customer: the same slot again is refused with a stable code', async () => {
    const services = await fetchServices();
    try {
      await bookAppointment({
        barberId,
        serviceIds: [services.find((s) => s.name === 'Haircut')!.id],
        startsAt: slotIso,
      });
      throw new Error('expected an error');
    } catch (e) {
      // That barber is now taken at that time.
      expect(bookingErrorCode(e)).toBe('SLOT_UNAVAILABLE');
    }
  });

  it('admin: sees the booking in the day schedule, and time off over it is refused with details', async () => {
    await signInAs('admin');
    const settings = await fetchSalonSettings();
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: settings.timezone }).format(
      new Date(slotIso),
    );
    const schedule = await fetchSchedule(day, null);
    const item = schedule.find((i) => i.kind === 'appointment' && i.id === bookingId);
    expect(item).toMatchObject({ customerName: 'customer Test', customerPhone: '+961 70 123 456' });

    const staff = await fetchStaffAppointment(bookingId);
    expect(staff).toMatchObject({ customerName: 'customer Test', status: 'booked' });

    const periods = expandTimeOff(
      {
        fromDate: day,
        toDate: day,
        allDay: true,
        startTime: '00:00',
        endTime: '00:00',
        repeat: null,
      },
      settings.timezone,
    );
    if (!periods.ok) throw new Error(periods.error);
    try {
      await addTimeOff(barberId, periods.periods, 'Integration');
      throw new Error('expected a conflict');
    } catch (e) {
      expect(bookingErrorCode(e)).toBe('TIME_OFF_CONFLICT');
      expect(conflictsFromError(e).map((c) => c.id)).toContain(bookingId);
    }
  });

  it('customer: cancels; the slot is free again', async () => {
    await signInAs('customer');
    await cancelAppointment(bookingId);
    expect((await fetchAppointment(bookingId))?.status).toBe('cancelled');
    const busy = (await fetchAvailabilityData()).busy;
    expect(
      busy.some((b) => b.barberId === barberId && new Date(b.startsAt).toISOString() === slotIso),
    ).toBe(false);
  });

  it('admin: sets up a new barber from scratch and they become bookable', async () => {
    await signInAs('admin');
    const id = await saveBarber(null, { displayName: `New ${stamp}`, bio: null, isActive: true });
    created.barbers.push(id);
    expect((await fetchAllBarbers()).some((b) => b.id === id)).toBe(true);

    const outside = await setWorkingHours(id, [
      { weekday: 1, startTime: '10:00', endTime: '12:00' },
      { weekday: 2, startTime: '10:00', endTime: '12:00' },
    ]);
    expect(outside).toBe(0);

    const settings = await fetchSalonSettings();
    const monday = (await fetchBookingWindow()).find(
      (d) => d >= addDays(settings.today, 2) && weekdayOf(d) === 1,
    )!;
    const lunch = expandTimeOff(
      {
        fromDate: monday,
        toDate: monday,
        allDay: false,
        startTime: '11:00',
        endTime: '11:30',
        repeat: null,
      },
      settings.timezone,
    );
    if (!lunch.ok) throw new Error(lunch.error);
    await addTimeOff(id, lunch.periods, 'Lunch');
    const blocks = await fetchTimeOff(id, new Date().toISOString());
    expect(blocks).toHaveLength(1);

    // Customers now see the new barber and their free slots (lunch excluded).
    await signInAs('customer');
    expect((await fetchBarbers()).some((b) => b.id === id)).toBe(true);
    const availability = await fetchAvailabilityData();
    const slots = slotsByDate({
      dates: [monday],
      choice: { kind: 'barber', id },
      barberIds: [id],
      workingHours: availability.workingHours,
      busy: availability.busy,
      durationMinutes: 30,
      timezone: settings.timezone,
      now: new Date(),
      minLeadMinutes: settings.minLeadMinutes,
      slotIntervalMinutes: 30,
    }).get(monday)!;
    const local = slots.map((s) =>
      new Intl.DateTimeFormat('en-GB', {
        timeZone: settings.timezone,
        hour: '2-digit',
        minute: '2-digit',
      }).format(s),
    );
    expect(local).toEqual(['10:00', '10:30', '11:30']);

    await signInAs('admin');
    await deleteTimeOff(blocks[0].id);
    expect(await fetchTimeOff(id, new Date().toISOString())).toHaveLength(0);
  });

  it('admin: links an existing account as the barber login (Edge Function), and the barber sees their own schedule', async () => {
    const id = created.barbers[0];
    const result = await inviteBarber({ barberId: id, email: email('existing') });
    expect(result).toEqual({ invited: false });
    expect((await fetchAllBarbers()).find((b) => b.id === id)?.profileId).toBeTruthy();

    // A second invite for the same barber is refused with a code.
    await expect(inviteBarber({ barberId: id, email: email('customer') })).rejects.toMatchObject({
      message: 'ALREADY_LINKED',
    });

    // The new barber logs in: role is barber, schedule is their own.
    await signInAs('existing');
    const { data: profile } = await supabase.from('profiles').select('role').single();
    expect(profile?.role).toBe('barber');
    const settings = await fetchSalonSettings();
    const items = await fetchSchedule(settings.today, null);
    expect(items.every((i) => i.barberId === id || i.barberId === null)).toBe(true);
  });

  it('admin: invites a brand-new email; the account is created as a barber', async () => {
    await signInAs('admin');
    const id = await saveBarber(null, {
      displayName: `Invited ${stamp}`,
      bio: null,
      isActive: true,
    });
    created.barbers.push(id);
    expect(await inviteBarber({ barberId: id, email: email('invited') })).toEqual({
      invited: true,
    });

    const { data } = await service.auth.admin.listUsers({ perPage: 1000 });
    const user = data.users.find((u) => u.email === email('invited'))!;
    created.users.push(user.id);
    const { data: profile } = await service
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();
    expect(profile?.role).toBe('barber');
    expect((await fetchAllBarbers()).find((b) => b.id === id)?.profileId).toBe(user.id);
  });

  it('customer: edits their own name and phone, but not their role', async () => {
    await signInAs('customer');
    await updateProfile(customerId, { fullName: 'Sam Renamed', phone: '+961 3 000 000' });
    expect(await fetchProfile(customerId)).toEqual({
      fullName: 'Sam Renamed',
      phone: '+961 3 000 000',
    });
    const { error } = await supabase
      .from('profiles')
      .update({ role: 'admin' })
      .eq('id', customerId);
    expect(error?.code).toBe('42501');
  });

  it('non-admins cannot invite', async () => {
    await signInAs('customer');
    await expect(
      inviteBarber({ barberId: created.barbers[0], email: 'x@integration.test' }),
    ).rejects.toMatchObject({ message: 'NOT_ALLOWED' });
  });
});
