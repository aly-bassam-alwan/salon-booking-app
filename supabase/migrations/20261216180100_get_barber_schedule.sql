-- get_barber_schedule: one salon-local day for the barber (or admin) view
-- (SPEC.md §5, §7).
--
-- Who may call:
--   * barber: their own schedule only (p_barber_id null or their own id;
--             anything else is NOT_ALLOWED).
--   * admin:  any barber (p_barber_id), or every barber when it is null
--             (the admin "Today" overview).
--   * anyone else: NOT_ALLOWED.
--
-- Returns one row per item, ordered by start time:
--   kind = 'hours'        the barber's working hours that day (as instants)
--   kind = 'appointment'  any status, with customer name/phone and services
--   kind = 'time_off'     the barber's blocks and salon-wide closures
--                         (barber_id null)
-- Fields that don't apply to a kind are null.

create function public.get_barber_schedule(p_date date, p_barber_id uuid default null)
returns table (
  kind text,
  id uuid,
  barber_id uuid,
  barber_name text,
  starts_at timestamptz,
  ends_at timestamptz,
  status public.appointment_status,
  customer_name text,
  customer_phone text,
  services jsonb,
  customer_note text,
  total_duration_minutes int,
  total_price_minor int,
  currency char(3),
  reason text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_own uuid;
  v_barber uuid;
  v_all boolean := false;
  v_tz text;
  v_start timestamptz;
  v_end timestamptz;
begin
  if v_uid is null or p_date is null then
    raise exception 'NOT_ALLOWED';
  end if;

  if public.is_admin() then
    v_barber := p_barber_id;
    v_all := p_barber_id is null;
  else
    v_own := public.current_barber_id();
    if v_own is null or (p_barber_id is not null and p_barber_id <> v_own) then
      raise exception 'NOT_ALLOWED';
    end if;
    v_barber := v_own;
  end if;

  select s.timezone into strict v_tz from public.salon_settings s;
  v_start := p_date::timestamp at time zone v_tz;
  v_end := (p_date + 1)::timestamp at time zone v_tz;

  return query
  select * from (
    -- Working hours for that weekday, turned into real instants (DST-safe).
    select 'hours'::text, w.id, w.barber_id, b.display_name,
           (p_date + w.start_time) at time zone v_tz,
           (p_date + w.end_time) at time zone v_tz,
           null::public.appointment_status, null::text, null::text, null::jsonb,
           null::text, null::int, null::int, null::char(3), null::text
    from public.working_hours w
    join public.barbers b on b.id = w.barber_id
    where w.weekday = extract(dow from p_date)
      and (v_all or w.barber_id = v_barber)

    union all

    select 'appointment', a.id, a.barber_id, b.display_name, a.starts_at, a.ends_at,
           a.status, p.full_name, p.phone,
           (select coalesce(jsonb_agg(jsonb_build_object(
                     'name', s.service_name,
                     'duration_minutes', s.duration_minutes,
                     'price_minor', s.price_minor) order by s.position), '[]'::jsonb)
            from public.appointment_services s where s.appointment_id = a.id),
           a.customer_note, a.total_duration_minutes, a.total_price_minor, a.currency, null
    from public.appointments a
    join public.barbers b on b.id = a.barber_id
    join public.profiles p on p.id = a.customer_id
    where a.starts_at < v_end and a.ends_at > v_start
      and (v_all or a.barber_id = v_barber)

    union all

    select 'time_off', t.id, t.barber_id, b.display_name, t.starts_at, t.ends_at,
           null, null, null, null, null, null, null, null, t.reason
    from public.time_off t
    left join public.barbers b on b.id = t.barber_id
    where t.starts_at < v_end and t.ends_at > v_start
      and (v_all or t.barber_id = v_barber or t.barber_id is null)
  ) as items
  order by 5, 6, 1;
end;
$$;

comment on function public.get_barber_schedule(date, uuid) is
  'A salon-local day: working hours, appointments (with customer) and time off. Barber: own; admin: any or all.';

revoke execute on function public.get_barber_schedule(date, uuid) from public, anon;
grant execute on function public.get_barber_schedule(date, uuid) to authenticated;
