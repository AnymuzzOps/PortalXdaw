-- After 003. Existing profiles retain their publication state.
begin;
alter table public.profiles
  add column public_id uuid not null default gen_random_uuid() unique,
  add column social_2 text not null default '' check (social_2 = '' or
    (length(social_2) <= 500 and social_2 ~ '^https://[^[:space:]/@?#]+([/?#][^[:space:]]*)?$')),
  add column social_3 text not null default '' check (social_3 = '' or
    (length(social_3) <= 500 and social_3 ~ '^https://[^[:space:]/@?#]+([/?#][^[:space:]]*)?$'));

-- Even an administrative profile edit cannot rotate the public identifier.
create function public.guard_directory_id() returns trigger language plpgsql set search_path = ''
as $$ begin
  if new.public_id is distinct from old.public_id then raise exception 'Immutable public identifier'; end if;
  return new;
end $$;
revoke execute on function public.guard_directory_id() from public, anon, authenticated;
create trigger guard_directory_id before update of public_id on public.profiles
  for each row execute function public.guard_directory_id();

-- Preserve the owner-only allowlist. Older forms may omit the new social links.
create or replace function public.update_my_profile(fields jsonb, request_publication boolean) returns void
language plpgsql security definer set search_path = ''
as $$ begin
  if not public.is_active() then raise exception 'Access denied'; end if;
  update public.profiles p set
    name = left(trim(fields->>'name'),100), phone = left(fields->>'phone',40),
    city = left(fields->>'city',100), region = left(fields->>'region',100),
    specialties = left(fields->>'specialties',180), bio = left(fields->>'bio',1000),
    venue = left(fields->>'venue',200), photo = left(fields->>'photo',500), social = left(fields->>'social',500),
    social_2 = coalesce(fields->>'social_2',p.social_2), social_3 = coalesce(fields->>'social_3',p.social_3),
    publication = case
      when request_publication then 'requested'
      when p.publication = 'published' and
        (p.name,p.city,p.region,p.specialties,p.bio,p.venue,p.photo,p.social,p.social_2,p.social_3)
        is distinct from
        (trim(fields->>'name'),fields->>'city',fields->>'region',fields->>'specialties',fields->>'bio',
         fields->>'venue',fields->>'photo',fields->>'social',
         coalesce(fields->>'social_2',p.social_2),coalesce(fields->>'social_3',p.social_3))
        then 'requested'
      else p.publication end
  where p.id = auth.uid() and p.status = 'active';
end $$;

-- Change the return shape atomically. Calling the RPC without a filter still lists profiles.
drop function public.public_directory();
create function public.public_directory(profile_id uuid default null)
returns table(public_id uuid, name text, city text, region text, specialties text,
  bio text, venue text, photo text, social text, socials text[])
language sql stable security definer set search_path = ''
as $$
  select p.public_id,p.name,p.city,p.region,p.specialties,p.bio,p.venue,p.photo,p.social,
         array_remove(array[p.social,p.social_2,p.social_3], '')
  from public.profiles p
  where p.status='active' and p.role='instructor' and p.publication='published'
    and (profile_id is null or p.public_id=profile_id)
  order by p.name,p.public_id
$$;
revoke execute on function public.public_directory(uuid) from public;
grant execute on function public.public_directory(uuid) to anon, authenticated;
commit;
