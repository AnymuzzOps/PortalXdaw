begin;
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  revision uuid not null default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 100),
  role text not null default 'instructor' check (role in ('instructor','admin')),
  status text not null default 'pending' check (status in ('pending','active','suspended')),
  publication text not null default 'private' check (publication in ('private','requested','published')),
  phone text not null default '', city text not null default '', region text not null default '',
  specialties text not null default '', bio text not null default '', venue text not null default '',
  social text not null default '' check (social = '' or social like 'https://%'),
  photo text not null default '' check (photo = '' or photo like 'https://%')
);
create table public.licenses (
  id uuid primary key default gen_random_uuid(),
  instructor_id uuid not null references public.profiles on delete cascade,
  type text not null check (char_length(type) between 1 and 100),
  starts date not null, expires date not null check (expires >= starts),
  enabled boolean not null default true
);
create index licenses_instructor on public.licenses(instructor_id, expires desc);
create table public.resources (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('video','document')),
  title text not null check (char_length(title) between 1 and 160),
  category text not null check (char_length(category) between 1 and 100),
  description text not null default '' check (char_length(description) <= 1000),
  audience text not null default 'active' check (audience in ('active','licensed','admin')),
  path text unique not null check (path ~ '^[0-9a-f-]{36}\.(pdf|mp4|webm)$')
);
alter table public.profiles enable row level security;
alter table public.licenses enable row level security;
alter table public.resources enable row level security;
revoke all on public.profiles, public.licenses, public.resources from anon, authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update on public.licenses to authenticated;
grant select, insert, update, delete on public.resources to authenticated;

create function public.is_admin() returns boolean language sql stable security definer set search_path = ''
as $$ select exists(select 1 from public.profiles where id = auth.uid() and role = 'admin' and status = 'active') $$;
create function public.is_active() returns boolean language sql stable security definer set search_path = ''
as $$ select exists(select 1 from public.profiles where id = auth.uid() and status = 'active') $$;
create function public.has_license() returns boolean language sql stable security definer set search_path = ''
as $$ select exists(select 1 from public.licenses where instructor_id = auth.uid() and enabled
  and (now() at time zone 'America/Santiago')::date between starts and expires) $$;
revoke execute on function public.is_admin(), public.is_active(), public.has_license() from public;
grant execute on function public.is_admin(), public.is_active(), public.has_license() to authenticated;

create policy profiles_read on public.profiles for select to authenticated using (id = auth.uid() or public.is_admin());
create policy profiles_admin on public.profiles for update to authenticated
  using (public.is_admin() and id <> auth.uid()) with check (public.is_admin() and id <> auth.uid());
create policy licenses_read on public.licenses for select to authenticated
  using (public.is_admin() or (instructor_id = auth.uid() and public.is_active()));
create policy licenses_insert on public.licenses for insert to authenticated with check (public.is_admin());
create policy licenses_update on public.licenses for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy resource_read on public.resources for select to authenticated using (
  public.is_admin() or (public.is_active() and (audience = 'active' or (audience = 'licensed' and public.has_license())))
);
create policy resource_admin on public.resources for all to authenticated using (public.is_admin()) with check (public.is_admin());

create function public.advance_profile_revision() returns trigger language plpgsql set search_path = ''
as $$ begin
  new.revision = gen_random_uuid();
  return new;
end $$;
create trigger advance_profile_revision before update on public.profiles
for each row execute function public.advance_profile_revision();

create function public.create_pending_profile() returns trigger language plpgsql security definer set search_path = ''
as $$ begin
  insert into public.profiles (id, name) values (new.id, coalesce(nullif(left(trim(new.raw_user_meta_data->>'name'), 100), ''), 'Instructor XDAW'));
  return new;
end $$;
revoke execute on function public.create_pending_profile() from public;
create trigger provision_portal_profile after insert on auth.users for each row execute function public.create_pending_profile();

create function public.update_my_profile(fields jsonb, request_publication boolean) returns void
language plpgsql security definer set search_path = ''
as $$ begin
  if not public.is_active() then raise exception 'Access denied'; end if;
  update public.profiles p set
    name = left(trim(fields->>'name'),100), phone = left(fields->>'phone',40),
    city = left(fields->>'city',100), region = left(fields->>'region',100),
    specialties = left(fields->>'specialties',180), bio = left(fields->>'bio',1000),
    venue = left(fields->>'venue',200), photo = left(fields->>'photo',500), social = left(fields->>'social',500),
    publication = case
      when request_publication then 'requested'
      when (p.name,p.city,p.region,p.specialties,p.bio,p.venue,p.photo,p.social) is distinct from
        (fields->>'name',fields->>'city',fields->>'region',fields->>'specialties',fields->>'bio',fields->>'venue',fields->>'photo',fields->>'social')
        and p.publication = 'published' then 'requested'
      else p.publication end
  where p.id = auth.uid() and p.status = 'active';
end $$;
revoke execute on function public.update_my_profile(jsonb,boolean) from public;
grant execute on function public.update_my_profile(jsonb,boolean) to authenticated;

create function public.public_directory()
returns table(name text, city text, region text, specialties text, bio text, venue text, photo text, social text)
language sql stable security definer set search_path = ''
as $$ select p.name,p.city,p.region,p.specialties,p.bio,p.venue,p.photo,p.social
  from public.profiles p where p.status = 'active' and p.role = 'instructor' and p.publication = 'published' order by p.name $$;
revoke execute on function public.public_directory() from public;
grant execute on function public.public_directory() to anon, authenticated;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('private-resources','private-resources',false,20971520,array['application/pdf','video/mp4','video/webm']);
create policy storage_resource_read on storage.objects for select to authenticated using (
  bucket_id = 'private-resources' and (public.is_admin() or exists(select 1 from public.resources r where r.path = name))
);
create policy storage_resource_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'private-resources' and public.is_admin());
create policy storage_resource_delete on storage.objects for delete to authenticated
  using (bucket_id = 'private-resources' and public.is_admin());
commit;
