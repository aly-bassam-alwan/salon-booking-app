-- Admin schedule management (SPEC.md §3.7, §5).
--
-- add_time_off(p_barber_id, p_periods, p_reason)
--   Adds one or more blocks for a barber (p_barber_id null = the whole salon
--   is closed). p_periods is a JSON array of {"starts_at", "ends_at"}; the app
--   expands "repeat weekly" into individual periods (SPEC §4 time_off), and
--   they are all added or none.
--   It locks the barber row(s) first, exactly like book_appointment, so a
--   booking and a new block for the same barber can't slip past each other.
--   If any period overlaps a BOOKED appointment, nothing is added and it
--   raises TIME_OFF_CONFLICT with the conflicting appointments as JSON in the
--   error DETAIL, so the admin can cancel them first.
--   Errors: NOT_ALLOWED, INVALID_BARBER, INVALID_PERIOD, TIME_OFF_CONFLICT,
--   TIME_OFF_OVERLAP (overlaps another block of the same barber).
--
-- set_working_hours(p_barber_id, p_rows)
--   Replaces the barber's weekly hours in one transaction. p_rows is a JSON
--   array of {"weekday": 0-6, "start_time": "09:00", "end_time": "19:00"};
--   a weekday with no row is a day off. Existing appointments are never
--   touched; the function returns how many FUTURE booked appointments now
--   fall outside the new hours, so the admin screen can warn.
--   Errors: NOT_ALLOWED, INVALID_BARBER, INVALID_HOURS.

create function public.add_time_off(
  p_barber_id uuid,
  p_periods jsonb,
  p_reason text default null
)
returns setof public.time_off
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_conflicts jsonb;
  v_ranges tstzrange[];
begin
  if v_uid is null or not public.is_admin() then
    raise exception 'NOT_ALLOWED';
  end if;

  if p_periods is null or jsonb_typeof(p_periods) <> 'array' or jsonb_array_length(p_periods) = 0
     or jsonb_array_length(p_periods) > 400
  then
    raise exception 'INVALID_PERIOD';
  end if;

  -- Parse once into half-open ranges. Bad timestamps -> INVALID_PERIOD.
  begin
    select array_agg(tstzrange((e ->> 'starts_at')::timestamptz, (e ->> 'ends_at')::timestamptz, '[)')
                     order by (e ->> 'starts_at')::timestamptz)
      into v_ranges
    from jsonb_array_elements(p_periods) e;
  exception when others then
    raise exception 'INVALID_PERIOD';
  end;

  if exists (select 1 from unnest(v_ranges) r where r is null or isempty(r) or lower_inf(r) or upper_inf(r)) then
    raise exception 'INVALID_PERIOD';
  end if;

  -- Lock: one barber, or every barber (fixed id order, like "any barber"
  -- bookings, so the two can't deadlock) for a salon-wide closure.
  if p_barber_id is not null then
    perform 1 from public.barbers where id = p_barber_id for update;
    if not found then
      raise exception 'INVALID_BARBER';
    end if;
  else
    perform 1 from public.barbers order by id for update;
  end if;

  select jsonb_agg(jsonb_build_object(
           'id', a.id,
           'barber_id', a.barber_id,
           'barber_name', b.display_name,
           'customer_name', p.full_name,
           'starts_at', a.starts_at,
           'ends_at', a.ends_at) order by a.starts_at, b.display_name)
    into v_conflicts
  from public.appointments a
  join public.barbers b on b.id = a.barber_id
  join public.profiles p on p.id = a.customer_id
  where a.status = 'booked'
    and (p_barber_id is null or a.barber_id = p_barber_id)
    and exists (
      select 1 from unnest(v_ranges) r
      where r && tstzrange(a.starts_at, a.ends_at, '[)')
    );

  if v_conflicts is not null then
    raise exception 'TIME_OFF_CONFLICT' using detail = v_conflicts::text;
  end if;

  begin
    return query
    insert into public.time_off (barber_id, starts_at, ends_at, reason, created_by)
    select p_barber_id, lower(r), upper(r), nullif(trim(p_reason), ''), v_uid
    from unnest(v_ranges) r
    returning *;
  exception when exclusion_violation then
    raise exception 'TIME_OFF_OVERLAP';
  end;
end;
$$;

comment on function public.add_time_off(uuid, jsonb, text) is
  'Admin: add blocks for a barber (null = salon-wide). Rejects overlaps with booked appointments (TIME_OFF_CONFLICT).';

revoke execute on function public.add_time_off(uuid, jsonb, text) from public, anon;
grant execute on function public.add_time_off(uuid, jsonb, text) to authenticated;


create function public.set_working_hours(p_barber_id uuid, p_rows jsonb)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tz text;
  v_outside int;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'NOT_ALLOWED';
  end if;

  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'INVALID_HOURS';
  end if;

  perform 1 from public.barbers where id = p_barber_id for update;
  if not found then
    raise exception 'INVALID_BARBER';
  end if;

  delete from public.working_hours where barber_id = p_barber_id;

  begin
    insert into public.working_hours (barber_id, weekday, start_time, end_time)
    select p_barber_id, (r ->> 'weekday')::smallint, (r ->> 'start_time')::time, (r ->> 'end_time')::time
    from jsonb_array_elements(p_rows) r;
  exception when others then
    -- check / unique / not-null violations and unparsable values
    raise exception 'INVALID_HOURS';
  end;

  -- Warn about future bookings that no longer fit (they are kept as-is).
  select s.timezone into strict v_tz from public.salon_settings s;
  select count(*)::int into v_outside
  from public.appointments a
  where a.barber_id = p_barber_id
    and a.status = 'booked'
    and a.starts_at > now()
    and not exists (
      select 1 from public.working_hours w
      where w.barber_id = a.barber_id
        and w.weekday = extract(dow from (a.starts_at at time zone v_tz)::date)
        and a.starts_at >= ((a.starts_at at time zone v_tz)::date + w.start_time) at time zone v_tz
        and a.ends_at <= ((a.starts_at at time zone v_tz)::date + w.end_time) at time zone v_tz
    );

  return v_outside;
end;
$$;

comment on function public.set_working_hours(uuid, jsonb) is
  'Admin: replace a barber''s weekly hours atomically. Returns the number of future bookings now outside them.';

revoke execute on function public.set_working_hours(uuid, jsonb) from public, anon;
grant execute on function public.set_working_hours(uuid, jsonb) to authenticated;
