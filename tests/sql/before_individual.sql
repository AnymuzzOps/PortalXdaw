-- Disposable database only, after 002 and before 003.
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-4000-8000-000000000001','admin@example.test','{"name":"Admin"}'),
 ('00000000-0000-4000-8000-000000000002','ana@example.test','{"name":"Ana"}'),
 ('00000000-0000-4000-8000-000000000003','eva@example.test','{"name":"Eva"}');
update public.profiles set status='active', role='admin' where name='Admin';
update public.profiles set status='active', level_id=2 where name in ('Ana','Eva');
update public.instructor_levels set documents=false, exclusives=true where id=2;
insert into public.resources(kind,title,category,audience,is_exclusive,path)
select kind,title,'test',audience,restricted,gen_random_uuid()::text||ext from (values
 ('video','video','active',false,'.mp4'), ('document','doc','active',false,'.pdf'),
 ('video','vip','active',true,'.mp4'), ('video','license','licensed',false,'.mp4'),
 ('video','both','licensed',true,'.mp4'), ('document','admin','admin',false,'.pdf')
) as v(kind,title,audience,restricted,ext);
insert into storage.objects select 'private-resources',path from public.resources;
