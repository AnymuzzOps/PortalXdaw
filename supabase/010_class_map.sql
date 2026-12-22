-- Aplicación manual después de 009. Las clases existentes quedan sin marcador.
begin;
alter table public.classes
  add column latitude double precision,
  add column longitude double precision,
  add constraint class_coordinates check (
    (latitude is null and longitude is null) or
    (modality = 'presencial' and latitude is not null and longitude is not null
      and latitude between -90 and 90 and longitude between -180 and 180)
  );
grant insert(latitude,longitude), update(latitude,longitude) on public.classes to authenticated;

-- Mantener public_classes y sus consumidores (incluidas las reservas) sin cambios.
create function public.public_mapped_classes(profile_id uuid default null, occurrence_id uuid default null,
  page_offset integer default 0)
returns table(id uuid,public_id uuid,instructor_name text,title text,description text,modality text,
  location text,starts_at timestamptz,duration_minutes integer,capacity integer,available integer,price_clp integer,
  latitude double precision,longitude double precision)
language sql stable security definer set search_path = '' as $$
  select p.*, c.latitude, c.longitude
  from public.public_classes(profile_id, occurrence_id, page_offset) p
  join public.classes c on c.id = p.id
  order by c.class_date,c.start_time,c.id
$$;
revoke all on function public.public_mapped_classes(uuid,uuid,integer) from public;
grant execute on function public.public_mapped_classes(uuid,uuid,integer) to anon, authenticated;
notify pgrst, 'reload schema';
commit;
