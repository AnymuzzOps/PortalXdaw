-- Solo lectura. Ejecutar en el SQL Editor del proyecto que usa PortalXdaw.
-- Cada clase cuenta una vez, en la primera condición que impide su publicación.
-- La RPC devuelve como máximo 100 clases por página.
with estado as (
  select case
    when c.cancelled then 'cancelada'
    when (c.class_date + c.start_time) at time zone 'America/Santiago' <= now() then 'ya_iniciada'
    when not c.listed then 'sin_publicar'
    when p.role <> 'instructor' or p.status <> 'active' then 'cuenta_no_habilitada'
    when p.publication <> 'published' then 'perfil_no_publicado'
    when not p.can_publish_classes then 'sin_autorizacion_de_clases'
    when p.must_change_password then 'clave_temporal'
    else 'publicable'
  end as motivo
  from public.classes c join public.profiles p on p.id = c.instructor_id
), totales as (
  select motivo, count(*) as cantidad from estado group by motivo
), funcion as (
  select p.prosecdef, p.oid, p.proowner
  from pg_proc p
  where p.oid = 'public.public_classes(uuid,uuid,integer)'::regprocedure
)
select now() at time zone 'America/Santiago' as hora_santiago,
  (select jsonb_object_agg(motivo, cantidad) from totales) as desglose,
  (select count(*) from public.public_classes(null, null, 0)) as primera_pagina,
  has_function_privilege('anon', f.oid, 'EXECUTE') as permiso_anon,
  f.prosecdef as security_definer,
  c.relrowsecurity as rls_activo,
  c.relforcerowsecurity as rls_forzado,
  f.proowner = c.relowner as mismo_propietario
from funcion f cross join pg_class c
where c.oid = 'public.classes'::regclass;
