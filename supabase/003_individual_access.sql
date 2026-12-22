-- Apply after 002, once. A second run fails before any permissions can be recopied.
begin;
lock table public.instructor_levels in share row exclusive mode;
alter table public.profiles
  add column can_video boolean not null default false,
  add column can_document boolean not null default false,
  add column can_exclusive boolean not null default false;

-- Copy only existing grants, including for pending/suspended accounts. The revision
-- trigger invalidates forms opened before this transaction. New accounts start denied.
update public.profiles p
set can_video = l.videos, can_document = l.documents, can_exclusive = l.exclusives
from public.instructor_levels l where l.id = p.level_id;

-- Preserve resource_read (status, audience, license) and both Storage gates.
-- Storage resolves paths through this same RLS-protected resources relation.
drop policy level_resource_gate on public.resources;
create policy individual_resource_gate on public.resources as restrictive for select to authenticated using (
  public.is_admin() or exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.status = 'active'
      and ((resources.kind = 'video' and p.can_video) or (resources.kind = 'document' and p.can_document))
      and (not resources.is_exclusive or p.can_exclusive)
  )
);

-- profiles_admin already restricts all profile updates to active admins editing
-- someone else. update_my_profile has an explicit allowlist without access fields.
create function public.admin_members_with_access() returns table (
  id uuid, revision uuid, name text, role text, status text, publication text, level_id smallint,
  email text, can_video boolean, can_document boolean, can_exclusive boolean
) language sql stable security invoker set search_path = '' as $$
  select m.*, p.can_video, p.can_document, p.can_exclusive
  from public.admin_members() m join public.profiles p on p.id=m.id
  order by m.name,m.id
$$;
revoke execute on function public.admin_members_with_access() from public, anon;
grant execute on function public.admin_members_with_access() to authenticated;

-- Keep the old values as a historical snapshot, without granting edits or using
-- them in authorization. Only names and descriptions are still configurable.
revoke update(videos,documents,exclusives) on public.instructor_levels from authenticated;
create or replace function public.save_instructor_levels(entries jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare changed integer;
begin
  if not public.is_admin() or jsonb_array_length(entries) <> 5 then raise exception 'Access denied'; end if;
  update public.instructor_levels l set name=trim(e.name), description=e.description
  from jsonb_to_recordset(entries) as e(id smallint, revision uuid, name text, description text)
  where l.id=e.id and l.revision=e.revision;
  get diagnostics changed = row_count;
  if changed <> 5 then raise exception 'Stale levels'; end if;
end $$;
commit;
