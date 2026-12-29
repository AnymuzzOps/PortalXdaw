-- Aplicar después de 016. No se reencolan avisos ni se cambian preferencias.
begin;
-- expires es inclusivo en el portal. El primer día sin vigencia corresponde a -1.
create or replace function public.schedule_license_mail() returns void
language plpgsql security definer set search_path='' as $$
declare today date := (now() at time zone 'America/Santiago')::date;
begin
  insert into public.notification_outbox(event_key,kind,source_id,instructor_id,details)
  select 'expiry:'||l.id||':'||l.instructor_id||':'||l.expires||':'||(l.expires-today),
    case when l.expires<today then 'expired' else 'reminder' end,l.id,l.instructor_id,
    jsonb_build_object('expires',l.expires,'days',l.expires-today,'label',l.type)
  from public.licenses l join public.profiles p on p.id=l.instructor_id
  where l.enabled and l.starts<=today and p.role in ('instructor','admin') and p.status='active'
    and l.expires-today in (30,15,7,-1)
    and not exists(select from public.licenses other where other.instructor_id=l.instructor_id
      and other.enabled and lower(trim(other.type))=lower(trim(l.type))
      and other.starts<=l.expires+1 and other.expires>l.expires)
  on conflict(event_key) do nothing;
end $$;

-- Mantener la firma de 016. Los descartes se registran al validar, sin entregar
-- al trabajador un destinatario de un evento no autorizado.
create or replace function public.claim_notification(start_at timestamptz)
returns table(mail_id uuid,event_type text,source uuid,recipient text,payload jsonb)
language plpgsql security definer set search_path='' as $$
declare
  item public.notification_outbox;
  pref public.notification_preferences;
  holder record;
  lic public.licenses;
  doc public.issued_documents;
  address text;
  reason text;
  license_event boolean;
  today date := (now() at time zone 'America/Santiago')::date;
begin
  if start_at is null or not pg_try_advisory_xact_lock(516016) then return; end if;
  if (select count(*) from public.notification_outbox where status='sending' and kind<>'smtp_test')>=3 then return; end if;

  -- Procesar descartes consecutivos sin bloquear indefinidamente a otros trabajadores.
  for item in select q.* from public.notification_outbox q where q.status='pending'
    order by q.created_at,q.id limit 50 for update skip locked
  loop
    address := null;
    reason := null;
    license_event := item.kind in ('license','renewal','reminder','expired');
    select * into pref from public.notification_preferences
      where kind=public.notification_kind(item.kind,item.details);

    if item.created_at<now()-interval '1 hour' then reason := 'Más de una hora en cola';
    elsif item.created_at<start_at then reason := 'Evento anterior a la activación';
    elsif pref.kind is null then reason := 'Tipo de aviso sin configuración';
    elsif not pref.enabled then reason := 'Tipo desactivado';
    elsif item.created_at<pref.changed_at then reason := 'Evento anterior al cambio de preferencia';
    elsif item.kind in ('confirmed','cancelled') then
      if item.kind='confirmed' and not exists(select from public.reservations where code=item.source_id and status='confirmed') then
        reason := 'La reserva ya no está confirmada';
      else
        address := item.guest_email;
        if nullif(trim(address),'') is null then reason := 'Reserva sin correo de contacto'; end if;
      end if;
    else
      select p.role,p.status,u.id as auth_id,u.email into holder
        from public.profiles p left join auth.users u on u.id=p.id
        where p.id=item.instructor_id;
      if not found then reason := 'Perfil del destinatario inexistente';
      elsif holder.role<>'instructor' and not (license_event and holder.role='admin') then
        reason := 'Rol no autorizado para este tipo de aviso';
      elsif holder.status<>'active' and not (item.kind='welcome' and holder.status='pending') then
        reason := 'Cuenta no activa';
      elsif holder.auth_id is null then reason := 'Cuenta inexistente en Supabase Auth';
      elsif nullif(trim(holder.email),'') is null then reason := 'Cuenta sin correo en Supabase Auth';
      elsif license_event then
        select * into lic from public.licenses where id=item.source_id;
        if not found then reason := 'Licencia inexistente';
        elsif lic.instructor_id is distinct from item.instructor_id then reason := 'Cambió el titular de la licencia';
        elsif not lic.enabled then reason := 'Licencia deshabilitada';
        elsif to_char(lic.expires,'YYYY-MM-DD') is distinct from (item.details->>'expires') then
          reason := 'Cambió la fecha de vencimiento de la licencia';
        elsif item.kind in ('reminder','expired') then
          if lic.starts>today then reason := 'La vigencia de la licencia aún no comienza';
          elsif (lic.expires-today)::text is distinct from (item.details->>'days')
            or (item.kind='expired' and lic.expires-today<>-1)
            or (item.kind='reminder' and lic.expires-today not in (30,15,7)) then
            reason := 'La fecha del aviso ya no corresponde';
          elsif exists(select from public.licenses other where other.instructor_id=lic.instructor_id
              and other.enabled and lower(trim(other.type))=lower(trim(lic.type))
              and other.starts<=lic.expires+1 and other.expires>lic.expires) then
            reason := 'Otra licencia cubre el período siguiente';
          end if;
        elsif lic.expires<today then reason := 'Licencia vencida';
        end if;
      elsif item.kind='certificate' then
        select * into doc from public.issued_documents where id=item.source_id and kind='certificate';
        if not found then reason := 'Certificado inexistente';
        elsif doc.instructor_id is distinct from item.instructor_id then reason := 'El certificado pertenece a otra cuenta';
        elsif doc.revoked_at is not null then reason := 'Certificado revocado';
        elsif doc.issued>today or doc.expires<today then reason := 'Certificado fuera de vigencia';
        end if;
      elsif item.kind='charge' and not exists(
        select from public.payments where id=item.source_id and status in ('pending','checkout')
      ) then reason := 'El cobro ya no está pendiente';
      end if;
      if reason is null then address := holder.email; end if;
    end if;

    if reason is not null then
      update public.notification_outbox set status='skipped',claimed_at=now(),guest_email=null,error=reason
        where id=item.id and status='pending';
      continue;
    end if;
    update public.notification_outbox set status='sending',claimed_at=now(),guest_email=null
      where id=item.id and status='pending';
    return query select item.id,item.kind,item.source_id,address,item.details;
    return;
  end loop;
end $$;
revoke all on function public.schedule_license_mail(),public.claim_notification(timestamptz) from public,anon,authenticated;
grant execute on function public.schedule_license_mail(),public.claim_notification(timestamptz) to service_role;
commit;
