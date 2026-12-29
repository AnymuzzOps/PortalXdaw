-- Apply after 011. Preserve the function signature, grants and existing records.
-- Administrators can also hold a license. Certificates remain instructor-only.
begin;
create or replace function public.register_issued_document(
  p_id uuid, p_instructor uuid, p_kind text, p_license uuid,
  p_holder text, p_level text, p_issued date, p_expires date
) returns void language plpgsql security definer set search_path='' as $$
begin
  if not public.is_admin() or p_issued <> (now() at time zone 'America/Santiago')::date
    then raise exception 'Invalid issuer or date'; end if;

  -- Serialize issue requests and reject stale PDF snapshots.
  perform 1 from public.profiles p join public.instructor_levels l on p.level_id=l.id
    where p.id=p_instructor and p.status='active' and (p.role='instructor' or (p_kind='license' and p.role='admin'))
      and p.name=p_holder and l.name=p_level for update of p for share of l;
  if not found then raise exception 'Instructor changed'; end if;
  if p_kind='license' then
    perform 1 from public.licenses where id=p_license and instructor_id=p_instructor
      and enabled and starts<=p_issued and expires=p_expires for update;
    if not found then raise exception 'Invalid license'; end if;
  elsif exists (select from public.issued_documents where instructor_id=p_instructor
    and kind='certificate' and level_name=p_level and expires>=p_issued and revoked_at is null)
    then raise unique_violation; end if;

  if not exists (select from storage.objects where bucket_id='issued-documents'
    and name=p_instructor::text || '/' || p_id::text || '.pdf')
    then raise exception 'Missing PDF'; end if;
  insert into public.issued_documents(id,instructor_id,kind,license_id,holder,level_name,issued,expires,issued_by)
    values (p_id,p_instructor,p_kind,p_license,p_holder,p_level,p_issued,p_expires,auth.uid());
end $$;
commit;
