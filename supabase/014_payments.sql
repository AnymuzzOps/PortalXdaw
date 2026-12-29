-- Fase 4D. Aplicar una vez después de 013. Solo sandbox.
begin;
create table public.payment_settings (
  singleton boolean primary key default true check(singleton),
  enabled text[] not null default '{}' check(enabled <@ array['flow','webpay','mercadopago']),
  preferred text not null default 'flow' check(preferred in ('flow','webpay','mercadopago')),
  check(cardinality(enabled)=0 or preferred=any(enabled))
);
insert into public.payment_settings default values;

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  instructor_id uuid not null references public.profiles,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  reference text not null check(reference ~ '^[A-Z0-9_-]{3,48}$'),
  unique(instructor_id,reference),
  concept text not null check(length(trim(concept)) between 2 and 80),
  kind text not null check(kind in ('instructor','license','renewal','certificate')),
  license_id uuid references public.licenses,
  certificate_id uuid references public.issued_documents,
  check(license_id is null or kind in ('license','renewal')),
  check(certificate_id is null or kind='certificate'),
  amount integer not null check(amount between 1 and 99999999),
  provider text check(provider in ('flow','webpay','mercadopago')),
  status text not null default 'pending' check(status in ('pending','creating','checkout','paid','rejected','cancelled','review')),
  order_ref text not null unique default left(replace(gen_random_uuid()::text,'-',''),24),
  token text, checkout_url text, provider_order text, transaction_id text,
  paid_at timestamptz,
  unique(provider,token), unique(provider,transaction_id),
  check((status='paid')=(paid_at is not null and transaction_id is not null))
);
create index payment_history on public.payments(instructor_id,created_at desc);
create index payment_admin_history on public.payments(created_at desc);
create unique index payment_certificate_once on public.payments(certificate_id) where status not in ('cancelled','rejected');
create unique index payment_license_once on public.payments(license_id) where kind='license' and status not in ('cancelled','rejected');

alter table public.payment_settings enable row level security;
alter table public.payments enable row level security;
revoke all on public.payment_settings,public.payments from public,anon,authenticated;
grant select, update(enabled,preferred) on public.payment_settings to authenticated;
grant select(id,instructor_id,created_at,reference,concept,kind,license_id,certificate_id,amount,provider,status,transaction_id,paid_at),
  insert(instructor_id,reference,concept,kind,license_id,certificate_id,amount) on public.payments to authenticated;
grant select,update on public.payments to service_role;
create policy settings_read on public.payment_settings for select to authenticated using(public.is_active() or public.is_admin());
create policy settings_write on public.payment_settings for update to authenticated using(public.is_admin()) with check(public.is_admin());
create policy payments_read on public.payments for select to authenticated using(
  public.is_admin() or (public.is_active() and instructor_id=auth.uid()));
create policy payments_create on public.payments for insert to authenticated with check(
  public.is_admin() and exists(select from public.profiles p where p.id=payments.instructor_id and p.role='instructor' and p.status='active')
  and (license_id is null or exists(select from public.licenses l where l.id=payments.license_id and l.instructor_id=payments.instructor_id))
  and (certificate_id is null or exists(select from public.issued_documents d where d.id=payments.certificate_id and d.kind='certificate' and d.instructor_id=payments.instructor_id))
);
commit;
