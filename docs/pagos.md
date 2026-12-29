# Pagos XDAW · Fase 4D

Solo sandbox, CLP enteros. No hay opción de producción. Las pasarelas se instalan desactivadas. Ningún pago modifica licencias, certificados ni permisos.

## Configuración

1. Ejecuta manualmente [014_payments.sql](../supabase/014_payments.sql) después de 013 en el editor SQL de Supabase. Los cobros se conservan como historial en payments. Los instructores activos solo pueden leer sus registros. La clave de servicio solo se usa del lado servidor para el checkout y la conciliación.
2. Conserva la configuración de Auth existente. Usa PORTAL_URL con el origen público HTTPS del portal, sin rutas, y SUPABASE_SECRET_KEY del mismo proyecto. Configura en el servidor únicamente las pasarelas que vayas a probar. Nunca uses claves reales ni el prefijo NEXT_PUBLIC para secretos.

| Proveedor | Variables de entorno | Retorno y confirmación |
| --- | --- | --- |
| Flow | FLOW_SANDBOX_API_KEY, FLOW_SANDBOX_SECRET_KEY | Sandbox Flow recibe /api/pagos/flow como confirmación y /api/pagos/retorno como retorno |
| Webpay Plus | WEBPAY_INTEGRATION_COMMERCE_CODE, WEBPAY_INTEGRATION_API_KEY | Transbank Integración devuelve a /api/pagos/webpay para commit o consulta de estado |
| Mercado Pago | MP_SANDBOX_ACCESS_TOKEN, MP_SANDBOX_COLLECTOR_ID, MP_SANDBOX_WEBHOOK_SECRET | Vendedor de prueba chileno. Configura eventos de pagos en Webhooks de prueba con la URL pública HTTPS terminada en /api/pagos/mercadopago y copia la firma secreta. Usa un comprador de prueba distinto |

3. Vuelve a desplegar tras configurar las variables. Las rutas de notificación deben ser públicas, sin protección de vista previa de Vercel. Solo se utilizan endpoints de integración o el sandbox_init_point de Mercado Pago. La disponibilidad del panel indica presencia de configuración, no validez de las credenciales.
4. En Administración → Pagos → Configurar pasarelas activa las necesarias y elige una predeterminada. Flow es la inicial. Crea un cobro con referencia única por instructor y obligación. Para renovaciones utiliza una referencia distinta por período. Puedes vincular una licencia o certificado existente del mismo instructor.
5. Con la cuenta del instructor abre Mis pagos, elige Pagar y usa exclusivamente los medios de prueba oficiales. Al retornar, actualiza el historial si la notificación aún no llegó. El PDF de prueba estará disponible en ambas vistas tras la confirmación. Comprueba también rechazos, reintentos y aislamiento entre instructores antes de cualquier ampliación.

## Operación

Reabrir un checkout reutiliza la misma orden y pasarela. Desactivar una pasarela bloquea nuevos inicios en el portal, pero no invalida enlaces externos ya emitidos. Mantén sus claves para recibir confirmaciones pendientes. Una preferencia externa puede admitir más de un intento. El portal acredita una sola operación por cobro. Una segunda aprobación distinta requiere conciliación en el proveedor.

Ante un cobro bloqueado en Preparando, En proceso o En revisión, coteja la orden en el proveedor y en Supabase (payments.order_ref, provider_order y transaction_id) antes de cualquier intervención. No generes otra referencia para el mismo cargo. No se automatizan reembolsos ni conciliación de órdenes abandonadas. No compartas token ni checkout_url.
