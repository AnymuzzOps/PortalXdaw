-- Disposable database only. Verify resource rows and private object paths under RLS.
begin;
create function pg_temp.assert_access(expected text[]) returns void language plpgsql as $$
begin
  assert array(select title from public.resources order by title) = expected;
  assert (select count(*) from storage.objects) = cardinality(expected);
  assert not exists(select name from storage.objects except select path from public.resources);
end $$;
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-4000-8000-000000000004','new@example.test','{"name":"New","can_video":true,"role":"admin"}');
do $$ begin
  assert (select count(*)=2 from public.profiles where level_id=2 and can_video and not can_document and can_exclusive);
  assert (select status='pending' and role='instructor' and not (can_video or can_document or can_exclusive)
          from public.profiles where name='New');
end $$;
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
select pg_temp.assert_access('{video,vip}');
do $$ begin
  assert not exists(select from public.admin_members_with_access());
  update public.profiles set can_document=true,role='admin';
  assert not found;
  perform public.update_my_profile('{"name":"Ana","phone":"","city":"","region":"","specialties":"","bio":"","venue":"","photo":"","social":"","can_document":true,"role":"admin"}',false);
  assert (select not can_document and role='instructor' from public.profiles);
end $$;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
do $$ begin
  assert (select count(*)=4 from public.admin_members_with_access());
  assert not has_column_privilege('authenticated','public.instructor_levels','videos','UPDATE');
  perform public.save_instructor_levels((select jsonb_agg(to_jsonb(l)||jsonb_build_object('name','Grupo '||id)) from public.instructor_levels l));
  assert (select count(*)=5 from public.instructor_levels where name like 'Grupo %');
end $$;
update public.profiles set can_video=false,can_document=true where name='Eva';
insert into public.licenses(instructor_id,type,starts,expires)
values ('00000000-0000-4000-8000-000000000002','Test',current_date-10,current_date-2);
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000003';
select pg_temp.assert_access('{doc}');
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
select pg_temp.assert_access('{video,vip}');
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
update public.licenses set expires=current_date+5;
update public.profiles set level_id=5 where name='Ana';
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
select pg_temp.assert_access('{both,license,video,vip}');
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
update public.profiles set can_exclusive=false where name='Ana';
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
select pg_temp.assert_access('{license,video}');
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
update public.profiles set can_video=false where name='Ana';
update public.profiles set status='suspended' where name='Eva';
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
select pg_temp.assert_access('{}');
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000003';
select pg_temp.assert_access('{}');
rollback;
