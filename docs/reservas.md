# Fase 4C · Reservas

## Activación

1. Verifica que 007 ya esté instalada y que el servidor disponga de la variable privada existente `SUPABASE_SECRET_KEY`. Nunca uses esa clave en la web pública.
2. Ejecuta una sola vez `supabase/008_reservations.sql` completo en el editor SQL de Supabase. El despliegue de Next.js no aplica migraciones. Antes de 008 no aparece el menú y la API no acepta solicitudes.
3. Recarga el portal. Abre **Reservas** o **Mis clases → Ver reservas** para una fecha concreta. El instructor gestiona solo sus clases. Administración puede supervisar y gestionar todas.
4. En **Gestionar reserva**, elige confirmar o cancelar y confirma la acción. El código identifica una solicitud, nunca autoriza consultar datos personales.

## Solicitud pública

Usa el `id` de la fecha devuelta por `GET /api/clases`. El `public_id` identifica al instructor. Envía JSON UTF-8 con un máximo de 4096 bytes a `POST /api/reservas`. El navegador puede consultar desde el propio portal o desde el origen autorizado del directorio. No envíes cookies ni claves.

```js
const response = await fetch('https://portal-xdaw.vercel.app/api/reservas', {
  method: 'POST',
  credentials: 'omit',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ class_id: clase.id, name: nombre, email: correo, participants: cantidad }),
})
const resultado = await response.json()
```

| HTTP | Resultado |
| --- | --- |
| 201 | `code` (UUID único) y `status` igual a `pending`. Mostrar al visitante que aún requiere confirmación. |
| 400 / 415 | Datos inválidos o tipo de contenido incorrecto. |
| 403 | Origen no autorizado. |
| 409 | Clase no disponible, cupos insuficientes o solicitud duplicada. |
| 429 | Límite alcanzado. Respetar `Retry-After`. |
| 503 | Servicio no disponible o migración pendiente. |

El nombre admite de 2 a 100 caracteres, el correo hasta 254 y la cantidad debe ser un entero positivo dentro de la disponibilidad. Solo se acepta una solicitud pendiente o confirmada por fecha y correo normalizado. El portal no verifica la propiedad del correo ni envía correos automáticos.

## Cupos y privacidad

- Se valida la publicación y disponibilidad al solicitar y al confirmar. Las clases iniciadas ya no admiten reservas. Una solicitud pendiente no garantiza cupos. Las confirmaciones se serializan por fecha dentro de PostgreSQL.
- Cancelar una reserva confirmada libera sus cupos una sola vez. Cancelar una clase cancela todas sus reservas. Antes de eliminarla hay que cancelar las solicitudes activas. La eliminación definitiva borra también sus reservas canceladas.
- La API no tiene lectura pública de reservas. RLS protege el historial privado. La clave del servidor solo se usa en el servidor. No registres el cuerpo de estas solicitudes en analítica.
- El límite compartido en Supabase es de 20 solicitudes válidas por IP y 5 por correo cada 10 minutos, incluidos intentos duplicados. Los contadores usan identificadores derivados con HMAC y se purgan progresivamente. Fuera de Vercel o sin una IP de confianza se comparte una cuota de origen.
- Esta fase no procesa pagos.
