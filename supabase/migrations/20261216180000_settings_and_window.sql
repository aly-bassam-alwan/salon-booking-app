-- get_salon_settings and get_booking_window (SPEC.md §3.9, §5).
--
-- The app reads every salon-specific value from the server at start-up and
-- never hard-codes it. "Today" is computed here, in the salon timezone, so
-- the app and the booking functions can't disagree about which day it is
-- (whatever the device clock or timezone says).

create function public.get_salon_settings()
returns table (
  name text,
  phone text,
  timezone text,
  currency char(3),
  slot_interval_minutes int,
  booking_window_days int,
  min_lead_minutes int,
  cancellation_cutoff_minutes int,
  today date
)
language sql
stable
security invoker
set search_path = ''
as $$
  select s.name, s.phone, s.timezone, s.currency, s.slot_interval_minutes,
         s.booking_window_days, s.min_lead_minutes, s.cancellation_cutoff_minutes,
         (now() at time zone s.timezone)::date
  from public.salon_settings s;
$$;

comment on function public.get_salon_settings() is
  'Public salon settings plus today''s salon-local date.';

-- Bookable salon-local dates: today .. today + booking_window_days - 1.
create function public.get_booking_window()
returns table (day date)
language sql
stable
security invoker
set search_path = ''
as $$
  select (today + offs)::date
  from (
    select (now() at time zone s.timezone)::date as today, s.booking_window_days
    from public.salon_settings s
  ) w
  cross join generate_series(0, w.booking_window_days - 1) as offs
  order by 1;
$$;

comment on function public.get_booking_window() is
  'Bookable salon-local dates, from salon_settings.booking_window_days.';

revoke execute on function public.get_salon_settings() from public, anon;
grant execute on function public.get_salon_settings() to authenticated;
revoke execute on function public.get_booking_window() from public, anon;
grant execute on function public.get_booking_window() to authenticated;
