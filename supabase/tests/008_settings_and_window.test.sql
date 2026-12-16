-- get_salon_settings and get_booking_window follow the salon_settings row.
begin;
select plan(10);

insert into auth.users (id, email) values
  ('c8000000-0000-4000-8000-000000000001', 'cust@test.local');

select set_config('request.jwt.claims',
  '{"sub":"c8000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;

select is(
  (select timezone || ' ' || currency || ' ' || booking_window_days || ' ' || min_lead_minutes
          || ' ' || cancellation_cutoff_minutes || ' ' || slot_interval_minutes
   from public.get_salon_settings()),
  'Asia/Beirut USD 14 60 120 30',
  'settings come from the salon_settings row');

select is(
  (select today from public.get_salon_settings()),
  (now() at time zone 'Asia/Beirut')::date,
  'today is the salon-local date');

select is((select count(*)::int from public.get_booking_window()), 14,
  'the window has booking_window_days dates');
select is((select min(day) from public.get_booking_window()),
  (now() at time zone 'Asia/Beirut')::date, 'the window starts today (salon time)');
select is((select max(day) from public.get_booking_window()),
  (now() at time zone 'Asia/Beirut')::date + 13, 'the window ends today + 13');

reset role;
update public.salon_settings set booking_window_days = 7, timezone = 'Pacific/Kiritimati';
set local role authenticated;

select is((select count(*)::int from public.get_booking_window()), 7,
  'a shorter window in settings shortens the list');
select is((select min(day) from public.get_booking_window()),
  (now() at time zone 'Pacific/Kiritimati')::date,
  'today follows the configured timezone (UTC+14)');
select is((select timezone from public.get_salon_settings()), 'Pacific/Kiritimati',
  'a timezone change is visible immediately');

reset role;
set local role anon;
select throws_ok($$select * from public.get_salon_settings()$$, '42501', null,
  'signed-out users cannot read settings');
select throws_ok($$select * from public.get_booking_window()$$, '42501', null,
  'signed-out users cannot read the booking window');
reset role;

select * from finish();
rollback;
