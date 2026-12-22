-- After 006 using before_individual.sql and before_admin_accounts.sql.
begin;
do $$ begin
  assert (select count(*)=1 from public.provision_state('KLAU'));
  assert (select account_id='00000000-0000-4000-8000-000000000008' and role='admin' and status='active'
          and must_change_password from public.provision_state('KLAU'));
  assert (select sessions_after='infinity' from public.profiles where username='KLAU');
  assert not has_function_privilege('authenticated','public.provision_state(text)','execute');
  assert not has_table_privilege('authenticated','public.profiles','DELETE');
end $$;
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-4000-8000-000000000009','secondary@example.test','{"name":"Secondary","xdaw_role":"admin"}');
do $$ begin
  assert (select role='instructor' from public.profiles where name='Secondary');
end $$;
update auth.users set raw_app_meta_data='{"xdaw_username":"SECONDARY","xdaw_role":"admin","xdaw_creator":"00000000-0000-4000-8000-000000000001"}'
  where id='00000000-0000-4000-8000-000000000009';
do $$ begin
  assert (select role='admin' and status='active' and must_change_password from public.provision_state('SECONDARY'));
  begin
    insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data)
    values(gen_random_uuid(),'another@example.test','{"name":"Duplicate"}','{"xdaw_username":"SECONDARY"}');
    raise exception 'Duplicate accepted';
  exception when unique_violation then null; end;
end $$;
update public.profiles set must_change_password=false where username='SECONDARY';
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000009';
do $$ begin
  assert public.is_admin() and not public.is_primary_admin();
  update public.profiles set status='suspended' where username in ('ANYMUZZ','KLAU');
  assert not found;
  update public.profiles set can_document=true where name='Ana';
  assert found;
  begin
    update public.profiles set role='admin' where name='Ana';
    raise exception 'Secondary promoted instructor';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  begin
    update auth.users u set raw_app_meta_data=jsonb_build_object('xdaw_reset',jsonb_build_object(
      'actor',auth.uid(),'revision',p.revision))
      from public.profiles p where p.id=u.id and p.username='ANYMUZZ';
    raise exception 'Principal reset was accepted';
  exception when raise_exception then if sqlerrm <> 'Reset denied' then raise; end if; end;
end $$;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
update auth.users u set raw_app_meta_data=u.raw_app_meta_data || jsonb_build_object('xdaw_reset',
  jsonb_build_object('actor',auth.uid(),'revision',p.revision))
  from public.profiles p where p.id=u.id and p.username in ('SECONDARY','KLAU');
do $$ begin
  assert public.is_primary_admin();
  assert (select isfinite(sessions_after) and must_change_password from public.profiles where username='KLAU');
  assert (select must_change_password from public.profiles where username='SECONDARY');
  assert (select not must_change_password and role='admin' and status='active' from public.profiles where username='ANYMUZZ');
end $$;
rollback;
