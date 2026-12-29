-- Apply after 012. No backfill or changes to existing licenses.
begin;
create or replace function public.save_license_with_pdf(
  p_license uuid, p_instructor uuid, p_type text, p_starts date, p_expires date,
  p_enabled boolean, p_document uuid, p_holder text, p_level text, p_today date
) returns void language plpgsql security definer set search_path='' as $$
declare
  target uuid := coalesce(p_license, gen_random_uuid());
  needs_pdf boolean := p_enabled and p_expires >= p_today;
  person record;
begin
  if not public.is_admin() or p_today is distinct from (now() at time zone 'America/Santiago')::date
    then raise exception 'Forbidden or stale date'; end if;
  -- Serialize repeat submissions, including simultaneous creation without an id.
  select p.name,p.status,l.name as level_name into person
    from public.profiles p join public.instructor_levels l on l.id=p.level_id
    where p.id=p_instructor for update of p for share of l;
  if not found then raise exception 'Unknown holder'; end if;
  if exists(select from public.licenses where instructor_id=p_instructor and id<>target
      and lower(trim(type))=lower(trim(p_type)) and starts=p_starts and expires=p_expires)
    then raise unique_violation; end if;

  if needs_pdf then
    if person.status<>'active' or person.name is distinct from p_holder
      or person.level_name is distinct from p_level or p_document is null
      then raise exception 'Invalid holder'; end if;
    if not exists(select from storage.objects where bucket_id='issued-documents'
        and name=p_instructor::text || '/' || p_document::text || '.pdf')
      then raise exception 'Missing file'; end if;
  elsif p_document is not null then raise exception 'Unexpected file';
  end if;

  if p_license is null then
    insert into public.licenses(id,instructor_id,type,starts,expires,enabled)
      values(target,p_instructor,trim(p_type),p_starts,p_expires,p_enabled);
  else
    -- Trigger 011 retires the previous document only if the license changes.
    update public.licenses set instructor_id=p_instructor,type=trim(p_type),
      starts=p_starts,expires=p_expires,enabled=p_enabled where id=target;
    if not found then raise exception 'Unknown license'; end if;
  end if;

  if needs_pdf then
    insert into public.issued_documents(id,instructor_id,kind,license_id,holder,level_name,issued,expires,issued_by)
      values(p_document,p_instructor,'license',target,p_holder,p_level,p_today,p_expires,auth.uid());
  end if;
end $$;
revoke all on function public.save_license_with_pdf(uuid,uuid,text,date,date,boolean,uuid,text,text,date) from public,anon,authenticated;
grant execute on function public.save_license_with_pdf(uuid,uuid,text,date,date,boolean,uuid,text,text,date) to authenticated;
commit;
