# Acceso con usuario

1. Prueba primero en un proyecto Supabase separado con las migraciones 001 a 004. Verifica que esté disponible la variable existente `SUPABASE_SECRET_KEY` exclusivamente en el servidor del mismo proyecto. Auth mantiene el proveedor de correo y contraseña.
2. Ejecuta `supabase/005_usernames.sql` una sola vez. Cada perfil recibe un usuario único XD-… visible en Mi perfil y en Administración. El campo Usuario sigue admitiendo el correo original. La migración no cambia contraseñas, licencias, permisos ni estados.
3. En el SQL Editor abre `supabase/manual/assign_anymuzz.sql` y sustituye el marcador por el correo confirmado del administrador existente. El bloque exige una sola cuenta activa, administradora y con correo verificado. Si falla, revisa la identidad en Auth sin crear otra cuenta ni cambiar roles. No publiques la copia editada.
4. Si ya aplicaste 005 y vinculaste al principal, omite los pasos anteriores. Aplica una sola vez `supabase/006_admin_accounts.sql` y confirma antes de fusionar. La migración conserva la función de acceso existente y cualquier alias de ANYMUZZ. No cambies el nombre interno del principal.
5. En Administración → Administradores, solo el principal crea administradores secundarios o reinicia sus claves. Cada alta nueva utiliza un identificador técnico aleatorio bajo `login.xdaw.invalid`, sin buzón. Los secundarios gestionan instructores y no pueden promover cuentas, modificar a otros administradores ni reiniciar sus contraseñas. Cada titular puede cambiar la propia desde Mi perfil con una sesión verificada.
6. Para altas individuales verifica primero la titularidad del correo, que se marcará confirmado en Auth. Ingresa nombre, usuario, correo y nivel. Se admiten 3 a 32 caracteres ASCII, con letras, números y, después del primer carácter, punto, guion o guion bajo. Los usuarios se guardan en mayúsculas. Las altas requieren aprobación y asignación de permisos por separado. El CSV mantiene su flujo de recuperación y no contiene claves.
7. Entrega cada contraseña temporal por un canal privado y pulsa **Cerrar y ocultar**. Si se pierde, usa **Revisar → Reiniciar contraseña** y confirma. La temporal exige cambio y nuevo ingreso. No aparece en consultas posteriores. Las sesiones anteriores no pueden acceder al portal. Los enlaces firmados ya emitidos caducan en un máximo de dos minutos.
8. Verifica también en Supabase de prueba que el acceso directo a recursos quede bloqueado antes del cambio, que una contraseña anterior falle y que el usuario recupere solo sus permisos previos. Las pruebas locales usan Auth simulado y SQL aislado.

## Cuenta de KLAU

No vuelvas a crearla. Antes de 006, revisa en SQL Editor cuántas cuentas coinciden y qué perfil tiene cada una. No compartas los UUID fuera del equipo autorizado.

```sql
select u.id, p.username, p.role, p.status, p.must_change_password
from auth.users u left join public.profiles p on p.id=u.id
where p.username='KLAU' or u.raw_app_meta_data->>'xdaw_username'='KLAU';
```

Si el administrador ya existe con el perfil correcto, 006 lo conserva. La reparación exige un único UUID con los marcadores administrativos originales de Auth y un identificador técnico confirmado. Si el perfil provisional XD-… ya es administrador activo, conserva su UUID, rol y permisos y bloquea las sesiones anteriores. Si el perfil falta o es un instructor provisional pendiente sin permisos, exige además que no haya sesiones. La cuenta recuperada queda bloqueada hasta que el principal emita una clave nueva. Si aparecen duplicados, no hay coincidencias o los datos son incompatibles, verifica la identidad en Auth antes de continuar. No promociones una coincidencia por nombre.

Después del despliegue entra como principal en Administración → Administradores → KLAU → Revisar → Reiniciar contraseña. Entrega la temporal de forma privada. KLAU debe ingresar su usuario, pulsar Continuar, validar la temporal, elegir una contraseña personal y volver a iniciar sesión.

## Prueba SQL aislada

Solo en una base vacía desechable. Carga en orden `tests/sql/isolated.sql`, 001, 002, `tests/sql/before_individual.sql`, 003, 004, 005, `tests/sql/usernames.sql`, `tests/sql/before_admin_accounts.sql`, 006 y `tests/sql/admin_accounts.sql`. La prueba de permisos individuales usa su propia base con los tres perfiles originales.
