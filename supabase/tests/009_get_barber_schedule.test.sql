-- get_barber_schedule: a barber sees exactly their own day; admins see any
-- barber or everyone; customers see nothing.
begin;
select plan(15);

create function public.test_ts(d date, t time) returns timestamptz
language sql stable as $$
  select (d + t) at time zone (select timezone from public.salon_settings)
$$;

-- A Monday 2..8 days ahead (salon time).
create function public.test_monday() returns date
language sql stable as $$
  select d::date
  from generate_series(
    (now() at time zone (select timezone from public.salon_settings))::date + 2,
    (now() at time zone (select timezone from public.salon_settings))::date + 8,
    interval '1 day') as d
  where extract(dow from d) = 1
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('c9000000-0000-4000-8000-000000000001', 'cust@test.local', '{"full_name":"Cust One","phone":"+961 1"}'),
  ('d9000000-0000-4000-8000-000000000001', 'barber1@test.local', '{}'),
  ('d9000000-0000-4000-8000-000000000002', 'barber2@test.local', '{}'),
  ('e9000000-0000-4000-8000-000000000001', 'admin@test.local', '{}');
update public.profiles set role = 'barber'
  where id in ('d9000000-0000-4000-8000-000000000001', 'd9000000-0000-4000-8000-000000000002');
update public.profiles set role = 'admin' where id = 'e9000000-0000-4000-8000-000000000001';

insert into public.barbers (id, profile_id, display_name) values
  ('b9000000-0000-4000-8000-000000000001', 'd9000000-0000-4000-8000-000000000001', 'Barber 1'),
  ('b9000000-0000-4000-8000-000000000002', 'd9000000-0000-4000-8000-000000000002', 'Barber 2');

insert into public.working_hours (barber_id, weekday, start_time, end_time) values
  ('b9000000-0000-4000-8000-000000000001', 1, '09:00', '19:00'),
  ('b9000000-0000-4000-8000-000000000002', 1, '10:00', '18:00');

insert into public.appointments
  (id, customer_id, barber_id, starts_at, ends_at, total_duration_minutes, total_price_minor, currency, status, customer_note, cancelled_at)
values
  ('a9000000-0000-4000-8000-000000000001', 'c9000000-0000-4000-8000-000000000001', 'b9000000-0000-4000-8000-000000000001',
   public.test_ts(public.test_monday(), '10:00'), public.test_ts(public.test_monday(), '11:00'), 60, 2500, 'USD', 'booked', 'Short please', null),
  ('a9000000-0000-4000-8000-000000000002', 'c9000000-0000-4000-8000-000000000001', 'b9000000-0000-4000-8000-000000000002',
   public.test_ts(public.test_monday(), '12:00'), public.test_ts(public.test_monday(), '12:30'), 30, 1500, 'USD', 'booked', null, null),
  ('a9000000-0000-4000-8000-000000000003', 'c9000000-0000-4000-8000-000000000001', 'b9000000-0000-4000-8000-000000000001',
   public.test_ts(public.test_monday(), '15:00'), public.test_ts(public.test_monday(), '15:30'), 30, 1500, 'USD', 'cancelled', null, now()),
  -- next day: must not appear
  ('a9000000-0000-4000-8000-000000000004', 'c9000000-0000-4000-8000-000000000001', 'b9000000-0000-4000-8000-000000000001',
   public.test_ts(public.test_monday() + 1, '10:00'), public.test_ts(public.test_monday() + 1, '10:30'), 30, 1500, 'USD', 'booked', null, null);

insert into public.services (id, name, duration_minutes, price_minor) values
  ('5e900000-0000-4000-8000-000000000001', 'Haircut', 30, 1500),
  ('5e900000-0000-4000-8000-000000000002', 'Beard', 30, 1000);
insert into public.appointment_services (appointment_id, service_id, service_name, duration_minutes, price_minor, position) values
  ('a9000000-0000-4000-8000-000000000001', '5e900000-0000-4000-8000-000000000001', 'Haircut', 30, 1500, 1),
  ('a9000000-0000-4000-8000-000000000001', '5e900000-0000-4000-8000-000000000002', 'Beard', 30, 1000, 2);

insert into public.time_off (barber_id, starts_at, ends_at, reason) values
  ('b9000000-0000-4000-8000-000000000001', public.test_ts(public.test_monday(), '13:00'), public.test_ts(public.test_monday(), '13:30'), 'Lunch'),
  ('b9000000-0000-4000-8000-000000000002', public.test_ts(public.test_monday(), '13:00'), public.test_ts(public.test_monday(), '14:00'), 'Lunch'),
  (null, public.test_ts(public.test_monday(), '18:00'), public.test_ts(public.test_monday() + 1, '00:00'), 'Closing early');

-- ================================================================ barber 1
select set_config('request.jwt.claims',
  '{"sub":"d9000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;

select is(
  (select string_agg(kind || coalesce(':' || status::text, ''), ',' order by starts_at, kind)
   from public.get_barber_schedule(public.test_monday())),
  'hours,appointment:booked,time_off,appointment:cancelled,time_off',
  'barber sees own hours, own appointments (any status), own and salon-wide time off');
select is(
  (select count(*)::int from public.get_barber_schedule(public.test_monday())
   where barber_id = 'b9000000-0000-4000-8000-000000000002'),
  0, 'barber sees nothing of another barber');
select is(
  (select customer_name || ' / ' || customer_phone || ' / ' || customer_note
   from public.get_barber_schedule(public.test_monday())
   where id = 'a9000000-0000-4000-8000-000000000001'),
  'Cust One / +961 1 / Short please', 'customer name, phone and note are included');
select is(
  (select services from public.get_barber_schedule(public.test_monday())
   where id = 'a9000000-0000-4000-8000-000000000001'),
  '[{"name": "Haircut", "price_minor": 1500, "duration_minutes": 30}, {"name": "Beard", "price_minor": 1000, "duration_minutes": 30}]'::jsonb,
  'services are listed in order with snapshot values');
select is(
  (select starts_at from public.get_barber_schedule(public.test_monday()) where kind = 'hours'),
  public.test_ts(public.test_monday(), '09:00'), 'working hours are returned as real instants');
select is(
  (select reason from public.get_barber_schedule(public.test_monday()) where kind = 'time_off' and barber_id is null),
  'Closing early', 'salon-wide closure has a null barber_id and its reason');
select lives_ok(
  $$select * from public.get_barber_schedule(public.test_monday(), 'b9000000-0000-4000-8000-000000000001')$$,
  'barber may pass their own id');
select throws_ok(
  $$select * from public.get_barber_schedule(public.test_monday(), 'b9000000-0000-4000-8000-000000000002')$$,
  'P0001', 'NOT_ALLOWED', 'barber cannot read another barber''s schedule');
select is(
  (select count(*)::int from public.get_barber_schedule(public.test_monday() + 1) where kind = 'appointment'),
  1, 'another date returns that date''s appointments only');
reset role;

-- ================================================================== admin
select set_config('request.jwt.claims',
  '{"sub":"e9000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select is(
  (select count(distinct barber_id)::int from public.get_barber_schedule(public.test_monday()) where kind = 'hours'),
  (select count(distinct barber_id)::int from public.working_hours where weekday = 1),
  'admin with no barber sees every barber working that day (seed barbers included)');
select is(
  (select count(*)::int from public.get_barber_schedule(public.test_monday()) where kind = 'appointment'),
  3, 'admin sees all appointments of the day');
select is(
  (select string_agg(kind, ',' order by starts_at, kind)
   from public.get_barber_schedule(public.test_monday(), 'b9000000-0000-4000-8000-000000000002')),
  'hours,appointment,time_off,time_off', 'admin can pick one barber');
reset role;

-- =============================================================== customer
select set_config('request.jwt.claims',
  '{"sub":"c9000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  $$select * from public.get_barber_schedule(public.test_monday())$$,
  'P0001', 'NOT_ALLOWED', 'customers cannot read schedules');
reset role;

set local role anon;
select throws_ok(
  $$select * from public.get_barber_schedule(current_date)$$,
  '42501', null, 'signed-out users cannot call it');
reset role;

select is(
  (select count(*)::int from public.appointments where barber_id = 'b9000000-0000-4000-8000-000000000001'),
  3, 'nothing was changed');

select * from finish();
rollback;
