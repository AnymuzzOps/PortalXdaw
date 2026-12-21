-- Isolated fixture only. Requires tests/sql/isolated.sql, 001 and 002.
begin;
insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data) values
 ('00000000-0000-4000-8000-000000000001','admin@example.test','{"name":"Admin"}','{}'),
 ('00000000-0000-4000-8000-000000000002','test@example.test','{"name":"Test","role":"admin","xdaw_level":5}','{}'),
 ('00000000-0000-4000-8000-000000000003','new@example.test','{"name":"Alta"}','{"xdaw_level":4}');
update public.profiles set role='admin', status='active' where name='Admin';
insert into public.resources(kind,title,category,audience,is_exclusive,path)
select kind,title,'test',audience,restricted,gen_random_uuid()::text||ext from (values
 ('video','video','active',false,'.mp4'), ('document','doc','active',false,'.pdf'),
 ('video','vip','active',true,'.mp4'), ('video','license','licensed',false,'.mp4'),
 ('video','both','licensed',true,'.mp4'), ('document','admin','admin',false,'.pdf')
) as v(kind,title,audience,restricted,ext);
insert into storage.objects select 'private-resources',path from public.resources;
create function pg_temp.check_access(expected text[]) returns void language plpgsql as $$
begin
  if array(select title from public.resources order by title) <> expected then
    raise exception 'Expected %, got % as %',expected,array(select title from public.resources order by title),current_user;
  end if;
  if (select count(*) from storage.objects) <> cardinality(expected) or
    exists(select name from storage.objects except select path from public.resources)
    then raise exception 'Unexpected Storage access'; end if;
end $$;
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
select pg_temp.check_access('{}');
do $$ begin
  assert (select level_id=1 and status='pending' and role='instructor' from public.profiles);
  assert not exists(select from public.admin_members());
  update public.profiles set level_id=5,status='active',role='admin';
  assert not found;
  begin
    perform public.existing_instructor_emails(array['test@example.test']);
    raise exception 'Email enumeration allowed';
  exception when raise_exception then if sqlerrm <> 'Access denied' then raise; end if; end;
end $$;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
do $$ begin
  assert (select count(*)=5 from public.instructor_levels);
  assert (select level_id=4 and status='pending' from public.profiles where name='Alta');
  assert (select count(*)=1 from public.existing_instructor_emails(array['test@example.test']));
  assert (select count(*)=3 from public.admin_members());
end $$;
update public.profiles set status='active',level_id=2 where name='Test';
select pg_temp.check_access('{admin,both,doc,license,video,vip}');
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
select pg_temp.check_access('{doc,video}');
do $$ begin
  assert (select count(*)=1 from public.instructor_levels);
  update public.instructor_levels set exclusives=true;
  assert not found;
  update public.profiles set level_id=4;
  assert not found;
  perform public.update_my_profile('{"name":"Test","phone":"","city":"","region":"","specialties":"","bio":"","venue":"","photo":"","social":"","level_id":4,"role":"admin"}',false);
  assert (select level_id=2 and role='instructor' from public.profiles);
  begin
    perform public.save_instructor_levels('[]');
    raise exception 'Instructor changed matrix';
  exception when raise_exception then if sqlerrm <> 'Access denied' then raise; end if; end;
end $$;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
do $$ declare entries jsonb;
begin
  select jsonb_agg(to_jsonb(l) || jsonb_build_object('exclusives',id=2,'documents',id<>2,'videos',id<>3,'name','Grupo '||id))
    into entries from public.instructor_levels l;
  perform public.save_instructor_levels(entries);
  assert (select name='Grupo 2' from public.instructor_levels where id=2);
  begin
    perform public.save_instructor_levels(entries);
    raise exception 'Stale edit succeeded';
  exception when raise_exception then if sqlerrm <> 'Stale levels' then raise; end if; end;
end $$;
insert into public.licenses(instructor_id,type,starts,expires)
values ('00000000-0000-4000-8000-000000000002','Test',current_date-10,current_date-5);
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
select pg_temp.check_access('{video,vip}');
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
update public.licenses set expires=current_date+5;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
select pg_temp.check_access('{both,license,video,vip}');
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
update public.profiles set level_id=3 where name='Test';
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
select pg_temp.check_access('{doc}');
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
update public.profiles set status='suspended' where name='Test';
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
select pg_temp.check_access('{}');
rollback;
