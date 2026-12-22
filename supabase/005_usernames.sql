-- Apply after 004. Only Auth's trusted app_metadata can request provisioning.
begin;
alter table public.profiles
  add column username text not null default ('XD-' || upper(left(replace(gen_random_uuid()::text,'-',''),16)))
    unique check (username ~ '^[A-Z0-9][A-Z0-9._-]{2,31}$'),
  add column must_change_password boolean not null default false,
  add column sessions_after timestamptz;

revoke update on public.profiles from authenticated;
grant update(name,status,role,publication,level_id,can_video,can_document,can_exclusive)
  on public.profiles to authenticated;

-- A refreshed JWT still belongs to the original session. Reject pre-reset sessions.
create function public.current_portal_session() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select from public.profiles p where p.id=auth.uid() and
    (p.sessions_after is null or exists(select from auth.sessions s
      where s.user_id=p.id and s.id=(auth.jwt()->>'session_id')::uuid
      and s.created_at > p.sessions_after)))
$$;
revoke all on function public.current_portal_session() from public,anon;
grant execute on function public.current_portal_session() to authenticated;
create policy current_session on public.profiles as restrictive for select to authenticated
  using (public.current_portal_session());

create or replace function public.is_active() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.current_portal_session() and exists(select from public.profiles
    where id=auth.uid() and status='active' and not must_change_password)
$$;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_active() and exists(select from public.profiles where id=auth.uid() and role='admin')
$$;
create policy require_password on public.instructor_levels as restrictive for select to authenticated
  using (public.is_active());

create or replace function public.create_pending_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  meta jsonb := new.raw_app_meta_data;
  handle text := meta->>'xdaw_username';
  klau boolean := coalesce(handle='KLAU' and meta->>'xdaw_bootstrap'='KLAU',false);
begin
  if handle is null then
    insert into public.profiles(id,name,level_id)
    values(new.id, coalesce(nullif(left(trim(new.raw_user_meta_data->>'name'),100),''),'Instructor XDAW'),
      case when meta->>'xdaw_level' ~ '^[1-5]$' then (meta->>'xdaw_level')::smallint else 1 end);
  else
    if handle='ANYMUZZ' or (handle='KLAU' and not klau)
      or (klau and not exists(select from public.profiles where username='ANYMUZZ' and role='admin' and status='active'))
      then raise exception 'Reserved username'; end if;
    insert into public.profiles(id,name,level_id,username,must_change_password,role,status)
      values(new.id,new.raw_user_meta_data->>'name',(meta->>'xdaw_level')::smallint,handle,true,
        case when klau then 'admin' else 'instructor' end,
        case when klau then 'active' else 'pending' end);
  end if;
  return new;
end $$;

-- Admin API writes the password and the new reset marker in one Auth transaction.
create function public.mark_temporary_password() returns trigger
language plpgsql security definer set search_path = '' as $$
declare marker jsonb := new.raw_app_meta_data->'xdaw_reset';
begin
  if marker is not null and marker is distinct from (old.raw_app_meta_data->'xdaw_reset') then
    update public.profiles p set must_change_password=true,sessions_after=clock_timestamp()
      where p.id=new.id and p.username<>'ANYMUZZ' and p.revision=(marker->>'revision')::uuid
      and exists(select from public.profiles a where a.id=(marker->>'actor')::uuid
        and a.id<>p.id and a.role='admin' and a.status='active' and not a.must_change_password
        and (p.role='instructor' or (p.username='KLAU' and a.username='ANYMUZZ')));
    if not found then raise exception 'Reset denied'; end if;
    -- Keep the operator ID and profile revision out of the recipient's JWT.
    new.raw_app_meta_data := new.raw_app_meta_data - 'xdaw_reset';
  end if;
  return new;
end $$;
revoke all on function public.mark_temporary_password() from public,anon,authenticated;
create trigger portal_password_reset before update of raw_app_meta_data on auth.users
  for each row execute function public.mark_temporary_password();

-- Never expose the username-to-email mapping to browser clients.
create function public.portal_login(handle text) returns table(account_id uuid,login_email text)
language sql stable security definer set search_path = '' as $$
  select p.id,u.email::text from public.profiles p join auth.users u on u.id=p.id
    where p.username=handle
$$;
-- Called only after Auth accepted a personal password. Invalidate temporary sessions too.
create function public.complete_password_change(account_id uuid, expected_revision uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set must_change_password=false,sessions_after=clock_timestamp()
    where id=account_id and revision=expected_revision and must_change_password;
  return found;
end $$;
revoke all on function public.portal_login(text),public.complete_password_change(uuid,uuid)
  from public,anon,authenticated;
grant execute on function public.portal_login(text),public.complete_password_change(uuid,uuid) to service_role;

drop function public.admin_members_with_access();
create function public.admin_members_with_access() returns table (
  id uuid, revision uuid, name text, role text, status text, publication text, level_id smallint,
  email text, can_video boolean, can_document boolean, can_exclusive boolean, username text
) language sql stable security invoker set search_path = '' as $$
  select m.*,p.can_video,p.can_document,p.can_exclusive,p.username
  from public.admin_members() m join public.profiles p on p.id=m.id order by m.name,m.id
$$;
revoke execute on function public.admin_members_with_access() from public,anon;
grant execute on function public.admin_members_with_access() to authenticated;
commit;
