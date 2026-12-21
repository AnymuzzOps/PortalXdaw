-- Optional immediate rollback only before custom levels or restrictions are in use.
-- If the guard fails, revert the application alone and retain all tables and RLS.
begin;
lock table public.profiles, public.resources, public.instructor_levels in access exclusive mode;
do $$ begin
  if exists(select from public.profiles where level_id <> 1)
    or exists(select from public.resources where is_exclusive)
    or exists(select from public.instructor_levels
      where name <> 'Nivel '||id or description <> '' or not videos or not documents or exclusives)
    or (select count(*) from public.instructor_levels) <> 5
  then raise exception 'Level data or restrictions in use. Keep 002 in place.'; end if;
end $$;
drop policy level_storage_anonymous on storage.objects;
drop policy level_storage_gate on storage.objects;
drop policy level_resource_gate on public.resources;
drop policy levels_read on public.instructor_levels;
drop function public.admin_members(), public.existing_instructor_emails(text[]), public.save_instructor_levels(jsonb);
create or replace function public.create_pending_profile() returns trigger language plpgsql security definer set search_path = ''
as $$ begin
  insert into public.profiles (id, name) values (new.id, coalesce(nullif(left(trim(new.raw_user_meta_data->>'name'), 100), ''), 'Instructor XDAW'));
  return new;
end $$;
alter table public.profiles drop column level_id;
alter table public.resources drop column is_exclusive;
drop table public.instructor_levels;
commit;
