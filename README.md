# Portal XDAW

Portal privado para instructores y administradores de Exotic Dance Workout. Next.js con TypeScript permite renderizar la interfaz, verificar sesiones en el servidor y administrar archivos sin exponer credenciales de servicio. Supabase reúne autenticación, PostgreSQL con políticas a nivel de fila y almacenamiento privado. GitHub Pages sirve la web pública, mientras que el portal requiere un entorno que ejecute Next.js en servidor.

## Ejecutar en local

Requiere Node.js 22 o posterior.

```sh
npm ci
npm run dev
```

Abre http://localhost:3000. Sin variables de Supabase, el inicio abre `/demo`. Sus pantallas usan datos de ejemplo y los formularios de escritura se muestran deshabilitados. Las rutas `/portal` requieren una sesión real, incluso si el visitante ha recorrido la demostración.

## Conectar Supabase

1. Crea un proyecto Supabase y ejecuta `supabase/001_portal.sql` en un proyecto limpio. La migración crea tablas, políticas, funciones y el bucket privado. Antes de iniciar esta versión aplica también `supabase/002_instructor_levels.sql` y `supabase/003_individual_access.sql` siguiendo la [guía de Fase 1](docs/fase1.md). Para el directorio aplica a continuación `supabase/004_public_directory.sql` según la [guía de Fase 3A](docs/directorio.md). Después aplica `005_usernames.sql`, vincula la cuenta existente y aplica `006_admin_accounts.sql` según la [guía de usuarios](docs/usuarios.md).
2. Copia `.env.example` a `.env.local`. Completa la URL del proyecto, la clave publicable y `PORTAL_URL` con el origen de la aplicación. La clave publicable opera bajo RLS.
3. Habilita el proveedor de correo y la confirmación de correo en Auth. Configura **Site URL** con el origen del portal y autoriza la URL exacta `<origen>/auth/confirm` en **Redirect URLs**. Para producción configura SMTP y comprueba la entrega.
4. Usa plantillas de confirmación y recuperación con enlaces que permitan al servidor validar el token. El origen se toma de la configuración de Auth.

   Confirmación de cuenta

   ```html
   <a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&amp;type=email">Confirmar correo</a>
   ```

   Recuperación

   ```html
   <a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&amp;type=recovery">Restablecer contraseña</a>
   ```

5. Registra y confirma la primera cuenta administradora. Un operador de Supabase puede promoverla desde SQL Editor usando el UUID verificado en Auth.

   ```sql
   update public.profiles
   set role = 'admin', status = 'active'
   where id = '<UUID de la cuenta verificada>';
   ```

6. Comprueba con cuentas de prueba los estados pendiente, activo y suspendido, el acceso según licencia y la aprobación del directorio. Una renovación puede registrarse asignando una nueva licencia para conservar la anterior en el historial. La interfaz marca vencimientos dentro de 30 días como próximos a vencer. Ese umbral solo afecta la etiqueta visual.

## Autorización e integración

- Las rutas privadas comparan la sesión validada con el estado y rol vigentes en la base. Las políticas también se aplican al acceso directo a Supabase.
- La biblioteca admite PDF, MP4 y WebM, con un límite inicial de 20 MB por archivo. Cada solicitud de reproducción, vista previa o descarga verifica permisos y emite un enlace de dos minutos. Un enlace ya emitido sigue siendo utilizable hasta que vence. Para videos largos conviene conectar un servicio privado que renueve credenciales de reproducción y permita búsquedas y reanudación durante toda la sesión.
- El directorio consume `GET /api/directorio`. Devuelve campos autorizados de perfiles activos y publicados. Los cambios del instructor en campos públicos devuelven el perfil a revisión. Una edición administrativa concurrente exige volver a cargar los datos antes de aprobarlos.
- El teléfono y el correo quedan fuera de la respuesta pública. El campo de fotografía recibe una URL HTTPS. Para fotografías privadas en producción se puede integrar un flujo de carga y publicación de imágenes de perfil.
- Pagos queda reservado para gestión administrativa futura. El dashboard muestra una comunicación de ejemplo en la demo y un estado vacío en el portal. La gestión editorial de comunicados queda pendiente.

## Estructura y pruebas

- `app/` contiene rutas, acciones y manejadores para acceso, recursos y directorio.
- `components/` contiene el layout, las pantallas y formularios.
- `lib/` contiene el acceso a Supabase, los datos de muestra y el cálculo de estados.
- `supabase/` contiene la migración de base de datos y almacenamiento.
- `tests/` contiene las pruebas de navegación, filtros, acceso sin sesión, estados de licencia y anchos de 320, 375, 430, 768 y 1440 px.
- `public/brand/` contiene el logo y las imágenes de la web pública XDAW, junto con Inter y su licencia. Barlow Condensed se sirve localmente desde Fontsource.

```sh
npx playwright install chromium
npm test
npm run typecheck
npm run build
```

Las pruebas de navegación incluyen peticiones RSC con 750 ms de latencia simulada. Para probar roles, sesiones y errores de consulta, compila sin credenciales de Supabase y ejecuta `npm test -- --config playwright.roles.config.ts`. Esta segunda suite usa Next.js en el puerto local 4181 y un servidor simulado en el 4182. La validación de correos, políticas y archivos con usuarios reales requiere un proyecto de prueba configurado.

## Despliegue

Usa un servicio compatible con Next.js en servidor, como Vercel o un contenedor Node. Define las variables de `.env.example` en el entorno y ejecuta `npm ci`, `npm run build` y `npm start`. En servicios con límites de solicitud inferiores a 21 MB, el límite del proveedor también aplica a las cargas. Para Docker se incluye un `Dockerfile` que escucha en el puerto 3000. Configura HTTPS, Auth y el origen real antes de abrir el acceso. Para el futuro dominio `portal.xdaw.cl`, configura DNS, certificados y las URLs de Auth cuando esté disponible.

## Mis clases

Consulta la [guía de activación manual y API de clases](docs/clases.md) para aplicar `supabase/007_classes.sql` después de 006.

## Reservas

Tras la migración 007 sigue la [guía de reservas y API pública](docs/reservas.md) para aplicar manualmente `supabase/008_reservations.sql`.
