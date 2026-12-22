-- Fase 4A. Apply manually after 006. The column also gates navigation in Next.
begin;
alter table public.profiles add column can_publish_classes boolean not null default false;
-- Existing profiles_admin and admin_hierarchy restrict writes to administrators.
grant update(can_publish_classes) on public.profiles to authenticated;

-- One stable UUID per occurrence, ready for future reservation foreign keys.
create table public.classes (
  id uuid primary key default gen_random_uuid(),
  instructor_id uuid not null references public.profiles(id) on delete cascade,
  revision uuid not null default gen_random_uuid(),
  series_id uuid,
  title text not null check (char_length(btrim(title)) between 2 and 120),
  description text not null default '' check (char_length(description)<=1200),
  modality text not null check (modality in ('presencial','online')),
  location text not null default '' check (char_length(location)<=200),
  class_date date not null check (class_date between date '2000-01-01' and date '2100-12-31'),
  start_time time not null check (start_time < time '24:00' and extract(second from start_time)=0),
  duration_minutes integer not null check (duration_minutes between 1 and 1440),
  capacity integer not null check (capacity between 1 and 10000),
  reserved_seats integer not null default 0 check (reserved_seats between 0 and capacity),
  price_clp integer check (price_clp between 0 and 999999999),
  listed boolean not null default false,
  cancelled boolean not null default false,
  check (modality='online' or btrim(location)<>''),
  -- Reject nonexistent local times during the Chilean daylight saving change.
  check (((class_date + start_time) at time zone 'America/Santiago' at time zone 'America/Santiago') = class_date + start_time)
);
create index classes_owner_calendar on public.classes(instructor_id,class_date,start_time);
create index classes_calendar on public.classes(class_date,start_time,id);
create unique index classes_unique_slot on public.classes(instructor_id,class_date,start_time) where not cancelled;
create trigger classes_revision before update on public.classes
  for each row execute function public.advance_profile_revision();

alter table public.classes enable row level security;
revoke all on public.classes from public,anon,authenticated;
grant select,delete on public.classes to authenticated;
grant insert(instructor_id,series_id,title,description,modality,location,class_date,start_time,
  duration_minutes,capacity,price_clp,listed) on public.classes to authenticated;
grant update(title,description,modality,location,class_date,start_time,
  duration_minutes,capacity,price_clp,listed,cancelled) on public.classes to authenticated;

create policy classes_read on public.classes for select to authenticated using (
  public.is_admin() or (public.is_active() and instructor_id=auth.uid())
);
create policy classes_create on public.classes for insert to authenticated with check (
  public.is_active() and (instructor_id=auth.uid() or public.is_admin())
  and exists(select from public.profiles p where p.id=instructor_id and p.status='active' and p.role='instructor')
);
create policy classes_edit on public.classes for update to authenticated using (
  not cancelled and (public.is_admin() or (public.is_active() and instructor_id=auth.uid()))
) with check (public.is_admin() or (public.is_active() and instructor_id=auth.uid()));
create policy classes_remove on public.classes for delete to authenticated using (
  reserved_seats=0 and (public.is_admin() or (public.is_active() and instructor_id=auth.uid()))
);

-- Opt-in is distinct from authorization. Recheck the instructor on every read.
create function public.public_classes(profile_id uuid default null, occurrence_id uuid default null,
  page_offset integer default 0)
returns table(id uuid,public_id uuid,instructor_name text,title text,description text,modality text,
  location text,starts_at timestamptz,duration_minutes integer,capacity integer,available integer,price_clp integer)
language sql stable security definer set search_path = '' as $$
  select c.id,p.public_id,p.name,c.title,c.description,c.modality,
    case when c.modality='presencial' then c.location else '' end,
    (c.class_date + c.start_time) at time zone 'America/Santiago',
    c.duration_minutes,c.capacity,c.capacity-c.reserved_seats,c.price_clp
  from public.classes c join public.profiles p on p.id=c.instructor_id
  where p.status='active' and p.role='instructor' and p.publication='published'
    and p.can_publish_classes and not p.must_change_password and c.listed and not c.cancelled
    and (c.class_date + c.start_time) at time zone 'America/Santiago' > now()
    and (profile_id is null or p.public_id=profile_id)
    and (occurrence_id is null or c.id=occurrence_id)
  order by c.class_date,c.start_time,c.id limit 100 offset greatest(0,page_offset)
$$;
revoke all on function public.public_classes(uuid,uuid,integer) from public;
grant execute on function public.public_classes(uuid,uuid,integer) to anon,authenticated;

-- Calendar counts use the same row policies as the private list.
create function public.class_days(month_start date, owner_id uuid)
returns table(day date, total bigint)
language sql stable security invoker set search_path = '' as $$
  select c.class_date,count(*) from public.classes c
  where c.class_date >= month_start and c.class_date < month_start + interval '1 month'
    and not c.cancelled and (owner_id is null or c.instructor_id=owner_id)
  group by c.class_date
$$;
revoke all on function public.class_days(date,uuid) from public,anon;
grant execute on function public.class_days(date,uuid) to authenticated;
commit;
