-- After 005. Preserve portal_login (including any local login alias).
begin;

create function public.is_primary_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin() and exists (
    select from public.profiles where id=auth.uid() and username='ANYMUZZ')
$$;
revoke all on function public.is_primary_admin() from public,anon;
grant execute on function public.is_primary_admin() to authenticated;

-- Apply to both the old and proposed row, including direct PostgREST requests.
create policy admin_hierarchy on public.profiles as restrictive for update to authenticated
  using (username <> 'ANYMUZZ' and (role='instructor' or public.is_primary_admin()))
  with check (username <> 'ANYMUZZ' and (role='instructor' or public.is_primary_admin()));
revoke delete on public.profiles from authenticated,anon;

-- Some Auth versions write trusted app_metadata after inserting the Auth user.
-- Only initialise a new profile or a still untouched pending placeholder.
create or replace function public.create_pending_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  meta jsonb := new.raw_app_meta_data;
  handle text := meta->>'xdaw_username';
  administrator boolean := coalesce(meta->>'xdaw_role'='admin',false);
  lvl smallint := case when meta->>'xdaw_level' ~ '^[1-5]$' then (meta->>'xdaw_level')::smallint else 1 end;
  display_name text := coalesce(nullif(left(trim(new.raw_user_meta_data->>'name'),100),''),'Instructor XDAW');
begin
  if handle is null then
    if tg_op='INSERT' then
      insert into public.profiles(id,name,level_id) values(new.id,display_name,lvl);
    end if;
    return new;
  end if;
  if handle in ('ANYMUZZ','ADMINBCM','KLAU') then raise exception 'Reserved username'; end if;
  if administrator and not exists (
    select from public.profiles a where a.username='ANYMUZZ' and a.role='admin'
      and a.status='active' and not a.must_change_password and a.id=(meta->>'xdaw_creator')::uuid
  ) then raise exception 'Primary administrator required'; end if;

  insert into public.profiles as p(id,name,level_id,username,must_change_password,role,status)
  values(new.id,display_name,lvl,handle,true,
    case when administrator then 'admin' else 'instructor' end,
    case when administrator then 'active' else 'pending' end)
  on conflict (id) do update set username=excluded.username,level_id=excluded.level_id,
    must_change_password=true,role=excluded.role,status=excluded.status
  where p.username ~ '^XD-[A-F0-9]{16}$' and p.role='instructor' and p.status='pending'
    and not p.must_change_password and not (p.can_video or p.can_document or p.can_exclusive);
  if not found then raise exception 'Existing profile cannot be provisioned'; end if;
  return new;
end $$;
create trigger portal_late_metadata after update of raw_app_meta_data on auth.users
  for each row when (old.raw_app_meta_data->>'xdaw_username' is null
                 and new.raw_app_meta_data->>'xdaw_username' is not null)
  execute function public.create_pending_profile();

-- Read both sides of an allocation. Never expose Auth metadata or email to clients.
create function public.provision_state(handle text)
returns table(account_id uuid, username text, role text, status text, level_id smallint, must_change_password boolean)
language sql stable security definer set search_path = '' as $$
  select u.id,p.username,p.role,p.status,p.level_id,p.must_change_password
  from auth.users u left join public.profiles p on p.id=u.id
  where p.username=handle or u.raw_app_meta_data->>'xdaw_username'=handle
$$;
revoke all on function public.provision_state(text) from public,anon,authenticated;
grant execute on function public.provision_state(text) to service_role;

-- Reuse the legacy bootstrap UUID. Never infer ownership from a display name.
do $$
declare candidate auth.users%rowtype;
begin
  if (select count(*) from public.provision_state('KLAU')) > 1 then
    raise exception 'Multiple KLAU candidates. Verify Auth IDs before applying 006.';
  end if;
  select * into candidate from auth.users u
    where u.raw_app_meta_data->>'xdaw_username'='KLAU'
      and u.raw_app_meta_data->>'xdaw_bootstrap'='KLAU'
      and u.email ~ '^[0-9a-f-]{36}@login[.]xdaw[.]invalid$' and u.email_confirmed_at is not null;
  if found and not exists(select from public.profiles where id=candidate.id and username='KLAU' and role='admin') then
    -- Auth already provisioned the administrator, but the profile still has
    -- its generated handle. Match the verified Auth UUID, never the name.
    -- Infinity denies even refreshed sessions until mark_temporary_password
    -- records the primary administrator's reset time.
    update public.profiles p
       set username='KLAU', must_change_password=true, sessions_after='infinity'
     where p.id=candidate.id and p.username ~ '^XD-[A-F0-9]{16}$'
       and p.role='admin' and p.status='active';
    if found then return; end if;

    if exists(select from auth.sessions where user_id=candidate.id) then
      raise exception 'KLAU has existing sessions. Verify ownership before repair.';
    end if;
    -- A recovered placeholder is locked until the primary admin issues a fresh credential.
    insert into public.profiles as p(id,name,username,role,status,must_change_password,sessions_after)
      values(candidate.id,'Klaudio','KLAU','admin','active',true,'infinity')
      on conflict(id) do update set username='KLAU',role='admin',status='active',
        must_change_password=true,sessions_after='infinity'
      where p.username ~ '^XD-[A-F0-9]{16}$' and p.role='instructor' and p.status='pending'
        and not (p.can_video or p.can_document or p.can_exclusive);
    if not found then raise exception 'KLAU profile requires manual review'; end if;
  end if;
end $$;

create or replace function public.mark_temporary_password() returns trigger
language plpgsql security definer set search_path = '' as $$
declare marker jsonb := new.raw_app_meta_data->'xdaw_reset';
begin
  if marker is not null and marker is distinct from (old.raw_app_meta_data->'xdaw_reset') then
    update public.profiles p set must_change_password=true,sessions_after=clock_timestamp()
      where p.id=new.id and p.username<>'ANYMUZZ' and p.revision=(marker->>'revision')::uuid
      and exists(select from public.profiles a where a.id=(marker->>'actor')::uuid
        and a.id<>p.id and a.role='admin' and a.status='active' and not a.must_change_password
        and (p.role='instructor' or a.username='ANYMUZZ'));
    if not found then raise exception 'Reset denied'; end if;
    -- Keep the operator ID and profile revision out of the recipient's JWT.
    new.raw_app_meta_data := new.raw_app_meta_data - 'xdaw_reset';
  end if;
  return new;
end $$;
commit;
