# Fase 3A · Directorio público

## Activación

Después de 001, 002 y 003, aplica una sola vez `supabase/004_public_directory.sql` en el SQL Editor de Supabase. Prueba primero en un proyecto separado. Confirma la aplicación antes de fusionar. El UUID público se genera para perfiles existentes y nuevos, es distinto del de Auth y no rota al editar, suspender o volver a publicar. No se cambia el estado de publicación existente.

## Contrato de lectura

- `GET /api/directorio` devuelve un arreglo ordenado por nombre y UUID público. Sin resultados devuelve `[]`.
- `GET /api/directorio/{public_id}` devuelve el objeto individual. Usa el valor `public_id` de la lista, nunca un identificador interno.
- Un identificador inválido, inexistente o sin publicación disponible devuelve el mismo 404. Las fallas de servicio devuelven 503. Las respuestas usan `Cache-Control: no-store`. Consulta de nuevo al mostrar la lista o un perfil.
- Se conservan `name`, `city`, `region`, `specialties`, `bio`, `venue`, `photo` y `social`. Se agregan `public_id` y `socials` (hasta tres enlaces HTTPS, incluido el principal). Las cadenas opcionales pueden estar vacías. Trata el contenido como texto, nunca como HTML.
- No se proporcionan ID de Auth, teléfono, correo, roles, niveles, permisos ni licencias. La API ignora las credenciales del visitante. CORS permite leer desde `https://anymuzzops.github.io`, origen de la web enlazada por PortalXdaw. Un cambio de dominio requiere revisar ese origen en `app/api/directorio/directory.ts`. CORS no restringe a clientes fuera del navegador.

```js
const base = 'https://portal-xdaw.vercel.app/api/directorio'
const response = await fetch(base, { credentials: 'omit', cache: 'no-store' })
if (!response.ok) throw new Error('Directorio no disponible')
const perfiles = await response.json()
```

## Revisión

En Mi perfil, guarda los campos públicos y solicita publicación. En Administración → Directorio público, revisa la fotografía, el texto y los enlaces antes de aprobar. Solo aparecen instructores activos con estado Publicado. Un cambio público del instructor retira el perfil hasta la siguiente aprobación. Un cambio solo de teléfono no afecta a la publicación. Comprueba que tanto suspender como marcar Privado retiran el registro en la siguiente consulta.

Para probar SQL usa únicamente una base PostgreSQL local vacía y desechable. El archivo de preparación crea roles y esquemas simulados.

```sh
psql -X -v ON_ERROR_STOP=1 -d xdaw_pruebas -f tests/sql/isolated.sql -f supabase/001_portal.sql -f supabase/002_instructor_levels.sql -f supabase/003_individual_access.sql -f supabase/004_public_directory.sql -f tests/sql/directory.sql
```
