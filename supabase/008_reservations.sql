-- Fase 4C. Apply once after 007. No payment data.
begin;
alter table public.profiles add column reservations_enabled boolean not null default true;

create table public.reservations (
  code uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  guest_name text not null check (char_length(guest_name) between 2 and 100
    and guest_name=btrim(guest_name) and guest_name !~ '[[:cntrl:]]'),
  email text not null check (char_length(email)<=254 and email=lower(btrim(email))
    and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  participants integer not null check (participants between 1 and 10000),
  status text not null default 'pending' check (status in ('pending','confirmed','cancelled')),
  created_at timestamptz not null default now()
);
create unique index reservation_active_email on public.reservations(class_id,email)
  where status <> 'cancelled';
create index reservations_class on public.reservations(class_id,status);
create index reservations_recent on public.reservations(created_at desc,code);
alter table public.reservations enable row level security;
revoke all on public.reservations from public,anon,authenticated;
grant select on public.reservations to authenticated;
-- classes_read already enforces the owner/admin boundary and session validity.
create policy reservations_read on public.reservations for select to authenticated
  using (exists(select from public.classes c where c.id=class_id));

-- Server-keyed digests only. Shared across Vercel instances.
create table public.reservation_limits (
  fingerprint text primary key,
  expires_at timestamptz not null,
  attempts integer not null
);
create index reservation_limits_expiry on public.reservation_limits(expires_at);
alter table public.reservation_limits enable row level security;
revoke all on public.reservation_limits from public,anon,authenticated;

-- Acquire the class lock first in every reservation operation, then recheck
-- publication and capacity against committed data after any concurrent write.
create function public.booking_available(target uuid, seats integer) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.profiles p join public.classes c on c.instructor_id=p.id
    where c.id=target for share of p;
  return exists(select from public.public_classes(null,target,0) c
    where c.available>=seats and c.starts_at>clock_timestamp());
end $$;
revoke all on function public.booking_available(uuid,integer) from public,anon,authenticated;

create function public.request_reservation(target uuid, guest text, contact text,
  seats integer, ip_key text, email_key text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  fingerprint_key text;
  hits integer;
  new_code uuid;
begin
  if ip_key is null or email_key is null or ip_key !~ '^[a-f0-9]{64}$'
    or email_key !~ '^[a-f0-9]{64}$' or seats is null or seats not between 1 and 10000
    then return '{"error":"invalid"}'; end if;
  -- Return normally on rejection so failed attempts count too.
  delete from public.reservation_limits where fingerprint in (
    select fingerprint from public.reservation_limits where expires_at<=now()
      order by expires_at limit 100 for update skip locked);
  foreach fingerprint_key in array array['ip:'||ip_key,'email:'||email_key] loop
    insert into public.reservation_limits as l(fingerprint,expires_at,attempts)
    values(fingerprint_key,now()+interval '10 minutes',1)
    on conflict(fingerprint) do update set
      attempts=case when l.expires_at<=now() then 1 else least(l.attempts+1,21) end,
      expires_at=case when l.expires_at<=now() then excluded.expires_at else l.expires_at end
    returning attempts into hits;
    if hits > (case when fingerprint_key='ip:'||ip_key then 20 else 5 end)
      then return '{"error":"limited"}'; end if;
  end loop;
  perform 1 from public.classes where id=target for update;
  if not found or not public.booking_available(target,seats) then return '{"error":"unavailable"}'; end if;
  insert into public.reservations(class_id,guest_name,email,participants)
    values(target,btrim(guest),lower(btrim(contact)),seats)
    on conflict do nothing returning code into new_code;
  if new_code is null then return '{"error":"unavailable"}'; end if;
  return jsonb_build_object('code',new_code,'status','pending');
end $$;
revoke all on function public.request_reservation(uuid,text,text,integer,text,text) from public,anon,authenticated;
grant execute on function public.request_reservation(uuid,text,text,integer,text,text) to service_role;

create function public.manage_reservation(booking uuid,expected text,decision text) returns text
language plpgsql security definer set search_path='' as $$
declare
  item public.reservations%rowtype;
  slot public.classes%rowtype;
begin
  select c.* into slot from public.classes c join public.reservations r on r.class_id=c.id
    where r.code=booking and (public.is_admin() or (public.is_active() and c.instructor_id=auth.uid()))
    for update of c;
  if not found then return 'denied'; end if;
  select * into item from public.reservations where code=booking for update;
  if not found or item.status is distinct from expected or item.status='cancelled' then return 'stale'; end if;
  if decision='confirmed' and item.status='pending' then
    if not public.booking_available(slot.id,item.participants) then return 'unavailable'; end if;
    update public.classes set reserved_seats=reserved_seats+item.participants where id=slot.id;
  elsif decision='cancelled' then
    if item.status='confirmed' then
      update public.classes set reserved_seats=reserved_seats-item.participants where id=slot.id;
    end if;
  else
    return 'stale';
  end if;
  update public.reservations set status=decision where code=booking;
  return decision;
end $$;
revoke all on function public.manage_reservation(uuid,text,text) from public,anon;
grant execute on function public.manage_reservation(uuid,text,text) to authenticated;

-- A cancelled occurrence releases every seat. Prevent silently deleting open requests.
create function public.close_class_reservations() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='DELETE' then
    if exists(select from public.reservations where class_id=old.id and status<>'cancelled')
      then raise exception 'Cancel reservations first' using errcode='23503'; end if;
    return old;
  end if;
  if new.cancelled and not old.cancelled then
    update public.reservations set status='cancelled' where class_id=old.id and status<>'cancelled';
    new.reserved_seats := 0;
  end if;
  return new;
end $$;
revoke all on function public.close_class_reservations() from public,anon,authenticated;
create trigger close_reservations before update of cancelled or delete on public.classes
  for each row execute function public.close_class_reservations();
commit;
