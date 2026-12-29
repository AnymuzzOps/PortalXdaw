-- Aplicar después de 014. No importa eventos históricos ni abre conexiones SMTP.
begin;
create table public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  event_key text unique not null,
  kind text not null,
  source_id uuid not null,
  instructor_id uuid,
  guest_email text,
  details jsonb not null default '{}',
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz,
  status text not null default 'pending' check(status in ('pending','sending','sent','failed','skipped','uncertain')),
  error text
);
create index notification_pending on public.notification_outbox(created_at,id) where status='pending';
create index notification_history on public.notification_outbox(created_at desc,id desc);
alter table public.notification_outbox enable row level security;
revoke all on public.notification_outbox from public,anon,authenticated;
grant select(id,kind,source_id,created_at,status,error,sent_at) on public.notification_outbox to authenticated;
create policy notification_admin on public.notification_outbox for select to authenticated using(public.is_admin());
grant select,insert,update on public.notification_outbox to service_role;

create function public.record_notification() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  event text;
  source uuid;
  person uuid;
  guest text;
  suffix text := '';
  info jsonb := '{}';
  today date := (now() at time zone 'America/Santiago')::date;
begin
  case tg_table_name
  when 'profiles' then
    if new.role <> 'instructor' then return new; end if;
    source := new.id;
    person := new.id;
    if tg_op='INSERT' and new.status='pending' then event := 'welcome';
    elsif new.status='active' and (tg_op='INSERT' or old.status is distinct from new.status) then
      event := 'activation';
      suffix := new.revision::text;
    end if;
  when 'licenses' then
    if not new.enabled or new.expires < today then return new; end if;
    source := new.id;
    person := new.instructor_id;
    if tg_op='INSERT' or not old.enabled or old.instructor_id<>person then event := 'license';
    elsif new.expires>old.expires then event := 'renewal';
    end if;
    suffix := person::text || ':' || new.expires::text;
    info := jsonb_build_object('expires',new.expires,'label',new.type);
  when 'issued_documents' then
    if new.kind='certificate' and new.revoked_at is null then
      event := 'certificate';
      source := new.id;
      person := new.instructor_id;
      info := jsonb_build_object('label',new.level_name);
    end if;
  when 'payments' then
    source := new.id;
    person := new.instructor_id;
    if new.status='paid' and (tg_op='INSERT' or old.status<>'paid') then event := 'paid';
    elsif tg_op='INSERT' then event := 'charge';
    end if;
    info := jsonb_build_object('label',new.concept,'amount',new.amount,'reference',new.reference);
  when 'reservations' then
    if new.status='pending' or (tg_op='UPDATE' and old.status=new.status) then return new; end if;
    event := new.status;
    source := new.code;
    guest := new.email;
    select jsonb_build_object('label',title,'date',class_date,'time',to_char(start_time,'HH24:MI'),
      'participants',new.participants) into info from public.classes where id=new.class_id;
  end case;
  if event is not null then
    insert into public.notification_outbox(event_key,kind,source_id,instructor_id,guest_email,details)
    values(event||':'||source::text||':'||suffix,event,source,person,guest,info)
    on conflict(event_key) do nothing;
  end if;
  return new;
exception when others then
  -- No revertir una operación de negocio por un fallo de registro. Sin datos personales.
  raise warning 'notification_outbox % SQLSTATE %',tg_table_name,sqlstate;
  return new;
end $$;
revoke all on function public.record_notification() from public,anon,authenticated;
create trigger notify_profile after insert or update of status on public.profiles for each row execute function public.record_notification();
create trigger notify_license after insert or update on public.licenses for each row execute function public.record_notification();
create trigger notify_certificate after insert on public.issued_documents for each row execute function public.record_notification();
create trigger notify_payment after insert or update of status on public.payments for each row execute function public.record_notification();
create trigger notify_reservation after insert or update of status on public.reservations for each row execute function public.record_notification();

-- expires es inclusivo en el portal. El primer día sin vigencia corresponde a -1.
create function public.schedule_license_mail() returns void
language plpgsql security definer set search_path='' as $$
declare today date := (now() at time zone 'America/Santiago')::date;
begin
  insert into public.notification_outbox(event_key,kind,source_id,instructor_id,details)
  select 'expiry:'||l.id||':'||l.instructor_id||':'||l.expires||':'||(l.expires-today),
    case when l.expires<today then 'expired' else 'reminder' end,l.id,l.instructor_id,
    jsonb_build_object('expires',l.expires,'days',l.expires-today,'label',l.type)
  from public.licenses l join public.profiles p on p.id=l.instructor_id
  where l.enabled and l.starts<=today and p.role='instructor' and p.status='active'
    and l.expires-today in (30,15,7,-1)
    and not exists(select from public.licenses other where other.instructor_id=l.instructor_id
      and other.enabled and lower(trim(other.type))=lower(trim(l.type))
      and other.starts<=l.expires+1 and other.expires>l.expires)
  on conflict(event_key) do nothing;
end $$;

-- El destinatario de Auth solo se resuelve en servidor. No se copian correos de cuenta al historial.
create function public.claim_notification(start_at timestamptz)
returns table(mail_id uuid,event_type text,source uuid,recipient text,payload jsonb)
language plpgsql security definer set search_path='' as $$
declare
  item public.notification_outbox;
  address text;
  today date := (now() at time zone 'America/Santiago')::date;
begin
  select * into item from public.notification_outbox where status='pending'
    order by created_at,id limit 1 for update skip locked;
  if not found then return; end if;
  if item.created_at>=start_at then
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
revoke all on function public.schedule_license_mail(),public.claim_notification(timestamptz) from public,anon,authenticated;
grant execute on function public.schedule_license_mail(),public.claim_notification(timestamptz) to service_role;
commit;
