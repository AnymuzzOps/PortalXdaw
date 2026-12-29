-- Respaldo periódico tras 016. Habilitar Supabase Cron, pg_net y Vault.
-- Crear el secreto xdaw_cron_secret en Vault, con el mismo valor que CRON_SECRET.
-- Comprobar el dominio de producción antes de programar. No usar URLs de terceros.
select cron.schedule('xdaw-notifications','* * * * *',$job$
  select net.http_post(
    url := 'https://portal-xdaw.vercel.app/api/cron/notificaciones',
    headers := jsonb_build_object('Authorization','Bearer ' || decrypted_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  )
  from vault.decrypted_secrets
  where name='xdaw_cron_secret' and exists (
    select from public.notification_outbox where status='pending'
  );
$job$);
-- Desprogramar: select cron.unschedule('xdaw-notifications');
