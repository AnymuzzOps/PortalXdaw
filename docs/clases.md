# Fase 4A · Mis clases

## Activación manual

1. Tras la migración 006, ejecuta una sola vez el contenido completo de `supabase/007_classes.sql` en el SQL Editor de Supabase. El despliegue del código no modifica la base de datos. Sin la migración, el menú permanece oculto y la API devuelve 503.
2. Recarga el portal con una sesión activa. En **Mis clases**, Administración puede consultar todos los horarios, crear fechas para instructores activos y gestionar sus clases. Cada instructor solo ve y modifica sus propias fechas.
3. Para permitir la publicación, el administrador selecciona al instructor, pulsa **Consultar**, abre **Publicación**, marca la autorización y confirma. De forma predeterminada nadie publica. Esto no cambia licencias, niveles, accesos a recursos ni aprobación del perfil.
4. Al crear o editar una clase, marca **Publicar** para incluirla en la API. La consulta exige también un perfil de instructor activo y publicado en el directorio, autorización de clases y contraseña personal. Suspender, retirar el perfil o revocar el permiso oculta todas sus fechas. Al restablecer los requisitos vuelven a aparecer las que sigan marcadas y sean futuras.

## Agenda

La fecha y la hora corresponden a Santiago de Chile. Se admite una sola clase o una serie semanal de hasta 52 fechas contando la primera. Las fechas de una serie se crean juntas, conservando la hora local. Un instructor no puede iniciar dos clases vigentes a la misma hora. La edición, cancelación y eliminación afectan solo a la fecha seleccionada. Las canceladas permanecen en el listado privado. La eliminación es definitiva.

Cada fecha tiene un UUID estable. El campo `series_id` agrupa las repeticiones. El costo opcional se indica en pesos chilenos enteros. Dejarlo vacío significa precio sin informar y cero significa gratuito. No se procesan pagos ni reservas. Los cupos disponibles son la capacidad menos los cupos reservados, inicialmente cero reservas. Las cuentas del portal no pueden modificar directamente ese contador. La ubicación presencial y la descripción son públicas cuando se publica la clase. Nunca incluyas credenciales ni enlaces privados en la descripción.

## API pública de lectura

- `GET /api/clases` devuelve hasta 100 fechas futuras ordenadas por fecha, hora e identificador. Usa `?offset=100` para la página siguiente.
- `GET /api/clases?public_id=<UUID>` filtra por el identificador público obtenido de `/api/directorio`. Admite también `offset`.
- `GET /api/clases/<id>` devuelve una fecha con su disponibilidad actual o 404 si no está disponible públicamente.

La respuesta incluye `id`, `public_id` del instructor, `instructor_name`, `title`, `description`, `modality`, `location` (vacía para online), `starts_at` con zona horaria, `duration_minutes`, `capacity`, `available` y `price_clp`. Las clases completas muestran `available = 0`. Renderiza el contenido como texto. Usa solicitudes sin credenciales y sin caché. CORS sigue el origen del directorio público.
