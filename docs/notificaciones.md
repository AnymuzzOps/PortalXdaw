# Fase 5C · Correo transaccional

El portal registra los eventos en Postgres. El envío ocurre fuera de las transacciones de negocio. No se cambian los correos de Supabase Auth, las credenciales de usuarios ni la confirmación de pagos.

## Preparación sin envíos

1. Aplicar [015_notifications.sql](../supabase/015_notifications.sql) en Supabase SQL Editor después de 014. La migración instala la cola con RLS y no importa eventos históricos.
2. En Vercel → Project → Settings → Environment Variables, usar únicamente Production para los secretos. Conservar NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SECRET_KEY del proyecto. Configurar PORTAL_URL con el origen HTTPS definitivo, por ejemplo `https://portal-xdaw.vercel.app`.
3. Guardar SMTP_PASSWORD como secreto del buzón notificaciones@xdaw.cl. El transporte usa mail.xdaw.cl, puerto 587 y STARTTLS obligatorio, certificado válido y TLS 1.2 o superior. Comprobar con el proveedor del dominio SPF, DKIM, DMARC y límites de envío.
4. Generar CRON_SECRET con `openssl rand -hex 32` y guardarlo como secreto. No publicarlo en el cliente, en la URL ni en el repositorio.
5. Mantener NOTIFICATIONS_ENABLED en `false`. Para NOTIFICATIONS_START_AT se requiere una fecha UTC ISO 8601 con hora y sufijo Z. Sin configuración completa el panel muestra «Pendiente de configuración». La presencia de variables no prueba la contraseña SMTP.
6. Desplegar y consultar Administración → Notificaciones. El historial es exclusivo de administradores. No contiene credenciales ni cuerpos de correo. El filtro permite revisar errores y entregas inciertas.

## Despacho inmediato y configuración por tipo

1. Comprueba que el dominio de producción sea `https://portal-xdaw.vercel.app` en ambos scripts SQL antes de ejecutarlos. Utiliza exclusivamente el dominio propio de producción.
2. Habilita pg_net, Vault y Cron en Supabase. Guarda en Vault un secreto llamado `xdaw_cron_secret` con el mismo valor de CRON_SECRET de Vercel. No incluyas el valor en SQL ni en el cliente. Rota el secreto en ambos servicios a la vez.
3. Aplica una sola vez [016_notification_preferences.sql](../supabase/016_notification_preferences.sql) después de 015. Los registros pendientes anteriores a la migración pasan a omitidos. El historial de envíos y las pruebas se conservan. Los 13 interruptores empiezan activos para respetar la configuración previa. La autorización global de Vercel sigue siendo obligatoria.
4. Ejecuta [notification_worker.sql](../supabase/manual/notification_worker.sql) como propietario para el respaldo periódico. Si ya existe el trabajo xdaw-notifications con la misma configuración, basta con verificarlo en Supabase Cron. Cada minuto con cola pendiente invoca al trabajador por POST. En Vercel verifica que la ruta de producción acepte la llamada autenticada sin una pantalla de acceso adicional.
5. En Administración → Notificaciones → Configuración, cada cambio se guarda inmediatamente en Supabase. Los interruptores son globales y exclusivos para administradores por RLS. Al apagar uno se omiten sus pendientes. Volver a encenderlo solo afecta a eventos nuevos. Un mensaje que ya está en manos del transporte SMTP puede completar el envío.

La inserción en la cola programa mediante pg_net una llamada POST a /api/cron/notificaciones después del commit. Solo se envía una señal por transacción, sin información del destinatario. La entrega normalmente comienza en segundos. Si la señal falla, el evento sigue pendiente para el trabajador periódico. Se admiten hasta tres envíos automáticos simultáneos. Las claves únicas y el bloqueo de filas evitan que dos trabajadores reclamen el mismo aviso. El trabajador omite los avisos anteriores a NOTIFICATIONS_START_AT o con más de una hora en cola y descarta los pendientes que encuentra con el envío global apagado. Las entregas inciertas se revisan manualmente.

El cron diario de vercel.json invoca GET a las 13:00 UTC con CRON_SECRET. Solo GET programa los avisos por fecha en America/Santiago. Ambas rutas procesan la cola hasta 100 eventos por llamada con límite de tiempo. Los avisos de 30, 15 y 7 días se configuran por separado. La prueba SMTP queda fuera de las preferencias automáticas.

## Activación explícita

Cuando se autorice enviar correos reales, establecer NOTIFICATIONS_START_AT en el instante de activación UTC y NOTIFICATIONS_ENABLED en `true`. Volver a desplegar en producción. Los eventos anteriores al corte se omiten. Para pausar, cambiar a `false` y redesplegar. Al reactivar actualizar el corte para descartar eventos acumulados. Las invocaciones ya iniciadas pueden terminar.

- Bienvenida al alta pendiente y activación al pasar a activo. Se omiten direcciones internas .invalid. Nunca se incluyen contraseñas.
- Asignación al habilitar una licencia y renovación al extender su fecha final. Recordatorios a 30, 15 y 7 días. El vencimiento se comunica al día siguiente del último día válido. La emisión de PDF de licencia no duplica el aviso. Los certificados se notifican al emitirse.
- Los cobros y confirmaciones actuales se identifican como pruebas de sandbox. Una vez habilitado el correo, esos mensajes también se envían a destinatarios reales.
- La confirmación y cancelación llegan al correo de la reserva, incluso ante cancelación de la clase. No se envían avisos de solicitudes pendientes.

Cada evento tiene clave única. Las ejecuciones simultáneas reclaman filas distintas. «Aceptado por SMTP» indica aceptación del servidor, no entrega en bandeja. Un fallo de red ambiguo o una interrupción tras reclamar un correo se marca para revisión, sin reenvío automático. Consultar el registro SMTP por Message-ID con formato <UUID-de-la-notificación@xdaw.cl> antes de cualquier intervención. Si el SMTP falla, verificar credenciales y conectividad. El resto de la cola continúa en la siguiente ejecución.

## Prueba manual de SMTP

En Administración → Notificaciones, pulsa «Enviar correo de prueba», introduce un único destinatario autorizado y confirma con «Enviar prueba». Envía un mensaje real incluso con NOTIFICATIONS_ENABLED en false. Requiere la migración 015, SMTP_PASSWORD, PORTAL_URL en HTTPS y las claves de Supabase. No necesita cron ni fecha de activación.

El límite global es un intento por minuto y diez por hora, incluidos los fallidos. El historial registra la referencia del administrador y el resultado sin guardar la dirección de prueba. Los intentos manuales nunca se ponen en cola. Si la entrega queda por verificar, consulta el registro SMTP antes de repetirla.
