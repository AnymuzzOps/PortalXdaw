-- Apply after 001_portal.sql. No changes to licenses or existing audience rules.
begin;
create table public.instructor_levels (
  id smallint primary key check (id between 1 and 5),
  name text not null check (length(trim(name)) between 1 and 60),
  description text not null default '' check (length(description) <= 300),
  videos boolean not null default true,
  documents boolean not null default true,
  exclusives boolean not null default false,
  revision uuid not null default gen_random_uuid(),
  unique(name) deferrable initially deferred
);
insert into public.instructor_levels(id,name) select n,'Nivel '||n from generate_series(1,5) n;
alter table public.instructor_levels enable row level security;
revoke all on public.instructor_levels from public, anon, authenticated;
grant select on public.instructor_levels to authenticated;
grant update(name,description,videos,documents,exclusives) on public.instructor_levels to authenticated;
create trigger advance_level_revision before update on public.instructor_levels
  for each row execute function public.advance_profile_revision();

alter table public.profiles add column level_id smallint not null default 1 references public.instructor_levels(id);
alter table public.resources add column is_exclusive boolean not null default false;
create policy levels_read on public.instructor_levels for select to authenticated using (
  public.is_admin() or exists(select 1 from public.profiles p
    where p.id = auth.uid() and p.status = 'active' and p.level_id = instructor_levels.id)
);
create policy levels_manage on public.instructor_levels for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- AND with 001 resource_read, including its Chilean license date and admin-only audience.
create policy level_resource_gate on public.resources as restrictive for select to authenticated using (
  public.is_admin() or exists (
    select 1 from public.instructor_levels l join public.profiles p on p.level_id = l.id
    where p.id = auth.uid() and p.status = 'active'
      and ((resources.kind = 'video' and l.videos) or (resources.kind = 'document' and l.documents))
      and (not resources.is_exclusive or l.exclusives)
  )
);
-- Storage resolves the path through resources under the requesting user's RLS.
-- Restrict only this bucket, including any overlapping permissive storage policies.
create policy level_storage_anonymous on storage.objects as restrictive for select to anon
  using (bucket_id <> 'private-resources');
create policy level_storage_gate on storage.objects as restrictive for select to authenticated using (
  bucket_id <> 'private-resources' or case when auth.uid() is null then false else
    public.is_admin() or exists(select 1 from public.resources r where r.path = storage.objects.name)
  end
);

-- Only Auth administrators may set app_metadata. Ignore user_metadata for privileges.
create or replace function public.create_pending_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id,name,level_id)
    values(new.id, coalesce(nullif(left(trim(new.raw_user_meta_data->>'name'),100),''),'Instructor XDAW'),
      case when new.raw_app_meta_data->>'xdaw_level' ~ '^[1-5]$'
        then (new.raw_app_meta_data->>'xdaw_level')::smallint else 1 end);
  return new;
end $$;

-- Only expose email to an active administrator. Never copy it into public profiles.
create function public.admin_members() returns table (
  id uuid, revision uuid, name text, role text, status text, publication text, level_id smallint, email text
) language sql stable security definer set search_path = '' as $$
  select p.id,p.revision,p.name,p.role,p.status,p.publication,p.level_id,u.email::text
  from public.profiles p join auth.users u on p.id=u.id where public.is_admin() order by p.name,p.id
$$;

create function public.existing_instructor_emails(emails text[]) returns table(email text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() or cardinality(emails) > 100 then raise exception 'Access denied'; end if;
  return query select lower(trim(u.email)) from auth.users u where lower(trim(u.email)) = any(emails);
end $$;

-- One transaction for all five rows. A stale editor cannot overwrite newer permissions.
create function public.save_instructor_levels(entries jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare changed integer;
begin
  if not public.is_admin() or jsonb_array_length(entries) <> 5 then raise exception 'Access denied'; end if;
  update public.instructor_levels l set name=trim(e.name), description=e.description,
    videos=e.videos, documents=e.documents, exclusives=e.exclusives
  from jsonb_to_recordset(entries) as e(id smallint, revision uuid, name text, description text,
    videos boolean, documents boolean, exclusives boolean)
  where l.id=e.id and l.revision=e.revision;
  get diagnostics changed = row_count;
  if changed <> 5 then raise exception 'Stale levels'; end if;
end $$;
revoke execute on function public.admin_members(), public.existing_instructor_emails(text[]),
  public.save_instructor_levels(jsonb) from public, anon, authenticated;
grant execute on function public.admin_members(), public.existing_instructor_emails(text[]),
  public.save_instructor_levels(jsonb) to authenticated;
commit;
