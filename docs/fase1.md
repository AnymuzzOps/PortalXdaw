# Fase 1 · Instructores y permisos

## Activación en un proyecto de prueba

1. Crea un proyecto Supabase separado. Si está vacío, ejecuta primero `supabase/001_portal.sql`. En una instalación existente, respalda la base y compara las políticas y el trigger de altas con la versión 001. No vuelvas a ejecutar 001.
2. Aplica **solo** `supabase/002_instructor_levels.sql` desde SQL Editor con el propietario de las tablas, antes de usar la nueva aplicación. Comprueba que el bucket `private-resources` sigue privado. La migración conserva los roles, estados, licencias y audiencias existentes.
3. Configura las variables de `.env.example` para ese mismo proyecto. `SUPABASE_SECRET_KEY` es una clave secreta de servidor de Supabase para Auth Admin. Guárdala en el gestor de secretos, nunca con prefijo NEXT_PUBLIC ni en el CSV. Solo se necesita para crear cuentas. Si falta, la vista previa sigue disponible. No uses una clave de producción en pruebas ni en la configuración de Playwright.
4. Configura SMTP, URL de retorno y plantilla de recuperación según README. Usa una cuenta administradora activa. Ejecuta `npm ci` y `npm run dev`. Revisa `/portal/admin/permisos` y `/portal/admin/instructores` con sesión real. La demostración no administra cuentas.
5. En Permisos sustituye los nombres provisionales cuando Klaudio los confirme. Los números 1–5 son permanentes e independientes del rol. Las cinco filas se guardan juntas con control de revisión. Recarga si otro administrador las modifica.

## Alta y primera sesión

En Instructores abre **Crear instructor o importar CSV**. Revisa el alta individual o selecciona un archivo UTF-8 de hasta 64 KB con entre 1 y 100 registros. Usa coma o punto y coma, sin columnas adicionales. El encabezado es el siguiente.

```csv
nombre,correo,nivel
```

El nombre debe tener entre 2 y 100 caracteres. El correo debe ser válido y único. El nivel es un número del 1 al 5. Pon entre comillas los nombres con separadores. No incluyas claves, contraseñas, roles ni licencias.

La vista previa no escribe. Corrige todos los errores y retira las cuentas existentes antes de confirmar. Las altas se procesan en lotes de cinco, con nueva autorización, validación y consulta de duplicados en cada lote. No hay actualización automática de cuentas ni una transacción global de Auth. Si se interrumpe, revisa Auth y la lista administrativa antes de reintentar solo las pendientes. Verifica también el nivel asignado.

Las altas no envían correos automáticos ni dan acceso al portal. La cuenta queda pendiente y el correo sin confirmar. Comprueba la identidad y el nivel en **Revisar**, selecciona **Activa**, marca la confirmación y guarda. El titular solicita el enlace en `/recuperar` y establece su propia contraseña. Prueba el ciclo con un buzón controlado antes de cualquier importación real. El nivel no concede el rol de administrador.

## Verificaciones de acceso

- Los perfiles anteriores y los registros normales reciben el nivel 1. Todos los niveles empiezan con videos y documentos habilitados y exclusivos desactivados. No hay herencia entre niveles.
- En Contenido, **Recurso exclusivo por nivel** añade una condición al formato y a la audiencia existente. El acceso de instructor requiere cuenta activa, permiso del formato, permiso de exclusivos si corresponde y licencia vigente si la audiencia lo exige. Los recursos de administración siguen reservados al administrador activo.
- Prueba dos instructores con niveles distintos, una licencia vencida y una vigente. Verifica el listado, la URL directa `/media/<id>` y Storage con cada sesión. Prueba la suspensión y la reactivación. Las URL firmadas que ya se emitieron conservan su vigencia original de hasta 120 segundos.
- En una copia local sin credenciales ejecuta `npm run typecheck`, `npm run build`, `npm test` y `npm test -- --config playwright.roles.config.ts`. Esta última suite usa Auth y REST simulados.
- Para probar las políticas utiliza **solo PostgreSQL local vacío y desechable**, con permisos para crear roles. Los archivos de tests/sql crean esquemas de prueba y nunca deben ejecutarse en Supabase.

```sh
psql -X -v ON_ERROR_STOP=1 -d xdaw_pruebas -f tests/sql/isolated.sql -f supabase/001_portal.sql -f supabase/002_instructor_levels.sql -f tests/sql/phase1.sql
```

## Reversión

Ante un problema, desactiva las altas retirando la clave privada y vuelve al código anterior conservando la base y sus restricciones. Si todavía no hay personalizaciones, asignaciones fuera del nivel 1 ni recursos exclusivos, se puede revisar y ejecutar `supabase/rollback/002_instructor_levels.sql` después de respaldar la base. Revierte únicamente 002 y restaura el trigger de 001. Si la protección aborta, conserva las políticas y los datos. El rollback no elimina cuentas de Auth ni deshace importaciones.
