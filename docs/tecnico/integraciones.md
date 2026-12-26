---
tema: Integraciones externas (MercadoPago, imágenes en R2, Upstash, ubicación)
verificado: 2026-12-26
codigo:
  - src/modules/payments/
  - src/modules/billing/billing.gateway.ts
  - src/modules/billing/billing.service.ts
  - src/modules/billing/subscription-reconcile.service.ts
  - src/app/api/webhooks/mercadopago/route.ts
  - src/app/api/mp/
  - src/app/api/billing/invoices/route.ts
  - src/lib/mercadopago.ts
  - src/shared/env.ts
  - src/shared/storage/
  - src/shared/rate-limit/
  - src/shared/cache/slots-cache.ts
  - src/shared/jobs/workers/refresh-mp-tokens.worker.ts
  - src/shared/jobs/workers/reconcile-pending-payments.worker.ts
  - src/shared/jobs/workers/data-retention-cleanup.worker.ts
  - src/shared/images/
  - src/components/maps/
  - src/modules/geo/
  - scripts/launch-check.helpers.ts
  - scripts/probe-mp-webhook-signature.ts
  - scripts/probe-mp-permissions.ts
  - scripts/replay-mp-webhook.ts
---
# Integraciones externas

> Fuente de verdad sobre las integraciones con terceros (MercadoPago, Cloudflare R2, Upstash, ubicación). Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR.

## Qué es

TurnoGol cobra por MercadoPago, y es la única pasarela: no hay Stripe ni otra. Son **dos aplicaciones de MercadoPago**, una por cada circuito de plata. Este doc también cubre dónde se guardan las imágenes, qué hace Upstash y cómo se resuelve la ubicación de los complejos. Ningún valor secreto vive acá.

## Cómo funciona hoy

### Las dos aplicaciones de MercadoPago

MercadoPago pide una aplicación por cada solución que se integra, y TurnoGol decidió usar dos (src/modules/billing/billing.gateway.ts, src/modules/payments/mp-oauth.ts).

| | App A: Suscripciones | App B: Checkout Pro |
|---|---|---|
| Qué cobra | El plan de TurnoGol, a la cuenta de TurnoGol | La seña del jugador, a la cuenta del complejo |
| Credencial | Token master fijo en el entorno: `MP_TURNOGOL_ACCESS_TOKEN` | OAuth por complejo: `MP_CLIENT_ID` y `MP_CLIENT_SECRET`; cada complejo autoriza y TurnoGol guarda su token |
| Clave de firma de webhook | `MP_WEBHOOK_SECRET` | `MP_WEBHOOK_SECRET_CHECKOUT` |
| Quién la usa | Cobro SaaS y el worker `reconcile-subscriptions` | El OAuth y el worker `refresh-mp-tokens` (cada 4 horas) |

- `ENCRYPTION_KEY` (64 caracteres hex) cifra los tokens OAuth de cada complejo, guardados en `tenants.mp_access_token` y `tenants.mp_refresh_token`. Esos tokens nunca se loguean ni se devuelven (src/shared/env.ts).
- Las dos apps notifican al **mismo buzón**: `POST /api/webhooks/mercadopago`. Como MercadoPago genera una clave de firma por aplicación, `webhook-auth.ts` acepta las dos y le alcanza con que una dé match (src/modules/payments/webhook-auth.ts).
- Con un webhook rechazado con 401 el pago queda hecho en MercadoPago y la reserva sigue en `pending_payment` hasta que la reconciliación la rescata. Se ve en el historial de webhooks del panel de MercadoPago y, si el aviso tiene forma de MercadoPago, llega un mail a los superadmins (ver "Firma rechazada").

### Variables de entorno

- `MP_CLIENT_ID` y `MP_CLIENT_SECRET`: siempre obligatorias (src/shared/env.ts).
- `MP_WEBHOOK_SECRET`: obligatoria (mínimo 16 caracteres) solo en producción.
- `MP_WEBHOOK_SECRET_CHECKOUT` y `MP_TURNOGOL_ACCESS_TOKEN`: **no** se exigen al arrancar, a propósito, para que un deploy que le gana a la carga de la variable no tire toda la app. Las exige `launch-check` (scripts/launch-check.helpers.ts, `REQUIRED_ENV`).
- La validación corre en el runtime web, por eso los workers (Railway) necesitan las credenciales por su cuenta. En qué servicio vive cada variable es configuración de infraestructura y no se verifica desde el repo.

### Token OAuth de cada complejo

- Dura **180 días** (medido en producción). El worker lo renueva cada 4 horas igual, porque es barato y mantiene circulando el `refresh_token`, que está atado al par (aplicación, vendedor) (src/shared/jobs/workers/refresh-mp-tokens.worker.ts).
- El cron toma un turno por complejo (fila `mp-refresh:<tenant>` en `ops_alerts`, vence a los 5 minutos) y llama a MercadoPago sin transacción ni candado de base abiertos. Guarda el par nuevo solo si el refresh token sigue siendo el que usó, así no pisa una reconexión o desconexión hecha en el medio (src/modules/payments/mp-oauth.ts).
- La revocación del permiso se detecta de tres formas: el aviso `application.deauthorized` de MercadoPago, un refresh que falla con `invalid_grant` / `unauthorized_client`, o el cron de 4 horas. Se guarda en `tenants.mp_disconnected_at` (src/modules/payments/mp-connection.service.ts).
- El aviso `deauthorized` llega por el canal global, sin `?tenant=`; el route handler lo atiende antes de exigir tenant. El handler no actúa y loguea error si `user_id` difiere de `data.id` (src/app/api/webhooks/mercadopago/route.ts).
- Se "rota" reconectando el complejo desde su configuración.

### Cómo llega y se procesa un webhook

- **Firma** (src/modules/payments/webhook-auth.ts): el manifest usa el `id` en minúsculas. Se valida la antigüedad del `ts` con ventana de 6 horas y **falla abierto**: un `ts` ilegible o en el futuro pasa, y uno menor a 1e12 se interpreta como segundos. Un rechazo por vieja se loguea con `logger.error`; si aparece, la ventana está corta y hay que ensancharla.
- **Firma rechazada**: si el aviso tiene la forma de uno de MercadoPago y no valida, además del 401 sale un mail a los superadmins, como mucho uno por hora (canal `ops_alerts`). Cubre la clave mal cargada o faltante (src/app/api/webhooks/mercadopago/route.ts).
- **Tipo de evento**: los que se procesan son `payment` (señas), `subscription_preapproval` y `subscription_authorized_payment` (suscripciones), y `application.deauthorized` / `application.authorized` (desvinculación). No existen `subscription.created`, `payment.approved` ni `payment.rejected` como tipos (src/app/api/webhooks/mercadopago/route.ts).
- **Cuál es el tenant**: la `notification_url` de cada preferencia lleva `?tenant=<uuid>` (y la de un pago a la cuenta master, además `&source=saas`). MercadoPago no guarda la `notification_url` de un preapproval: los avisos de suscripción, incluido el cobro que llega como `payment`, entran sin tenant y se le pregunta a MercadoPago de quién son por el `external_reference`. La desvinculación se resuelve por la cuenta firmada. El route handler encola `process-mp-webhook` y el handler opera con `withTenantContext` (src/app/api/webhooks/mercadopago/route.ts, src/modules/payments/mp-webhook.handler.ts).
- **Pago master o del complejo**: un `payment` puede ser de la cuenta master o de la del complejo y el tipo de evento no alcanza para distinguirlos. El discriminador es `source=saas` en la `notification_url` (también se considera SaaS si MercadoPago resuelve el complejo por la suscripción) (src/modules/billing/billing.service.ts).
- **Idempotencia**: tabla `processed_webhooks` (`mp_event_id` UNIQUE, `INSERT ... ON CONFLICT DO NOTHING`). Si el handler falla, el rollback revierte el registro y MercadoPago o pg-boss reintentan. Las filas se purgan a los **30 días** (src/shared/jobs/workers/data-retention-cleanup.worker.ts).
- **Respaldo si el webhook no llega**: `reconcile-pending-payments` corre cada 5 minutos y consulta a MercadoPago (`searchPaymentsByReference`), y el vencimiento del hold consulta antes de expirar la reserva. No hace falta ningún polling manual (src/shared/jobs/workers/reconcile-pending-payments.worker.ts, src/modules/payments/mp-reconcile.service.ts).
- **Si el cliente dice que pagó y la reserva sigue pendiente**: revisar `processed_webhooks`, las alertas de Sentry sobre `mp-webhook.handler.ts` y los jobs fallidos de la cola `process-mp-webhook` en `pgboss_v12.job`.

### Llamadas salientes a MercadoPago

- Toda llamada pasa por `withCircuitBreaker` (src/modules/payments/mp-breaker.gateway.ts). Es un breaker **en memoria por proceso**, con clave `tenant:<id>` para señas y `saas-master` para el cobro del plan. Abre tras 3 fallos consecutivos y queda abierto 60 segundos (src/modules/payments/mp-circuit-breaker.ts). Cortar un link de seña (`expirePreference`) respeta un circuito abierto pero su fallo no lo abre. No se bypassea con `fetch` directo.
- `CircuitOpenError` es transitorio: la reserva no se auto-confirma sin seña; el jugador la deja expirar por el barrido o reintenta con `retryDepositPaymentAction`.
- Timeout de 8 segundos en las consultas a MercadoPago (`MP_GET_TIMEOUT_MS`, src/modules/payments/mp-gateway.implementation.ts).
- SDK `mercadopago` 3.7.0 (versión exacta), con `maxRetries: 1` y reintento solo ante 500, 502, 503 y 504 (o corte de red), para no estirar el camino del webhook. Los errores llegan como `MercadoPagoError` (con `causes`) o `MPConnectionError` (status 0) y se describen con `describeMpError` (src/lib/mercadopago.ts, src/modules/payments/mp-token-refresh.ts).
- El gateway propio solo crea, cancela, consulta y cambia el monto de un preapproval (además crea las preferencias de seña y del pago único de Plus, y adelanta el vencimiento de las de seña). No pausa ni cambia la fecha de cobro, aunque MercadoPago sí lo permite (src/modules/payments/mp-breaker.gateway.ts).
- `updatePreapprovalAmount` hace un GET antes del PUT y reenvía `frequency`, `frequency_type`, `currency_id`, `start_date` y `end_date`, porque el update de MercadoPago **reemplaza el objeto `auto_recurring` entero** (mandar solo el monto borra `start_date` y adelanta el primer cobro a hoy). Aborta con `MpGatewayError` si el GET no trae `frequency`, y si el preapproval está `pending` con `start_date` ya pasado no hace nada (nadie lo autorizó; `subscribe()` arma uno nuevo).
- En un pago de suscripción, el id del preapproval viene en `point_of_interaction.transaction_data.subscription_id` (el SDK no lo tipa; se lee con un cast acotado). El `init_point` de un preapproval trae `&activation=true`, que da 404: el gateway lo saca.
- **Strings con dos L**: la API de MercadoPago usa `cancelled`. Está en `mp-gateway.implementation.ts`, `payment.types.ts`, `subscription-reconcile.service.ts`, `billing.service.ts` y `mp-webhook.handler.ts`. No se "corrigen"; lo propio de TurnoGol es `canceled` con una L.

### Plan SaaS: historial de cobros

- Las suscripciones y el historial de cobros se leen **en vivo** de MercadoPago, sin tabla local: `GET /api/billing/invoices` usa `listInvoices` y `searchPaymentsByReference(tenantId)` (el `external_reference` es el `tenantId`), más el pago único de Plus en un anual, que cuelga de otra referencia (src/app/api/billing/invoices/route.ts, src/modules/billing/billing.service.ts).
- La búsqueda recorre todas las páginas (50 por pedido, tope de 20 páginas; sin `limit` / `offset` MercadoPago devuelve 30) (src/modules/payments/mp-gateway.implementation.ts).
- **Cobro de un débito que ya no es el vigente** (checkout viejo pagado, o pago en vuelo tras una baja): no reactiva el plan y el worker cancela ese preapproval antes de abrir la transacción que registra el cobro; si MercadoPago falla, el aviso no queda registrado y se reintenta (`cancelOrphanPreapproval`, src/modules/billing/dunning.service.ts).

### Seña pagada dos veces

Con la primera seña (aprobada por MercadoPago o confirmada a mano) se vencen las preferencias todavía vivas de la reserva (`expireDepositLinks`, src/modules/payments/payment.service.ts). Si la seña se anotó a mano y después entra un pago online, no se anota deuda ni se le escribe al jugador: el complejo recibe un mail para revisar y, si cobró dos veces, devuelve desde su MercadoPago. Si entra un segundo pago online, se anota la devolución y se avisa por mail al complejo y al jugador; al invitado del bot, por WhatsApp dentro de las 24 h de su último mensaje, y si no, el mail al complejo pide avisarle. La devolución la hace el complejo.

### Devoluciones de seña

- TurnoGol **no reembolsa por la API de MercadoPago**. `PaymentGateway` no tiene método de reembolso (src/modules/payments/mp-gateway.ts).
- La devolución la hace el complejo a mano, fuera del sistema. El sistema solo la registra y la lista en `/caja/cuentas` (src/modules/payments/refund.service.ts). No hay reembolso automático.
- La comisión de Checkout Pro se verifica en la web de MercadoPago, con fuente y fecha, antes de publicarla en cualquier texto (dato externo).

### Modo mock (fuera de producción)

- `MP_MOCK_MODE=1` activa un MercadoPago simulado; solo funciona fuera de producción (`NODE_ENV` distinto de `production`, o un preview de Vercel) (src/shared/runtime-env.ts). Las capturas de staging no prueban pagos reales.
- El mock usa el monto de seña de la reserva (`bookings.deposit_amount`) (src/modules/payments/mock-mp.ts, src/app/mock-mp/checkout/actions.ts).
- Los fixtures de `tests/fixtures/mercadopago` son payloads sintéticos con la forma de `webhookPayloadSchema`, no webhooks reales capturados. Sirven de entrada a `scripts/replay-mp-webhook.ts`, que rechaza producción por diseño.

### Verificar credenciales sin mover plata

- `pnpm launch:check --probe-only` (con `LAUNCH_CHECK_ENV_FILE` apuntando al entorno a revisar): sonda de Checkout Pro (un intercambio OAuth deliberadamente inválido: un 400 es lo esperado) y sonda del token master (`GET /users/me`). Hay que **comparar el id de cuenta que imprime con el de la cuenta master**: un token de la cuenta de un complejo autentica igual de bien y cobraría a la cuenta equivocada.
- `scripts/probe-mp-webhook-signature.ts <tenantId>`: una corrida por cada clave de firma. Un 200 en una no dice nada de la otra: las dos tienen que dar 200.
- `scripts/probe-mp-permissions.ts <slug-del-complejo>`: qué permisos tiene el token de ese complejo. Se cree la respuesta de la API, no el string `scope`.
- El historial de webhooks del panel de MercadoPago, mirado en **las dos** aplicaciones, tiene que mostrar 200.
- Los códigos HTTP esperados de cada sonda no se contrastaron línea por línea con el código.
- Probar con plata real requiere un ensayo por app: una seña mínima por Checkout Pro (hecha **después** de reconectar el complejo a App B) y el plan interno mínimo por Suscripciones.

### Rotar credenciales (procedimiento operativo, depende de MercadoPago, Vercel y Railway)

1. Antes de tocar nada, guardar el valor viejo en el gestor de contraseñas (varias rotaciones son de ida) y elegir un horario tranquilo: hay una ventana en la que los avisos se rechazan. Verificar leyendo, no asumiendo: Vercel no devuelve valores marcados Sensitive; la confirmación real es la sonda.
2. **Clave de firma de webhook**: la vieja muere en el acto al restablecerla. Se deja lista la variable, se restablece en el panel de la app que corresponda, se pega en Vercel (Production y Preview), se redeploya y se verifica con la sonda de firma. Lo que se rechace en la ventana lo reintenta MercadoPago y lo levanta la reconciliación.
3. **`MP_CLIENT_SECRET`**: se cambia en Vercel **y** en Railway en la misma sentada (Railway no valida al arrancar, olvidarlo es silencioso). Un OAuth a mitad de camino falla con `mp_invalid_state`: el `state` se firma con ese secret y vive 10 minutos; se reintenta y listo. Los tokens ya emitidos siguen sirviendo (inferido); lo que necesita el secret nuevo es renovarlos.
4. **`MP_TURNOGOL_ACCESS_TOKEN`**: va solo, sin mezclarlo con otra rotación, y también en los dos servicios (el worker `reconcile-subscriptions` lo usa). Verificar el id de cuenta que imprime la sonda. Las suscripciones ya creadas siguen debitando (inferido): el preapproval pertenece a la cuenta, no al token.
5. **`ENCRYPTION_KEY`**: **no se rota sin plan de migración**. Cambiarla sin descifrar y recifrar deja ilegibles los tokens de todos los complejos, y el síntoma parece tres bugs distintos (los cobros de seña fallan por tres caminos). Pasó en agosto de 2026.
6. Cierre: variable en Vercel (Production y Preview) y en Railway si corresponde, redeploy hecho, `launch:check --probe-only` en verde, sonda de firma en 200 para las dos claves, historial de webhooks en 200 en las dos apps y una operación real mínima por el circuito que se tocó.

### Comportamientos de MercadoPago medidos por el equipo (dependen del proveedor)

- Los eventos de suscripción traen en `data.id` un hash de 32 caracteres hex, no un número.
- MercadoPago completa `auto_recurring.start_date` con la fecha de creación aunque no se mande.
- Cancelar un preapproval, aunque esté `pending` y nunca se haya pagado, manda mail al pagador y al cobrador.
- El consentimiento OAuth se guarda por par (usuario, aplicación): desvincular y volver a vincular no vuelve a pedir autorización ni amplía permisos. Agregar `scope=write` a la URL de autorización no habilita reembolsar; mandan los scopes granulares `urn:mp:online:*` derivados del producto de la app (documentado en src/app/api/mp/callback/route.ts).
- Configuración de App B en el panel de MercadoPago: aplicación "TurnoGol Cobros" (Pagos online, Checkout Pro, sin plataforma e-commerce); sus webhooks apuntan a `https://turnogol.app/api/webhooks/mercadopago` sin query string (TurnoGol agrega `?tenant=` en cada preferencia), con solo el evento Pagos; MercadoPago rechaza `http://localhost` como redirect OAuth y solo acepta `https://turnogol.app/api/mp/callback` exacta.
- La idempotencia se verificó con tráfico real (8 avisos repetidos de tres recursos produjeron un solo cambio de estado). El panel de MercadoPago no ofrece reenviar un aviso a mano.
- El 2026-10-30 se corrió un smoke test contra el sandbox real con el SDK 3.6.1 (9 de 9 operaciones OK, incluido `updatePreapprovalAmount` conservando `start_date`). No hay artefacto en el repo.
- Sin verificar contra MercadoPago real: el código exacto que devuelve el refresh tras desvincular, y si `data.id` coincide con `user_id` en `application.deauthorized`. Hoy lo cubren tests con el contrato documentado.

### Imágenes: Cloudflare R2

- Logo, portada, fotos de cancha y la foto del jugador en RIVAL se guardan en **Cloudflare R2** (SDK `@aws-sdk/client-s3`), no en Supabase Storage (src/shared/storage/r2.ts).
- El server recomprime a WebP lo que se sube del complejo, de las canchas y la foto de RIVAL (que usa la medida del logo), y descarta la metadata (EXIF, con la ubicación). Medidas: logo 1:1 (hasta 512 px de ancho), portada 16:9 (1600), cancha 4:3 (1280). El selector acepta PNG, JPG y WebP (src/shared/images/, src/components/ui/image-uploader.tsx).
- En producción son obligatorias `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` y `R2_PUBLIC_BASE_URL` (src/shared/env.ts). Sin ellas, la Server Action responde "Storage no configurado en este entorno" (`isR2Configured()` en false).
- Logo y portada del complejo: se suben desde `/settings/perfil` con `setTenantImageAction` (solo admin), con key `${tenantId}/logo-<uuid>.webp` o `cover-<uuid>.webp`, máximo 2 MB, borrando la imagen previa del mismo tenant y haciendo `revalidatePath` de `/settings/perfil` y de `/<slug>` (src/app/(admin)/settings/perfil/actions.ts).
- Las fotos de cancha se suben desde `canchas/actions.ts`, que importa `r2` de forma dinámica a propósito para cargar el SDK pesado solo cuando hace falta (src/app/(admin)/canchas/actions.ts).
- La subida se probó de punta a punta el 2026-08-30 (logo visible en el portal). La feature de fotos de cancha estuvo rota por una resolución incompatible de `@aws-sdk/checksums` (arreglada el 2026-07-26; la prueba real de subida de fotos de cancha quedó pendiente).

### Upstash Redis

- Se usa para el rate limit (`@upstash/ratelimit`, con `failMode` abierto o cerrado según la política) y para el caché de disponibilidad de turnos y la búsqueda cross-tenant, con TTL de 30 segundos (`AVAIL_SEARCH_TTL_SECONDS`) (src/shared/rate-limit/apply.ts, src/shared/cache/slots-cache.ts).
- Criterio de QA: 31 requests rápidos a un endpoint público tienen que dar 429.

### Ubicación

- Se resuelve en capas en `src/modules/geo/`: dataset propio de localidades (`data/localities.json`, regenerado con `scripts/geo/build-localities.ts`), OpenStreetMap vía Photon (`photon.komoot.io`, solo desde el servidor) y Georef. Siempre hay salida manual (carga a mano).
- Las consultas pasan por `/api/public/geo/{localidades,direcciones,reverse}` con rate limit, porque el CSP (`connect-src`) no deja que el navegador hable con terceros (next.config.ts).
- Timeouts: Photon 3,5 s, Georef 5 s; si fallan, degrada a carga manual (`degraded: true`).
- El mapa es Leaflet 1.9.4 y react-leaflet 5 (pines, popups y gestos). El fondo lo pinta MapLibre GL 6 con el estilo `liberty` de OpenFreeMap (`tiles.openfreemap.org`), a través de `@maplibre/maplibre-gl-leaflet`, en un solo componente para los dos mapas (src/components/maps/BaseMapLayer.tsx). El worker de MapLibre se publica desde nuestro dominio con `setWorkerUrl` (sin eso Turbopack no lo emite y el mapa no arranca).
- Si OpenFreeMap no carga, o el equipo no tiene WebGL2, el fondo cae solo a los tiles de OpenStreetMap (`tile.openstreetmap.org`). En Storybook se fuerza ese respaldo y los tiles se reemplazan por uno en blanco (`.storybook/decorators/with-offline-tiles.tsx`).
- "Usar mi ubicación" en CABA devuelve el barrio: OpenStreetMap contesta la ciudad entera ("Buenos Aires") y Georef solo la comuna, así que se toma el barrio del dataset más cercano dentro de esa comuna (aproximado en el borde entre dos barrios).
- Georef (externo) ignora el parámetro `localidad=` (devuelve 200 sin filtrar), no cubre todo (Jáuregui no figura) y trae datos sucios (guion blando U+00AD); `georef.client.ts` y `normalize.ts` lo manejan.

## Por qué

- **Dos apps de MercadoPago** (2026-08-22): MercadoPago deriva los permisos del producto de la aplicación y pide una por solución. Cada circuito de plata tiene su aplicación y su clave de firma.
- **Sin reembolso por API** (2026-12-03): el permiso `payments:refunds` solo funcionó con la cuenta dueña de las dos apps; con la cuenta de cualquier complejo real da 403. Resuelto: el complejo devuelve a mano y el sistema registra. No perseguir un token con permiso.
- **Sin servicios de mapas nuevos** (2026-12-10): se descartaron Google Maps Platform y Mapbox (los términos de Google no dejan usar sus resultados sobre un mapa no-Google, piden cuenta con pago adelantado y no dejan guardar coordenadas más de 30 días, y ambos cobran) y TomTom (cuenta gratis solo para evaluación). Georef y OpenStreetMap siguen como buscadores opcionales; Google Maps queda para más adelante (decisión del 2026-12-10).
- **Fondo del mapa en OpenFreeMap** (2026-12-19): la política de los servidores de tiles de OpenStreetMap avisa que a un servicio comercial le pueden cortar el acceso en cualquier momento y sin aviso, y la dirección con subdominios (`{s}.tile…`) que se usaba puede darse de baja. OpenFreeMap permite uso comercial, sin cuenta, sin clave y sin límite de vistas, pero no garantiza el servicio: por eso los tiles de OSM quedan de respaldo. No contradice la decisión del 2026-12-10: aquella descartó servicios pagos o con cuenta.
- **Imágenes en R2** y no en Supabase Storage: es lo que está en el código hoy.

## Lo que ya no es así

- El gate del runbook de migración a dos apps (exigir que el scope traiga `urn:mp:online:payments:refunds`, o revertir credenciales a las de App A) ya no aplica desde 2026-12-03: TurnoGol dejó de reembolsar por API.
- El hallazgo de junio de un gateway con `access_token` fijo y sin refresh ante 401 está resuelto: el gateway usa `withRefresh` y el OAuth renueva tokens cada 4 horas.
- Hasta el 2026-12-19 el mapa pedía las imágenes directo a `{s}.tile.openstreetmap.org`; hoy esos tiles son solo el respaldo, sin subdominios.
- Hasta el 2026-12-19, "Usar mi ubicación" devolvía "Buenos Aires" en casi toda la Capital, porque se le creía a OpenStreetMap. Las zonas ya guardadas así en el celular del jugador quedan hasta que elija otra.
- Google Places (Autocomplete y Place Details) se planeó en julio de 2026 para el alta del complejo y nunca se integró; la ubicación usa dataset propio, Photon y Georef.
- "El token OAuth expira a las ~6 horas" era un error de la doc vieja: son 180 días.
- Los webhooks no se resuelven con rol de servicio buscando por `payments.mp_payment_id`: se usa el tenant de la `notification_url`.
- `GET /api/billing/invoices` ya existe (la doc vieja lo daba por sin implementar) y no usa `/authorized_payments/search`.
- Las filas de `processed_webhooks` se purgan a los 30 días, no a los 90 que se habían recomendado.
- Ya no hace falta polling manual a las 24 horas para señas sin webhook: lo hace `reconcile-pending-payments` cada 5 minutos.
- "La búsqueda de cobros no pagina": pagina desde el 2026-12-23.
- La premisa "MercadoPago no tiene pausa de suscripción" era incorrecta: MercadoPago sí pausa (PUT con status `paused`) y cambia el día de cobro; lo que pasa es que el gateway propio no lo implementa.

## No decidido

- **Referidos con método A**: queda condicionado a una medición en el sandbox de MercadoPago (devolución total y parcial de un cobro de suscripción) antes de aprobar el primer premio. Lo que el sandbox no muestre se confirma con el primer premio real (decisión del 2026-10-22). No hay código asociado.
