-- add_time_off and set_working_hours (admin only, SPEC.md §3.7).
begin;
select plan(25);

create function public.test_ts(d date, t time) returns timestamptz
language sql stable as $$
  select (d + t) at time zone (select timezone from public.salon_settings)
$$;

create function public.test_monday() returns date
language sql stable as $$
  select d::date
  from generate_series(
    (now() at time zone (select timezone from public.salon_settings))::date + 2,
    (now() at time zone (select timezone from public.salon_settings))::date + 8,
    interval '1 day') as d
  where extract(dow from d) = 1
$$;

create function public.test_period(d date, s time, e time) returns jsonb
language sql stable as $$
  select jsonb_build_object('starts_at', public.test_ts(d, s), 'ends_at', public.test_ts(d, e))
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('ca000000-0000-4000-8000-000000000001', 'cust@test.local', '{"full_name":"Cust"}'),
  ('ea000000-0000-4000-8000-000000000001', 'admin@test.local', '{}');
update public.profiles set role = 'admin' where id = 'ea000000-0000-4000-8000-000000000001';

insert into public.barbers (id, display_name) values
  ('ba000000-0000-4000-8000-000000000001', 'Barber 1'),
  ('ba000000-0000-4000-8000-000000000002', 'Barber 2');
insert into public.working_hours (barber_id, weekday, start_time, end_time)
select b, d, '09:00', '19:00'
from unnest(array['ba000000-0000-4000-8000-000000000001', 'ba000000-0000-4000-8000-000000000002']::uuid[]) b,
     generate_series(1, 6) d;
insert into public.services (id, name, duration_minutes, price_minor) values
  ('5ea00000-0000-4000-8000-000000000001', 'Haircut', 30, 1500);

insert into public.appointments
  (id, customer_id, barber_id, starts_at, ends_at, total_duration_minutes, total_price_minor, currency, status)
values
  ('aa000000-0000-4000-8000-000000000001', 'ca000000-0000-4000-8000-000000000001', 'ba000000-0000-4000-8000-000000000001',
   public.test_ts(public.test_monday(), '10:00'), public.test_ts(public.test_monday(), '10:30'), 30, 1500, 'USD', 'booked');

-- =============================================================== customer
select set_config('request.jwt.claims',
  '{"sub":"ca000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  format($$select * from public.add_time_off('ba000000-0000-4000-8000-000000000001', %L)$$,
         jsonb_build_array(public.test_period(public.test_monday(), '13:00', '14:00'))),
  'P0001', 'NOT_ALLOWED', 'customers cannot add time off');
select throws_ok(
  $$select public.set_working_hours('ba000000-0000-4000-8000-000000000001', '[]')$$,
  'P0001', 'NOT_ALLOWED', 'customers cannot change working hours');
reset role;

-- ================================================================== admin
select set_config('request.jwt.claims',
  '{"sub":"ea000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;

-- ---- add_time_off
select is(
  (select count(*)::int from public.add_time_off('ba000000-0000-4000-8000-000000000001',
     jsonb_build_array(public.test_period(public.test_monday(), '13:00', '13:30'),
                       public.test_period(public.test_monday() + 1, '13:00', '13:30')),
     ' Lunch ')),
  2, 'admin adds a batch of blocks (e.g. a repeating lunch break)');
select is(
  (select string_agg(reason || ':' || (created_by = 'ea000000-0000-4000-8000-000000000001')::text, ',')
   from public.time_off where barber_id = 'ba000000-0000-4000-8000-000000000001'),
  'Lunch:true,Lunch:true', 'reason is trimmed and created_by is the admin');

select throws_ok(
  format($$select * from public.add_time_off('ba000000-0000-4000-8000-000000000001', %L, 'Dentist')$$,
         jsonb_build_array(public.test_period(public.test_monday(), '09:30', '10:15'))),
  'P0001', 'TIME_OFF_CONFLICT', 'a block over a booked appointment is rejected');

-- The DETAIL carries the conflicting appointments.
create function pg_temp.conflict_detail(p jsonb) returns jsonb language plpgsql as $$
declare v text;
begin
  perform * from public.add_time_off('ba000000-0000-4000-8000-000000000001', p, 'x');
  return null;
exception when others then
  get stacked diagnostics v = pg_exception_detail;
  return v::jsonb;
end $$;
select is(
  (select pg_temp.conflict_detail(jsonb_build_array(public.test_period(public.test_monday(), '09:30', '10:15')))
     -> 0 ->> 'id'),
  'aa000000-0000-4000-8000-000000000001', 'the conflict detail names the appointment');
select is(
  (select pg_temp.conflict_detail(jsonb_build_array(public.test_period(public.test_monday(), '09:30', '10:15')))
     -> 0 ->> 'customer_name'),
  'Cust', 'and its customer');

select is(
  (select count(*)::int from public.time_off where reason in ('Dentist', 'x')),
  0, 'nothing from a rejected batch was added');

select lives_ok(
  format($$select * from public.add_time_off('ba000000-0000-4000-8000-000000000001', %L)$$,
         jsonb_build_array(public.test_period(public.test_monday(), '10:30', '11:00'))),
  'a block right after a booking is fine (half-open intervals)');
select throws_ok(
  format($$select * from public.add_time_off('ba000000-0000-4000-8000-000000000001', %L)$$,
         jsonb_build_array(public.test_period(public.test_monday(), '13:15', '14:00'))),
  'P0001', 'TIME_OFF_OVERLAP', 'a block over another block of the same barber is rejected');
select lives_ok(
  format($$select * from public.add_time_off('ba000000-0000-4000-8000-000000000002', %L)$$,
         jsonb_build_array(public.test_period(public.test_monday(), '10:00', '10:30'))),
  'another barber can be blocked at the same time');
select throws_ok(
  format($$select * from public.add_time_off(null, %L, 'Holiday')$$,
         jsonb_build_array(public.test_period(public.test_monday(), '00:00', '23:30'))),
  'P0001', 'TIME_OFF_CONFLICT', 'a salon-wide closure over any booking is rejected');
select lives_ok(
  format($$select * from public.add_time_off(null, %L, 'Holiday')$$,
         jsonb_build_array(public.test_period(public.test_monday() + 2, '00:00', '23:30'))),
  'a salon-wide closure on a free day is added');
select is(
  (select count(*)::int from public.time_off where barber_id is null and reason = 'Holiday'),
  1, 'it has a null barber_id');

select throws_ok(
  format($$select * from public.add_time_off('ba000000-0000-4000-8000-000000000001', %L)$$,
         jsonb_build_array(public.test_period(public.test_monday(), '15:00', '14:00'))),
  'P0001', 'INVALID_PERIOD', 'end before start is rejected');
select throws_ok(
  $$select * from public.add_time_off('ba000000-0000-4000-8000-000000000001', '[]')$$,
  'P0001', 'INVALID_PERIOD', 'an empty batch is rejected');
select throws_ok(
  $$select * from public.add_time_off('ba000000-0000-4000-8000-000000000001', '[{"starts_at":"nope","ends_at":"x"}]')$$,
  'P0001', 'INVALID_PERIOD', 'unparsable timestamps are rejected');
select throws_ok(
  format($$select * from public.add_time_off(gen_random_uuid(), %L)$$,
         jsonb_build_array(public.test_period(public.test_monday() + 3, '13:00', '14:00'))),
  'P0001', 'INVALID_BARBER', 'an unknown barber is rejected');

-- The new block is now respected by booking.
reset role;
select set_config('request.jwt.claims',
  '{"sub":"ca000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  $$select public.book_appointment('ba000000-0000-4000-8000-000000000001',
      array['5ea00000-0000-4000-8000-000000000001']::uuid[], public.test_ts(public.test_monday(), '13:00'))$$,
  'P0001', 'SLOT_UNAVAILABLE', 'booking into the new lunch break fails');
reset role;

-- ---- set_working_hours
select set_config('request.jwt.claims',
  '{"sub":"ea000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;

select is(
  public.set_working_hours('ba000000-0000-4000-8000-000000000001',
    '[{"weekday":1,"start_time":"11:00","end_time":"17:00"},{"weekday":2,"start_time":"09:00","end_time":"12:30"}]'),
  1, 'returns how many future bookings fall outside the new hours (the Monday 10:00 one)');
select is(
  (select string_agg(weekday || ' ' || start_time || '-' || end_time, ', ' order by weekday)
   from public.working_hours where barber_id = 'ba000000-0000-4000-8000-000000000001'),
  '1 11:00:00-17:00:00, 2 09:00:00-12:30:00', 'the weekly hours were replaced');
select is(
  (select status::text from public.appointments where id = 'aa000000-0000-4000-8000-000000000001'),
  'booked', 'existing appointments are not touched');
select throws_ok(
  $$select public.set_working_hours('ba000000-0000-4000-8000-000000000001',
    '[{"weekday":1,"start_time":"11:00","end_time":"10:00"}]')$$,
  'P0001', 'INVALID_HOURS', 'end before start is rejected');
select throws_ok(
  $$select public.set_working_hours('ba000000-0000-4000-8000-000000000001',
    '[{"weekday":1,"start_time":"11:00","end_time":"12:00"},{"weekday":1,"start_time":"13:00","end_time":"14:00"}]')$$,
  'P0001', 'INVALID_HOURS', 'two shifts on one weekday are rejected');
select is(
  (select count(*)::int from public.working_hours where barber_id = 'ba000000-0000-4000-8000-000000000001'),
  2, 'a failed update leaves the previous hours in place');
reset role;

select * from finish();
rollback;
