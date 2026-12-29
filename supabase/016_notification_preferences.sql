-- Después de 015. Activar pg_net y crear xdaw_cron_secret en Vault para el despacho.
begin;
create table public.notification_preferences (
  kind text primary key,
  enabled boolean not null default true,
  changed_at timestamptz not null default now()
);
insert into public.notification_preferences(kind) values
  ('welcome'),('activation'),('license'),('renewal'),('certificate'),('charge'),('paid'),
  ('confirmed'),('cancelled'),('reminder_30'),('reminder_15'),('reminder_7'),('expired');
alter table public.notification_preferences enable row level security;
revoke all on public.notification_preferences from public,anon,authenticated;
grant select,update(enabled) on public.notification_preferences to authenticated;
create policy manage_notification_preferences on public.notification_preferences
  for all to authenticated using(public.is_admin()) with check(public.is_admin());

create function public.notification_kind(k text, details jsonb) returns text
language sql immutable set search_path='' as $$
  select case when k='reminder' then 'reminder_'||(details->>'days') else k end
$$;

-- No reactivar avisos anteriores al cambio de preferencia.
create function public.change_notification_preference() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.enabled is distinct from old.enabled then
    new.changed_at := clock_timestamp();
    update public.notification_outbox set status='skipped',guest_email=null,error='Tipo desactivado'
      where status='pending' and public.notification_kind(kind,details)=new.kind;
  end if;
  return new;
end $$;
create trigger apply_notification_preference before update of enabled on public.notification_preferences
  for each row execute function public.change_notification_preference();

update public.notification_outbox set status='skipped',guest_email=null,error='Anterior al despacho inmediato'
  where status='pending' and created_at<now();

create function public.filter_notification() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.status='pending' and not exists(
    select from public.notification_preferences where kind=public.notification_kind(new.kind,new.details)
      and enabled and changed_at<=new.created_at
  ) then
    new.status := 'skipped';
    new.error := 'Tipo desactivado';
    new.guest_email := null;
  end if;
  return new;
end $$;
create trigger filter_notification before insert on public.notification_outbox
  for each row execute function public.filter_notification();

-- pg_net procesa la petición tras COMMIT. Sin destinatarios ni datos del evento en la red.
-- El cron de fechas ya procesa su propia cola. Una señal por transacción para altas masivas.
create function public.wake_notification_worker() returns trigger
language plpgsql security definer set search_path='' as $$
declare token text;
begin
  if current_setting('xdaw.worker_notified',true)='yes' then return new; end if;
  select decrypted_secret into token from vault.decrypted_secrets where name='xdaw_cron_secret';
  if length(coalesce(token,''))<32 then return new; end if;
  perform net.http_post(
    url := 'https://portal-xdaw.vercel.app/api/cron/notificaciones',
    headers := jsonb_build_object('Authorization','Bearer '||token),
    body := '{}'::jsonb,timeout_milliseconds := 60000
  );
  perform set_config('xdaw.worker_notified','yes',true);
  return new;
exception when others then
  raise warning 'No se pudo avisar al trabajador SQLSTATE %',sqlstate;
  return new;
end $$;
create trigger wake_notification_worker after insert on public.notification_outbox
  for each row when (new.status='pending' and new.kind not in ('reminder','expired'))
  execute function public.wake_notification_worker();
revoke all on function public.notification_kind(text,jsonb),public.change_notification_preference(),
  public.filter_notification(),public.wake_notification_worker() from public,anon,authenticated;

-- Mantiene las validaciones de 015 y limita las conexiones SMTP simultáneas.
create or replace function public.claim_notification(start_at timestamptz)
returns table(mail_id uuid,event_type text,source uuid,recipient text,payload jsonb)
language plpgsql security definer set search_path='' as $$
declare
  item public.notification_outbox;
  address text;
  today date := (now() at time zone 'America/Santiago')::date;
begin
  if not pg_try_advisory_xact_lock(516016) then return; end if;
  if (select count(*) from public.notification_outbox where status='sending' and kind<>'smtp_test')>=3 then return; end if;
  select * into item from public.notification_outbox where status='pending'
    order by created_at,id limit 1 for update skip locked;
  if not found then return; end if;
  if item.created_at>=greatest(start_at,now()-interval '1 hour') and exists(
    select from public.notification_preferences where kind=public.notification_kind(item.kind,item.details)
      and enabled and changed_at<=item.created_at
  ) then
    if item.kind in ('confirmed','cancelled') then
      if item.kind='cancelled' or exists(select from public.reservations where code=item.source_id and status='confirmed') then
        address := item.guest_email;
      end if;
    else
      select u.email into address from auth.users u join public.profiles p on p.id=u.id
      where p.id=item.instructor_id and p.role='instructor'
        and (p.status='active' or (item.kind='welcome' and p.status='pending'))
        and (item.kind not in ('license','renewal','expired','reminder') or exists(
          select from public.licenses l where l.id=item.source_id and l.instructor_id=p.id and l.enabled
          and l.expires=(item.details->>'expires')::date
          and case when item.kind in ('expired','reminder') then l.expires-today=(item.details->>'days')::int
            else l.expires>=today end))
        and (item.kind<>'certificate' or exists(select from public.issued_documents d
          where d.id=item.source_id and d.instructor_id=p.id and d.revoked_at is null))
        and (item.kind<>'charge' or exists(select from public.payments where id=item.source_id and status in ('pending','checkout')));
    end if;
  end if;
  update public.notification_outbox set status='sending',claimed_at=now(),guest_email=null where id=item.id;
  return query select item.id,item.kind,item.source_id,address,item.details;
end $$;
commit;
