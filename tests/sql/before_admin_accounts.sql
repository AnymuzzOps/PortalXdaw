-- On a disposable DB after 005, reproduce a delayed metadata write.
update public.profiles set username='ANYMUZZ' where name='Admin' and role='admin';
insert into auth.users(id,email,raw_user_meta_data,email_confirmed_at)
values ('00000000-0000-4000-8000-000000000008','10000000-0000-4000-8000-000000000008@login.xdaw.invalid',
  '{"name":"Klaudio"}',now());
update auth.users set raw_app_meta_data='{"xdaw_username":"KLAU","xdaw_bootstrap":"KLAU","xdaw_level":1}'
where id='00000000-0000-4000-8000-000000000008';
do $$ begin
  assert (select role='instructor' and status='pending' and username like 'XD-%'
    from public.profiles where name='Klaudio');
end $$;
