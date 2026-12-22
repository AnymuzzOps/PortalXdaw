-- Run after 001–004 in the disposable database from tests/sql/isolated.sql.
begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-4000-8000-000000000011','owner@example.test','{"name":"Owner"}'),
 ('00000000-0000-4000-8000-000000000012','review@example.test','{"name":"Admin"}'),
 ('00000000-0000-4000-8000-000000000013','private@example.test','{"name":"Other"}');
update public.profiles set role='admin', status='active', publication='published'
  where id='00000000-0000-4000-8000-000000000012';
update public.profiles set status='active', can_video=true, level_id=3
  where id='00000000-0000-4000-8000-000000000011';
select set_config('test.directory_id',public_id::text,true) from public.profiles
  where id='00000000-0000-4000-8000-000000000011';
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000011';
do $$ begin
  assert not exists(select from public.public_directory());
  update public.profiles set publication='published' where id=auth.uid();
  assert not found;
  perform public.update_my_profile('{"name":"Owner","phone":"private","city":"Santiago","region":"RM",
    "specialties":"Dance","bio":"Bio","venue":"Centro","photo":"https://example.org/avatar",
    "social":"https://example.org/1","social_2":"https://example.org/2","social_3":"https://example.org/3",
    "publication":"published","role":"admin","level_id":5,"can_document":true}',true);
  assert (select publication='requested' and role='instructor' and level_id=3 and can_video and not can_document
    and public_id<>id from public.profiles where id=auth.uid());
  assert not exists(select from public.public_directory());
end $$;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000012';
update public.profiles set publication='published' where public_id=current_setting('test.directory_id')::uuid;
do $$ begin
  begin
    update public.profiles set public_id=gen_random_uuid() where public_id=current_setting('test.directory_id')::uuid;
    raise exception 'Identifier changed';
  exception when insufficient_privilege then null; when raise_exception then if sqlerrm <> 'Immutable public identifier' then raise; end if; end;
end $$;
set local role anon;
set local request.jwt.claim.sub='';
do $$ declare record_json jsonb;
begin
  assert not has_table_privilege('anon','public.profiles','SELECT');
  assert not has_function_privilege('anon','public.update_my_profile(jsonb,boolean)','EXECUTE');
  assert (select count(*)=1 from public.public_directory());
  select to_jsonb(d) into strict record_json from public.public_directory(current_setting('test.directory_id')::uuid) d;
  assert record_json->>'name'='Owner' and jsonb_array_length(record_json->'socials')=3;
  assert record_json - array['public_id','name','bio','venue','city','region','photo','social','socials','specialties'] = '{}'::jsonb;
  assert not exists(select from public.public_directory('00000000-0000-4000-8000-000000000011'));
end $$;
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000011';
do $$ declare fields jsonb;
begin
  select to_jsonb(p) into fields from public.profiles p where id=auth.uid();
  perform public.update_my_profile(fields || '{"phone":"changed"}',false);
  assert (select count(*)=1 from public.public_directory());
  perform public.update_my_profile(fields || '{"social_2":"https://example.org/changed"}',false);
  assert not exists(select from public.public_directory(current_setting('test.directory_id')::uuid));
  assert (select publication='requested' from public.profiles where id=auth.uid());
end $$;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000012';
do $$ declare target uuid := current_setting('test.directory_id')::uuid;
begin
  update public.profiles set publication='published' where public_id=target;
  assert (select socials[2]='https://example.org/changed' from public.public_directory(target));
  update public.profiles set status='suspended' where public_id=target;
  assert not exists(select from public.public_directory(target));
  assert not exists(select from public.public_directory());
  update public.profiles set status='active', publication='private' where public_id=target;
  assert not exists(select from public.public_directory(target));
  assert not exists(select from public.public_directory());
end $$;
rollback;
