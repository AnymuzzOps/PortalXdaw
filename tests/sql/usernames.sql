-- Disposable DB only, with before_individual.sql fixtures installed before 003.
begin;
update public.profiles set username='ANYMUZZ' where role='admin' and name='Admin' and username<>'ANYMUZZ';
insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data) values
 ('00000000-0000-4000-8000-000000000005','technical@login.xdaw.invalid','{"name":"Klaudio"}',
  '{"xdaw_username":"KLAU","xdaw_bootstrap":"KLAU","xdaw_level":1}'),
 ('00000000-0000-4000-8000-000000000006','test@example.test','{"name":"Test","xdaw_bootstrap":"KLAU","xdaw_username":"KLAU"}','{}'),
 ('00000000-0000-4000-8000-000000000007','new@example.test','{"name":"New"}','{"xdaw_username":"NEW","xdaw_level":2}');
do $$ begin
  assert (select role='instructor' and status='pending' and username<>'KLAU' from public.profiles where name='Test');
  assert (select role='instructor' and status='pending' and must_change_password from public.profiles where username='NEW');
  assert (select login_email='admin@example.test' from public.portal_login('ANYMUZZ'));
  assert not has_function_privilege('anon','public.portal_login(text)','execute');
  assert not has_function_privilege('authenticated','public.portal_login(text)','execute');
  assert not has_function_privilege('authenticated','public.complete_password_change(uuid,uuid)','execute');
  assert not has_column_privilege('authenticated','public.profiles','must_change_password','update');
  assert not has_column_privilege('authenticated','public.profiles','username','update');
  begin
    update public.profiles set username='KLAU' where name='Test';
    raise exception 'Duplicate username';
  exception when unique_violation then null; end;
end $$;
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000005';
do $$ begin
  assert not public.is_admin() and not public.is_active();
  assert not exists(select from public.admin_members());
  assert not exists(select from public.resources);
  assert not exists(select from storage.objects);
end $$;
reset role;
do $$ begin
  assert not public.complete_password_change(auth.uid(),gen_random_uuid());
  assert public.complete_password_change(auth.uid(),(select revision from public.profiles where id=auth.uid()));
end $$;
insert into auth.sessions values ('10000000-0000-4000-8000-000000000005',auth.uid(),clock_timestamp() + interval '1 second');
set local request.jwt.claims='{"session_id":"10000000-0000-4000-8000-000000000005"}';
set local role authenticated;
do $$ begin assert public.is_admin(); end $$;
reset role;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
insert into auth.sessions values ('10000000-0000-4000-8000-000000000002',auth.uid(),clock_timestamp());
set local request.jwt.claims='{"session_id":"10000000-0000-4000-8000-000000000002"}';
update auth.users u set raw_app_meta_data=jsonb_build_object('xdaw_reset',jsonb_build_object(
  'actor','00000000-0000-4000-8000-000000000001','revision',p.revision))
  from public.profiles p where p.id=u.id and p.id=auth.uid();
set local role authenticated;
do $$ begin
  assert not public.current_portal_session();
  assert not exists(select from public.profiles);
  assert not exists(select from storage.objects);
end $$;
reset role;
insert into auth.sessions values ('20000000-0000-4000-8000-000000000002',auth.uid(),clock_timestamp() + interval '1 second');
set local request.jwt.claims='{"session_id":"20000000-0000-4000-8000-000000000002"}';
set local role authenticated;
do $$ begin
  assert public.current_portal_session() and not public.is_active();
  assert (select must_change_password and level_id=2 and can_video from public.profiles where id=auth.uid());
  assert not exists(select from public.resources);
end $$;
rollback;
