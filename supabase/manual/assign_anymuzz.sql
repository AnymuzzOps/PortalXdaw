-- Run once after 005 in Supabase SQL Editor. Substitute only the verified email
-- in the editor. Never commit personal email addresses.
do $$
declare
  verified_email constant text := 'REEMPLAZAR_CORREO_VERIFICADO';
  account_id uuid;
begin
  select u.id into strict account_id
  from auth.users u join public.profiles p on p.id=u.id
  where lower(u.email)=lower(trim(verified_email)) and u.email_confirmed_at is not null
    and p.role='admin' and p.status='active' and not p.must_change_password
  for update of p;
  update public.profiles set username='ANYMUZZ'
    where id=account_id and username like 'XD-%';
  if not found then raise exception 'Check existing username. Nothing changed.'; end if;
end $$;
