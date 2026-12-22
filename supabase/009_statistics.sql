-- Fase 5A, after 008. Read-only, with the caller's RLS policies.
begin;
create function public.portal_statistics() returns jsonb
language sql stable security invoker set search_path = '' as $$
  with upcoming as materialized (
    select c.id, c.instructor_id, c.title, c.class_date, c.start_time,
           c.duration_minutes, c.modality, c.capacity, c.reserved_seats
    from public.classes c
    where not c.cancelled
      and c.class_date >= (now() at time zone 'America/Santiago')::date
      and (c.class_date + c.start_time) at time zone 'America/Santiago' > now()
  ), seats as (
    select count(*) scheduled, coalesce(sum(capacity),0) capacity,
           coalesce(sum(reserved_seats),0) occupied
    from upcoming
  ), bookings as (
    select count(*) filter (where status='pending') pending,
           count(*) filter (where status='confirmed') confirmed,
           count(*) filter (where status='cancelled') cancelled
    from public.reservations
  )
  select jsonb_build_object(
    'scheduled', s.scheduled, 'capacity', s.capacity, 'occupied', s.occupied,
    'pending', b.pending, 'confirmed', b.confirmed, 'cancelled', b.cancelled,
    'active_instructors', case when public.is_admin() then (
      select count(*) from public.profiles where role='instructor' and status='active'
    ) end,
    'next_class', (
      select jsonb_build_object(
        'title', u.title, 'date', u.class_date, 'time', u.start_time,
        'minutes', u.duration_minutes, 'modality', u.modality,
        'instructor', case when public.is_admin() then (
          select p.name from public.profiles p where p.id=u.instructor_id
        ) end
      ) from upcoming u order by u.class_date, u.start_time, u.id limit 1
    )
  ) from seats s cross join bookings b where public.is_active()
$$;
revoke all on function public.portal_statistics() from public, anon;
grant execute on function public.portal_statistics() to authenticated;
commit;
