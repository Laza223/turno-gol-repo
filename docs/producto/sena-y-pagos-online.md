---
tema: Seña y pagos online (MercadoPago)
verificado: 2026-12-26
codigo:
  - src/modules/payments
  - src/modules/bookings/booking.cancellation.ts
  - src/modules/bookings/booking.checkout.ts
  - src/modules/bookings/booking.expiry.ts
  - src/modules/bookings/booking.whatsapp.ts
  - src/modules/tenants/tenant.service.ts
  - src/app/api/webhooks/mercadopago
  - src/app/api/mp
  - src/app/(admin)/settings/reservas
  - src/app/(admin)/settings/facturacion/actions.ts
  - src/app/(admin)/caja/cuentas
  - src/app/(admin)/caja/devoluciones
  - src/app/(public)/[slug]/reservar
  - src/lib/booking/hold.ts
  - src/shared/jobs/definitions.ts
  - src/shared/jobs/workers
  - src/components/booking/PaymentStatusWatcher.tsx
---
# Seña y pagos online (MercadoPago)

> Fuente de verdad sobre la seña y los pagos online. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR.

## Qué es
El complejo puede pedir una seña para confirmar la reserva online. El jugador la paga por MercadoPago y la plata va directo a la cuenta de MercadoPago del complejo; TurnoGol no la toca. La seña es opcional y viene apagada. Si el jugador no paga en pocos minutos, el turno se libera solo. Si hay que devolver una seña, la devolución la hace el complejo y TurnoGol solo la registra y se la recuerda.

## Cómo funciona hoy

### Pasarela y medios de cobro
- MercadoPago es la única pasarela. No hay Stripe ni otra (src/modules/payments/mp-gateway.implementation.ts).
- Medios de una reserva: online solo MercadoPago (con seña); manuales, efectivo y transferencia (los registra el staff, o los elige el jugador cuando no hay seña). El enum `payment_method` tiene `cash`, `transfer`, `mercadopago`, `other` (src/shared/db/schema/enums.ts). Un complejo nuevo acepta efectivo y transferencia (src/modules/tenants/tenant.service.ts).
- Con seña, el único camino de pago es MercadoPago (sin selector de método); el botón dice "Pagar seña · $<monto>" (o "Pagar seña" a secas si el complejo no muestra sus precios).

### Dos aplicaciones de MercadoPago, una por circuito de plata
- **Suscripciones**: cobra el plan SaaS a la cuenta de TurnoGol con un token master fijo del entorno (`MP_TURNOGOL_ACCESS_TOKEN`). Hoy ese gateway master también atiende los pagos con `source=saas` (el cobro de la suscripción cuando MercadoPago lo avisa como `payment`, el pago único del bot Plus anual y referencias `saas-upgrade:` de preferencias viejas), no solo los eventos `subscription_*`.
- **Checkout Pro**: OAuth por complejo; cobra la seña a la cuenta del complejo (`MP_CLIENT_ID` / `MP_CLIENT_SECRET`, que son las credenciales de Checkout Pro, no las de Suscripciones).
- No existen `MP_ACCESS_TOKEN` ni `MP_PUBLIC_KEY`: el token que cobra la seña vive por complejo (`tenants.mp_access_token` / `mp_refresh_token`).
- El webhook de la suscripción SaaS usa el token master, verifica que `externalReference` sea igual al `tenantId` antes de mutar, y el guard `TenantMpNotConnectedError` solo aplica a la rama de la seña (src/modules/payments/mp-webhook.handler.ts).

### Vinculación de MercadoPago del complejo (OAuth)
- Solo el rol admin (dueño). `oauth-start` y `callback` revalidan que sea staff admin del mismo complejo (si no, `/dashboard?error=mp_forbidden`). El `state` va firmado con HMAC (`MP_CLIENT_SECRET`) y vence a los 10 minutos. El code se canjea en `api.mercadopago.com/oauth/token`; la redirect URI exacta es `<APP_URL>/api/mp/callback` (src/app/api/mp/oauth-start, src/app/api/mp/callback).
- Los tokens se guardan cifrados (`ENCRYPTION_KEY`) con `mp_connected_at` y nunca se loguean. `tenants.mp_user_id` tiene índice único parcial (`uq_tenants_mp_user_id`, migración 069): una cuenta de MercadoPago cobra para un solo complejo.
- Ya no hay wizard, pero el callback conserva una rama de compatibilidad: si el complejo todavía no terminó el onboarding al conectar MP, se activa `requires_deposit=true`, se completa el onboarding y se redirige a `/onboarding/listo`. Una reconexión con onboarding terminado no toca `requires_deposit` y vuelve a `/settings/reservas#mercado-pago`.
- Refresh de tokens: cron cada 4 horas (`0 */4 * * *`, src/shared/jobs/workers/refresh-mp-tokens.worker.ts) y refresh-on-401. `refreshTenantMpToken` usa compare-and-set (el UPDATE solo pisa la fila si el refresh token sigue siendo el usado), la llamada a MP queda fuera de toda transacción y cero filas afectadas falla explícito (logger + Sentry). Un refresh que anda cura la marca de desconexión (src/modules/payments/mp-oauth.ts).
- Desconexión: ante `application.deauthorized` no se borran columnas, se marca `tenants.mp_disconnected_at` (migración 100) y los tokens quedan, porque marcar es reversible y borrar no. El evento es solo el gatillo: dispara un refresh y solo `invalid_grant` / `unauthorized_client` (`MpGrantRevokedError`) marcan la desconexión; un 5xx o timeout tira para que pg-boss reintente.
- El cron no marca a nadie si el `invalid_grant` es masivo (3 complejos o más y más de la mitad del barrido, sin contar los ya marcados): lo manda a Sentry, porque huele a credenciales de la aplicación y no a dueños que revocaron.
- El dueño también puede desconectar la cuenta a mano: borra los tokens y apaga `requires_deposit` en el mismo cambio; el porcentaje queda guardado (`disconnectMercadoPago`, src/modules/tenants/tenant.service.ts; acción en src/app/(admin)/settings/facturacion/actions.ts).
- La comisión de MercadoPago la asume el complejo.

### Webhook (`POST /api/webhooks/mercadopago`)
- Las dos aplicaciones notifican al mismo buzón. Hay que configurarlo en ambas (Developers > Webhooks) con la URL `https://<dominio>/api/webhooks/mercadopago`; el `?tenant=<uuid>` lo agrega el código como `notification_url` por operación. Las suscripciones no llevan `?tenant=` (MP no guarda `notification_url` en un preapproval): el complejo se resuelve preguntándole a MP por el `external_reference`. El alta en el panel de MP es externa al código.
- Firma: HMAC SHA-256 del header `x-signature` contra el manifest `id:{data.id};request-id:{x-request-id};ts:{ts}`, con `data.id` en minúsculas y comparación timing-safe. Se valida contra DOS claves, una por aplicación (`MP_WEBHOOK_SECRET` de Suscripciones y `MP_WEBHOOK_SECRET_CHECKOUT` de Checkout Pro); alcanza con que una dé match. También se rechaza si el `ts` del manifiesto es muy viejo (src/modules/payments/webhook-auth.ts).
- `MP_WEBHOOK_SECRET_CHECKOUT` es opcional en el schema del entorno a propósito (un deploy no cae si falta), pero `launch:check` la exige. Sin ninguna clave en producción todo webhook responde 401; sin la de Checkout Pro los avisos de seña se rechazan con 401 (pago hecho y reserva en `pending_payment`) y el fallo se ve en el panel de MP, en un log de error y en el mail a los superadmins (más abajo).
- Tipos que procesa: `payment` (seña, o pago único SaaS del alta anual de Plus), `subscription_authorized_payment`, `subscription_preapproval` y el aviso `mp-connect` (vinculación). Cualquier otro tipo responde 200 `ignored`. La rama `mp-connect` corre después de validar la firma, no lleva `?tenant=`, y el `user_id` del body (que la firma no cubre) solo se usa para cotejar contra la cuenta resuelta.
- NO responde siempre 200: firma o payload inválido = 401/400; falla al resolver el complejo o al encolar = 500 (para que MP reintente); 200 solo cuando se acepta o se ignora a propósito. Encola el job `process-mp-webhook` en pg-boss. El body trae solo el id del evento y `data.id`: el estado se resuelve llamando a `getPaymentStatus`. La idempotencia no se chequea en la ruta sino en el job (src/app/api/webhooks/mercadopago/route.ts). Si un aviso con forma de MercadoPago no pasa la firma, además del 401 sale un mail a los superadmins, como mucho uno por hora.
- Reconciliación: si el webhook nunca llega, el worker `reconcile-pending-payments` (cada 5 minutos) busca el pago en MercadoPago, también en las reservas que expiraron en las últimas 24 h, y el job de vencimiento del hold consulta a MercadoPago antes de expirar (src/modules/payments/mp-reconcile.service.ts, src/modules/bookings/booking.expiry.ts). Hay un circuit breaker de MP (src/modules/payments/mp-circuit-breaker.ts).
- Que MP reintente webhooks hasta 24 h es un dato del proveedor, no de TurnoGol.

### Procesamiento del pago (job)
- `processed_webhooks` (`mp_event_id` UNIQUE) da la idempotencia (src/shared/db/schema/processed-webhooks.ts).
- `approved`: la reserva pasa de `pending_payment` a `confirmed` con `deposit_status = paid` (`transitionFromPendingPayment`, atómica), se upsertea la fila en `payments` y se encola `booking_confirmed`. Si el monto de MP es menor a `deposit_amount`, igual confirma pero deja audit `payment.amount_discrepancy`.
- `rejected` (o `cancelled`): solo registra `payments.status='rejected'`; la reserva sigue en `pending_payment` hasta que expira el hold (no transiciona a canceled).
- `in_process`: solo se registra, no confirma ni extiende el hold.
- Tabla `payments`: `mp_payment_id` UNIQUE (idempotencia); el monto es siempre positivo en centavos de ARS (`chk_payment_amount_positive`); una devolución es una fila nueva de tipo `refund` (no se toca el pago original; es invariante de aplicación, no trigger); `booking_id` es NULL en un pago de suscripción SaaS (src/shared/db/schema/payments.ts).
- Enums: `payment_type` = deposit, full_payment, refund, penalty. `payment_status` = pending, in_process, approved, rejected, refunded, canceled. `deposit_status` = not_required, pending, paid, refunded, captured. `refunded` significa "corresponde devolución" (la plata la devuelve el complejo; quien dice si volvió es `payments.status`); `captured` es seña retenida por el complejo (no reembolsable).
- Montos a MP: solo con `centsToPesos` / `pesosToCents` (src/modules/payments/money.ts); nunca `amount*100` ni `/100` suelto. Todo monto propio es entero en centavos de ARS (en pantalla, pesos: ej. $8.400 = 840000 en la base).

### Configuración de la seña (Configuración > Reservas)
- Solo admin (`requireAdminStaffAction`) (src/app/(admin)/settings/reservas/actions.ts).
- Defaults de un complejo nuevo: `requires_deposit=false`, `deposit_percentage=30`, `cancellation_policy {hours_before: 12, penalty_type: 'deposit'}`, `accepts_cash`, `accepts_transfer`, `accepts_mercadopago` y `allow_online_booking` en true, `booking_advance_days=6` (src/modules/tenants/tenant.service.ts, src/shared/constants.ts). La seña viene apagada porque un complejo nuevo no tiene MP conectado (decisión 2026-08-18, migración 077).
- La seña es opcional por complejo, un solo porcentaje por complejo (no por cancha). Atajos 30%, 50%, 100% u Otro: entero de 10 a 100, validado solo con `requires_deposit` activo. "Sin seña" es `requires_deposit` apagado, nunca 0%. No existe modo garantía.
- Otros campos de la pantalla: `allow_online_booking`; días de anticipación (1 a 60, default 6); anticipación mínima en horas (0 a 48).
- Con seña, la devolución depende de `cancellation_policy.hours_before` (atajos "Hasta que empieza", 2, 6, 12, 24 hs u Otro; entero 0-72; `penalty_type 'deposit'`); la seña se devuelve entera o queda para el complejo (no existe `cancellation_refund_percentage` ni devolución parcial). Sin seña rige `late_cancel_hours` (0 a 24; atajos 0, 2, 4, 6, 12, 24). Con seña `late_cancel_hours` se fuerza a 0; sin seña `cancellation_policy` no se toca.
- Activar la seña exige MP conectado: la acción lo rechaza si no.
- Cambiar la política no afecta reservas ya hechas y NO confirma automáticamente las `pending_payment` (la acción solo hace UPDATE de settings).
- La reserva online es de 60 minutos (`SLOT_DURATION_MINUTES`), con seña por MP si el complejo la pide o con pago en el complejo, hasta `booking_advance_days` días antes (src/shared/constants.ts).

### Reserva online con seña
- Nace en `pending_payment` con `deposit_status = pending` y una preferencia de Checkout Pro con `amount = deposit_amount` (`round(precio * deposit_percentage / 100)`), `external_reference = booking.id` (UUID completo), `notification_url`, `back_urls` y `auto_return='approved'`. Pedir el link de nuevo ("Reintentar pago", el bot) reusa la preferencia pendiente si sigue viva, en vez de crear otra. Cuando la seña entra (online o anotada a mano) se vencen en MercadoPago los links que sigan vivos (`expireDepositLinks`). Una sola cuota (`installments: 1`). Un solo ítem igual a la seña: no hay `application_fee` ni comisión de TurnoGol (src/modules/payments/mp-gateway.implementation.ts).
- Solo medios instantáneos: la preferencia excluye `ticket`, `atm` y `bank_transfer` (`DEPOSIT_EXCLUDED_PAYMENT_TYPES`), porque un medio diferido (24-48 h) liquida mucho después de que el hold ya liberó el turno.
- **Hold de 6 minutos fijos** (`DEFAULT_EXPIRY_SECONDS = 6*60`, contados desde `bookings.created_at`) (src/shared/jobs/definitions.ts, src/lib/booking/hold.ts). Pasado el plazo, el job por reserva `expire-pending-booking` (más un barrido de respaldo cada 5 minutos) la pasa a `expired` y libera el turno. La preferencia de MP vence 60 segundos antes que el hold (con un piso de 30 segundos desde que se crea). No hay extensión por pagos en proceso.
- Seguimiento en pantalla: `PaymentStatusWatcher` hace polling a `GET /api/player/bookings/<id>/status` cada 3 s (ante errores, espera creciente hasta 30 s y corta tras 5 fallos); al ver `confirmed` refresca `/exito` (o redirige desde `/pendiente`); a los 30 s sin resolver muestra un aviso de que llega un email y que se ve en Mis reservas.
- "Reintentar pago" (y "Pagar la seña" en `/pendiente` y Mis reservas): solo se ofrece (y la acción solo arma el link) si la reserva está en `pending_payment` y quedan más de 90 segundos de hold (`holdAllowsRetry`: margen de 60 s del webhook más piso de 30 s de la preferencia). Si el hold ya expiró, `/reserva/<id>/error` dice que el pago no se completó a tiempo y ofrece reservar de nuevo.
- El checkout de MP es un redirect de nivel superior a `*.mercadopago.com` (no iframe), por eso no lo afecta ITP de Safari; el comportamiento del navegador es externo.

### Complejo sin MP conectado (o desconectado)
- Si hay `requires_deposit` pero MP no está conectado o está marcado desconectado (`mp_disconnected_at`), la reserva online se confirma SIN seña (no queda colgada). `requires_deposit` y `deposit_percentage` no cambian y al reconectar la seña vuelve sola. El caso desconectado no va a Sentry (el dueño ya tiene el aviso en Hoy); sin token sí se reporta con `captureMessage` (estado inconsistente). La misma regla (`depositUnpayable`) corre en la reserva web y en la del bot (src/modules/bookings/booking.checkout.ts, booking.whatsapp.ts).
- Mientras tanto, si el jugador falta no hay seña que retener y corre el softban por ausencias.
- No existe degradación automática tipo "MP caído → reserva confirmed con flag `mp_unavailable`" ni "modo degradado" con banner: ese flag no existe en la reserva (`mp_unavailable` es solo el motivo que devuelve el reintento de pago cuando no se puede armar el link). Lo que existe es el caso por complejo de arriba y el circuit breaker.

### Pago tardío y devoluciones
- **Pago tardío** (el jugador paga con la reserva ya `expired`): NO resucita el turno (`expired` es terminal en la state machine y en el trigger `enforce_booking_invariants_fn`). Se escribe `booking.late_payment_attempt` en `audit_logs`, se REGISTRA la devolución pendiente (`prepareLatePaymentRefund` → `prepareRefund`), se manda el mail `admin_late_payment` al complejo y `player_late_payment_refunded` al jugador (al invitado del bot, un WhatsApp). Los otros terminales (`completed`, `no_show`, `canceled_*`) solo auditan y avisan al complejo. Una segunda seña online sobre una reserva ya `confirmed` (`booking.duplicate_payment`) también anota la devolución y avisa a los dos; si el invitado del bot ya no recibe WhatsApp (pasaron más de 24 h de su último mensaje), el mail al complejo pide avisarle. Si la seña se había anotado a mano y después entra un pago online, no se anota ninguna devolución ni se le escribe al jugador: el complejo recibe un mail para revisarlo (src/modules/payments/payment.service.ts, src/modules/bookings/booking.state-machine.ts).
- **TurnoGol NO reembolsa por la API de MercadoPago.** Ante una cancelación con seña dentro de política (o un pago tardío) solo registra la obligación: fila `payments` `type='refund'`, `status='pending'`. La devolución la hace el complejo desde su cuenta de MP (o por transferencia/efectivo). No hay `createRefund` / `settleRefund` en el gateway. Al cancelar (`cancelByPlayer` / `cancelByAdmin`) la devolución se registra dentro de la misma transacción (`registerRefundDue`, función interna de src/modules/bookings/booking.cancellation.ts) y no se llama a MP después. No hay devoluciones parciales.
- La lista de devoluciones pendientes vive en `/caja/cuentas`; `/caja/devoluciones` redirige ahí (los componentes y la acción `markRefundSettledAction` siguen en `src/app/(admin)/caja/devoluciones/`). Se muestra desde el momento cero; el complejo recibe un recordatorio a los 7 días (cron `0 12 * * *`, un recordatorio por devolución, plantilla `admin_refund_pending_reminder`); al jugador se le da monto, código de reserva y contacto. La devolución se salda sola si el complejo devuelve desde el panel de MP y MP avisa por webhook. La cola se sigue llamando `retry-pending-refunds` por compatibilidad con pg-boss.
- Una seña en efectivo/transferencia se registra como devolución manual (descripción "Manual refund of booking ...").
- La devolución de MercadoPago cuelga del pago de seña aprobado que todavía no tenga devolución anotada, con preferencia por `bookings.payment_id` (que puede haber quedado en un intento que no salió: el primer aviso de MP se pega a esa fila aunque sea un rechazo) (`registerRefundDue`).
- Si el complejo devuelve un pago desde el panel de MercadoPago sin que TurnoGol tuviera anotada la devolución, el admin recibe `admin_external_refund_detected` y, en un turno todavía abierto, la seña pasa a `refunded` (el turno no se cancela). Si lo que vuelve es un pago online sobre una seña anotada a mano, la seña no se toca y el mail le avisa para que no la devuelva dos veces.
- Debajo de la lista se aclara que se puede devolver por MercadoPago, transferencia o efectivo y que acá solo queda registrado; si se devuelve desde MP, la fila desaparece sola. Si buscar en el panel de MP por el código corto de la reserva (8 primeros caracteres del UUID) encuentra el pago está sin confirmar: a MP se le manda el UUID completo como `external_reference`.
- El aviso de la grilla/panel al cancelar una reserva con seña pagada dice qué pasa con la seña según quién cancela y el plazo del complejo: queda para devolver (y por dónde) o queda para el complejo. Si todavía no se sabe quién cancela, muestra los dos resultados (src/components/booking/slot-panel/refund-outcome-text.ts).
- Un ausente (`no_show`) solo pierde la seña (no debe el resto del turno): nunca se marca "por cobrar" (`isPendingCharge` excluye `no_show`) y la seña capturada queda para el complejo (src/lib/booking/slot-visual.ts).
- Caja: la seña en efectivo/transferencia confirmada a mano genera `CashFlow` income/booking. Hay tres emisores duplicados a propósito (`recordManualBookingDepositCashFlow` en booking.service.ts, `recordManualDepositCashFlow` y `recordDepositCashFlow` en payment.service.ts): un arreglo en uno no llega a los otros; se encuentran con grep de `depositCashFlowDescription`.

### Quién se queda con la plata
- TurnoGol NUNCA toca el dinero de las señas ni otra plata que su propia suscripción: la preferencia se crea con las credenciales del complejo y la plata va del jugador al complejo, sin `application_fee` ni comisión (verificado: no hay `application_fee` ni `marketplace_fee` en src/). Cantina, deudas e inscripciones también son 100% del complejo. El ingreso de TurnoGol viene solo de la suscripción. Excepción técnica: los pagos del propio plan o del bot Plus pasan por la cuenta master de TurnoGol.
- La comisión de MercadoPago (aprox. 2,99% + IVA sobre la cuota SaaS; aprox. 5% sobre la seña por Checkout Pro y sobre cualquier reembolso) la absorbe el complejo. Los porcentajes dependen de MercadoPago y de la cuenta del complejo. El sistema no modela el fee: el complejo ve lo que MP le deposita. Para evitarla puede operar sin seña.
- MercadoPago libera la seña según el plazo configurado en la cuenta del complejo (0 a 70 días) y puede retener temporalmente el dinero ("dinero a liberar") en cuentas nuevas o de bajo volumen pendientes de KYC/CUIT. Los "2 minutos" de conectar MP son solo el OAuth, no la habilitación de cobros. TurnoGol no intermedia ni acelera esos fondos. Un chargeback es responsabilidad del complejo (TurnoGol puede aportar el audit trail). Todo esto depende de MercadoPago y no se re-verificó desde 2026-08.
- Las rutas bajo `/api` no son solo webhooks: hay también admin/jobs, admin/metrics, billing/*, player/*, health, etc. Las mutaciones de reservas y bans son Server Actions; no existen rutas REST tipo `POST /api/players/:id/bans`.

### Pruebas con plata real (histórico, no verificable desde el repo)
- Entre el 28 y 30 de agosto de 2026 se probaron con plata real los cuatro circuitos (suscripción SaaS, seña por Checkout Pro, cancelación fuera de política y dentro de política), con ensayos de $100 por circuito. La primera seña salió por la app OAuth del complejo (no la cuenta master) y confirmó la reserva dentro del procesamiento del webhook, sin necesidad de `payment.reconcile.confirmed`. Quedó pendiente de entonces probar qué pasa cuando el cliente no paga.
- El reembolso automático por API devolvió 403 ("At least one policy returned UNAUTHORIZED") en producción con plata real el 21 y 22 de agosto de 2026, aunque la misma devolución sale bien desde el panel de MP del propio complejo; ninguna de las tres apps probadas concede `payments:refunds`; ningún reembolso automático se completó jamás. Por eso no se persigue el token con permiso (detalle: `docs/tecnico/integraciones.md`).

## Por qué
- **Solo MercadoPago** (ADR-004, 2026-04-17): mayor penetración de pagos digitales en Argentina, soporta CVU, débito y transferencias, un solo set de webhooks; Stripe no soporta los medios locales. Se descartó la opción dual.
- **Dos aplicaciones de MP**: una por circuito de plata, cada una con su clave de firma, por eso el webhook valida contra las dos.
- **Seña apagada por defecto** (2026-08-18): un complejo nuevo no tiene MP conectado.
- **Hold de 6 minutos y solo medios instantáneos**: un medio diferido liquida cuando el turno ya se liberó. Se eliminó la idea de la ventana de 48 h.
- **Pago tardío no resucita el turno** (2026-08-19, decisión vigente): `expired` → `confirmed` está vetado en la state machine; si vuelve como propuesta se reabre con el dueño, no se implementa.
- **No reembolsar por API** (agosto 2026): ver la prueba de 403 arriba; la devolución es del complejo.
- **Marcar la desconexión en vez de borrar tokens**: marcar es reversible, borrar no.
- **TurnoGol no es intermediario financiero**: no toca la seña ni cobra fee.
- **No hay billetera virtual del jugador**: los reembolsos se resuelven entre jugador y complejo (veto vigente).
- **El aviso al cancelar con seña muestra qué pasa en cada caso** (2026-09-24, dueño): mientras no se sabe quién cancela, los dos resultados con su monto, no un veredicto único como si cancelara el jugador.
- **Seña anotada a mano y después un pago online** (2026-12-23, dueño): no se anota deuda ni se le escribe al jugador, porque puede ser el mismo pago que el staff anotó antes de que llegara el aviso; el complejo recibe un mail y, si cobró dos veces, devuelve.
- **Un ausente solo pierde la seña** y no queda debiendo el resto del turno (decisión vigente).
- **Redacción pública sobre la plata** (decisión vigente): "TurnoGol no cobra comisión por reserva y no toca la plata; la seña va a la cuenta de MercadoPago del complejo, con los costos y plazos que MercadoPago aplique". No decir "sin intermediarios" ni "sin retenciones temporales", ni prometer retiros inmediatos.
- **Qué se puede afirmar del producto** (decisión vigente): la seña es opcional; sin seña se reserva igual online; si no se paga la seña el turno se libera solo; si el jugador no viene, la seña pagada queda para el complejo; no se puede afirmar que TurnoGol "elimina" turnos colgados o ausentes, solo que reduce su costo; si corresponde devolver, la hace el complejo y no se promete reembolso automático.
- Resumen comercial vigente: seña online con MP opcional, apagada por defecto (30% al activarla), la plata va directo al complejo y las devoluciones las hace el complejo.

## Lo que ya no es así
- Seña por cancha (monto fijo o porcentaje, desactivable por cancha), "tarjeta en garantía" con preautorización (`capture:false`) que se cobraba en no-show o cancelación tardía, y configuración de garantía por complejo: nunca se implementó. No hay modo garantía, el porcentaje es por complejo y no existe `capture:false` en el código.
- La integración MP original (POST /v1/payments para la seña, devolución por POST /v1/payments/{id}/refunds) ya no existe como se escribió: hoy la seña es una preferencia de Checkout Pro y las devoluciones no pasan por API. El refresh de tokens cada 4 horas sí sigue.
- Pago tardío = reembolso automático (decisión del 2026-08-19) y las promesas de "refund de la seña vía MercadoPago", "la devolución por tarjeta tarda 1-2 ciclos", "estimado 3 días": ya no valen; lo reemplazó "devolución registrada + aviso a las dos partes".
- Reembolso automático por API, reintento horario y alerta `admin_refund_failed`: eliminados. Tampoco existe el error "No se pudo procesar el reembolso por MercadoPago".
- Prorrateo de un upgrade de plan cobrado con un pago único de Checkout Pro: ya no se crea (cambiar las canchas facturadas no prorratea). El webhook todavía reconoce la referencia `saas-upgrade:` por si alguien paga tarde una preferencia vieja, y queda para conciliar a mano.
- Hold de 15 minutos y el modelo "rejected → canceled_*": ya no; el hold es de 6 minutos y un rechazo no transiciona la reserva.
- Extensión del hold a 48 h por pagos en proceso y la idea de eliminar el estado `in_process`: no se hicieron; `in_process` sigue en el enum y solo se registra.
- Caso heredado del portal (2026-10-14) donde `requires_deposit` sin MP conectado anunciaba seña en la página pero la acción confirmaba sin seña: ya no, la pantalla y la acción coinciden.
- Los documentos viejos decían `requires_deposit=true` por defecto, "Settings → Políticas", opción "Sin límite" de horas, que al apagar la seña las `pending_payment` se confirman solas, y que conectar MP desde un wizard activaba la seña: nada de eso es así.
- La lista de devoluciones en `/caja/devoluciones` (hoy vive en `/caja/cuentas`), la conexión de MP en `/settings/facturacion` y errores en `/onboarding?error=...`: ya no.
- Los helpers de plata ya no viven en `mp-gateway.implementation.ts`: están en `money.ts`.
- Las pestañas del brief de diseño del 2026-09-11 (Reservas de Configuración y Facturación de 6 bloques) ya no describen la pantalla.
- El doc de rutas que decía "doc15: responde siempre 200 porque MP reintenta" y el listado de rutas REST de bans: no valen.
- "Sin intermediarios" en la página de alternativas a ATC: corregido el 2026-12-17 con la redacción decidida (ver "Por qué").
- El aviso de cancelación que solo decía el monto, sin decir qué pasaba con la seña (2026-09-12): desde el 2026-09-24 muestra el resultado según quién cancela.

## No decidido
- Si el panel de MP encuentra el pago buscando por el código corto de la reserva (8 caracteres): hay que confirmarlo en el panel real.
- "Modo degradado" automático ante caída de MP (reserva confirmada sin seña con aviso en el panel): fue una propuesta de diseño que no se construyó; no está decidido hacerlo.
