---
tema: Plan, prueba de 30 días, estados del complejo y precios de lista
verificado: 2026-12-26
codigo:
  - src/modules/billing/
  - src/modules/tenants/tenant.lifecycle.ts
  - src/modules/staff/guards.ts
  - src/modules/super-admin/support.service.ts
  - src/shared/constants.ts
  - src/shared/jobs/workers/lifecycle-emails.worker.ts
  - src/shared/db/schema/enums.ts
  - src/shared/db/schema/plans.ts
  - src/shared/db/schema/tenant-subscriptions.ts
  - src/shared/jobs/workers/expire-trials.worker.ts
  - src/shared/jobs/workers/dunning-retry.worker.ts
  - src/shared/jobs/workers/reconcile-subscriptions.worker.ts
  - src/app/api/billing/
  - src/app/(business)/precios/
  - src/app/(public)/reactivar/
  - src/app/(admin)/settings/facturacion/
  - src/app/(admin)/settings/datos/
  - src/components/layout/status-banner.tsx
  - scripts/billing/reprice-subscriptions.ts
  - tests/unit/allow-expired-guard.test.ts
---

# Plan, prueba de 30 días, estados del complejo y precios de lista

> Fuente de verdad sobre el plan de TurnoGol, la prueba, los estados del complejo y los precios de lista. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR.

## Qué es

Cada complejo tiene 30 días de prueba con todo incluido. Después paga una suscripción mensual o anual, que depende de cuántas canchas tiene. No hay plan gratis. Si no paga, el complejo no se borra: queda en un estado limitado (`trial_expired`) hasta que active el plan.

## Cómo funciona hoy

### Precio de lista del plan

Todas las funciones están incluidas para todos: lo único que cambia el precio es la cantidad de canchas. No hay "tres planes", ni tope de canchas, ni funciones por plan (`plans.features` no se lee para habilitar nada). (src/modules/billing/pricing.ts)

Precio por mes según la cantidad exacta de canchas (catálogo `turnogol-por-cantidad`, activo en producción para altas nuevas; la web `/precios` lo muestra con selector de 1 a 7 y "8+"):

| Canchas | Por mes |
|---|---|
| 1 | $45.000 |
| 2 | $65.000 |
| 3 | $80.000 |
| 4 | $95.000 |
| 5 | $110.000 |
| 6 | $125.000 |
| 7 | $135.000 |
| 8 o más | cotización (se acuerda por WhatsApp) |

- Ciclo anual: prepago de 12 meses con 20% de descuento. El débito es `round(mensual x 0,8) x 12` y se cobra una sola vez por año (en MercadoPago es una frecuencia de 12 meses). Ejemplo con 5 canchas: $110.000 por mes o $1.056.000 por año.
- Los montos van en centavos de ARS (`integer`); lo calcula una función pura (`computeSubscriptionAmount`) sobre las canchas facturadas, el ciclo y el bot. Nada del cobro sale de columnas de la tabla `plans`: `price_monthly` y `price_annual` quedaron como valor de referencia por herencia.
- El precio es final: lo que se dice en la venta es lo que se cobra, sin IVA aparte (decisión 2026-10-31). El checkout cobra exactamente el número de `pricing.ts`, sin recargo.
- No hay costo de instalación, capacitación ni mantenimiento: el alta y la carga inicial no se cobran (no existe cobro de setup en el código).
- No hay precio fundador ni descuento por ser de los primeros: TurnoGol sale con su lista normal (decisión 2026-09-02). Detalle comercial en el repo privado turnogol-negocio.
- Las canchas se cuentan por capacidad simultánea (dos F5 que forman una F7 cuentan dos). El sistema solo cuenta filas de canchas `online` y no sabe de solapamientos entre formatos: los formatos que comparten superficie se operan en una configuración compatible.
- Factura: la factura A/B/C de la suscripción la emite TurnoGol a mano desde AFIP, fuera de la plataforma (ADR-011, AFIP fuera de scope v1).
- `/precios` dice "Precio final." debajo del total (la cotización a medida no lleva la frase) y `/para-complejos` dice "precio final". `/terminos` y la pantalla de Suscripción del panel no dicen "precio final" ni "+ IVA".

### Cotización para 8 canchas o más

- No hay lista: un superadmin guarda la cotización acordada. Se crea una fila privada e inactiva en `plans` (slug `turnogol-cotizacion-<N>-<uuid>`) y se asigna a la suscripción. El anual usa la misma bonificación del catálogo. (src/modules/super-admin/support.service.ts)
- Solo se puede guardar para un complejo en prueba o con el plan no activo, sin mandato ni cambios pendientes, con 8 o más canchas online y con el catálogo nuevo activo.
- Un complejo cotizado no puede prender el bot (Plus). Activar el plan sin cotización devuelve `COURT_COUNT_QUOTE_REQUIRED`.

### Catálogos viejos y precios existentes

- El importe de una suscripción sale del plan asignado a esa suscripción (`tenant_subscriptions.plan_id`) y de sus `billed_courts`. Las suscripciones anteriores conservan su catálogo y su importe: se reprecian una por una desde Superadmin, no automáticamente.
- El catálogo lineal viejo (slug `turnogol`: primera cancha $30.000 más $30.000 por cada extra, 10% anual) sigue calculándose para los mandatos que lo tienen asignado. El anual de ese catálogo es `round(mensual x 0,9) x 12`.
- En `plans` conviven: las tres bandas viejas (predio, complejo, estadio) apagadas desde la migración 091 y nunca borradas (otras tablas las referencian), la fila lineal `turnogol`, la fila `turnogol-por-cantidad` y las filas privadas de cotización. `loadActivePlan` toma la primera fila activa por `sort_order` (sin `planId` que venga del cliente); un segundo plan activo por error cambiaría el precio de las altas nuevas, así que no sirve como atajo para precios por complejo.
- `price_versions` solo se escribe desde migraciones (la app tiene revocados INSERT/UPDATE/DELETE). `price_locked_until` existe como columna pero ningún flujo la escribe; solo la lee el script de reprecio como guarda.
- Cambiar el catálogo comercial va en dos pasos: una migración aditiva con filas nuevas inactivas y después el cambio de cuál está activo, junto con el código que sabe leerlo. Las filas viejas se apagan, nunca se borran. Para el catálogo por cantidad la activación fue un UPDATE manual en una transacción, con OK del dueño.
- Cualquier cambio de precio, seña por defecto o ciclo de vida necesita decisión escrita del dueño; si no existe, el trabajo se frena.

### Bot de WhatsApp (Plus)

- Cuesta $75.000 por mes fijo por complejo, sin importar las canchas. Es provisorio mientras se evalúan costos. (`PLUS_LIST_MONTHLY_CENTS` en src/modules/billing/pricing.ts)
- Un precio especial mensual por complejo pisa la lista (`tenant_subscriptions.plus_price_per_court_cents`: el nombre quedó viejo, guarda el monto mensual en centavos). Detalle de esos precios en el repo privado turnogol-negocio.
- Va sumado al mismo débito del plan (un solo preapproval, un solo cobro por mes o por año). Prenderlo, bajarlo o cambiarle el precio cambia el monto del débito en MercadoPago; MP va último y, si falla, se hace rollback y no queda nada prendido. (src/modules/billing/plus.service.ts)
- Lo prende solo TurnoGol desde el interruptor de Superadmin (el dueño no puede prenderlo). Exige suscripción `trialing` o `active` y un catálogo no cotizado. Se ofrece a todos los complejos desde el 2026-12-26 (antes, solo al piloto). Sin cargo de alta; se cobra desde el próximo débito, sin prorrateo. En prueba no se cobra hasta el primer débito, que ya sale con Plus.
- Baja: la pide el dueño desde Facturación (botón "Dar de baja el Asistente") o la hace TurnoGol. El bot sigue hasta el fin del período (`plus_access_until`) y el barrido diario de `dunning-retry` lo apaga. Si se cancela el plan, Plus se va con él.
- Ciclo anual: el descuento se aplica a la suma plan + Plus: `round((plan + Plus mensual) x (1 - descuento)) x 12`.
- Alta de Plus en un plan anual ya pago: se cobran los meses completos que faltan hasta el fin del período (redondeo para abajo) a razón de Plus mensual por (1 - descuento anual); no se multiplica por canchas. La cotización se congela y se paga con un link de MercadoPago de pago único (`saas-plus:<tenantId>`); el bot se prende al acreditarse (idempotente por id de pago). Si faltan cero meses se prende como en mensual y se cobra en la renovación.
- Devolución o contracargo del pago único de Plus, pago con monto distinto o `amount_drift` de Plus: el sistema no apaga nada solo, manda mail a los superadmins (canal `ops_alerts`) y la devolución la hace TurnoGol a mano (no hay reembolso por API).
- En Facturación el desglose muestra una fila "Asistente de WhatsApp" con el monto fijo mensual. Con baja agendada dice "Activo hasta el DD/MM. El próximo débito ya no lo incluye."; en anual pendiente: "pagá los N meses que faltan: $X" con botón "Pagar $X". (src/app/(admin)/settings/facturacion/PriceBreakdown.tsx)
- Plus no incluye: cobro de alta por MercadoPago, precio en dólares, indexación automática, uso justo ni excedente por bloque de chats, ni mail de aviso de precio al complejo.

### Cobro: MercadoPago Suscripciones

- Solo paga el complejo. Hay un preapproval de MercadoPago por complejo, creado con el token master del env (`MP_TURNOGOL_ACCESS_TOKEN`) con `external_reference = tenantId`; `tenant_subscriptions` es 1:1 con `tenants`. Las señas van por la otra aplicación de MercadoPago (Checkout Pro). (src/modules/billing/billing.gateway.ts)
- La fecha del primer cobro es siempre `tenants.trial_ends_at`: el preapproval manda `auto_recurring.start_date = trial_ends_at` y lo omite si ya pasó o es nulo (cobra de inmediato). Se usa `start_date` y no `free_trial` porque este último es de duración fija y no sigue una prueba extendida por soporte. Elegir plan no cobra antes de que termine la prueba. (src/modules/billing/billing.service.ts)
- Activar el plan: `POST /api/billing/subscribe` (solo admin, estado `trialing`, requiere mail del dueño verificado). Recibe `{billedCourts, billingCycle}` (ya no un `planId`), valida las canchas facturadas contra las online, crea el preapproval y guarda plan, ciclo y `mp_subscription_id`. Responde 201 con `{data:{checkoutUrl, preapprovalId}}` y audita `subscription.subscribe_initiated`. Errores: 403 `EMAIL_NOT_VERIFIED`, 404 `PLAN_NOT_FOUND`, 409 `INVALID_STATE` / `COURT_COUNT_QUOTE_REQUIRED`, 422 `INVALID_PAYER_EMAIL`, `DOWNGRADE_BLOCKED`. Un reintento reutiliza el checkout pendiente en lugar de crear otro (mismo monto, ciclo y fecha de primer cobro).
- La transición `trialing` a `active` ocurre cuando entra el primer cobro (webhook aprobado), con fin de período a un mes calendario (mensual) o un año (anual), no 30 o 365 días. Si el pago falla, la suscripción no se activa.
- Al reactivar o volver a suscribirse se cancela en MercadoPago el preapproval previo antes de crear el nuevo, salvo que sea un checkout `pending` que nunca cobró (se deja vivo para no disparar mails de "suscripción cancelada").
- Un cobro rechazado del preapproval vigente pasa el complejo entero de `active` a `past_due`. Un rechazo (o `cancelled`) de un preapproval que ya no es el vigente se ignora. Un cobro aprobado de un preapproval que no es el vigente se cancela como huérfano y se avisa para devolver a mano.
- Rutas reales (src/app/api/billing/): `GET subscription`, `POST subscribe`, `POST canchas`, `POST reactivate`, `POST cancel`, `GET invoices` (historial, solo admin). No existen `upgrade` ni `downgrade`. El flag `saas_upgrade` (activo) hoy solo apaga `/api/billing/canchas` con 501.
- Historial de pagos: no hay tabla propia; `listInvoices` lee en vivo de MercadoPago por `external_reference = tenantId` y suma el pago único del Plus anual. Si MercadoPago falla, Facturación muestra la lista vacía.
- `tenant_subscriptions`: `mp_payer_email` desacopla la cuenta de MercadoPago del mail de login (NULL = el del dueño); `pending_plan_change` está deprecada y sin escritores; `dunning_started_at`, `last_payment_failed_at` y `last_payment_at` guardan el dunning; `billed_courts` es lo cargado en el preapproval, no las canchas actuales.
- Si `APP_URL` no está seteada, `return_url` y `notification_url` del preapproval apuntan a `http://localhost:3000` (fallback silencioso, no validado en `env.ts`). Si falta `MP_TURNOGOL_ACCESS_TOKEN`, el gateway usa un token vacío y los cobros fallan sin error al arrancar (solo lo exige el launch-check).
- Con MercadoPago desconectado (`tenants.mp_disconnected_at`) la reserva online se confirma sin seña como si `requires_deposit` estuviera apagado (web y bot); `getPublicTenant.requiresDeposit` da false.

### Cantidad de canchas facturadas

- Cambiar las canchas facturadas nunca se prorratea y "upgrade/downgrade de plan" ya no existe como concepto. En `trialing` se aplica en el acto (y si ya hay preapproval se ajusta el monto sin tocar `start_date`). Con suscripción `active` se agenda en `pending_billed_courts` con `pending_change_at` = fin del período, y lo aplica el barrido diario de `dunning-retry` (con PUT del monto a MercadoPago; si falla, rollback y reintenta). Un cambio pendiente se pisa y volver a la cantidad actual lo cancela. En anual el cambio cae en la renovación sin recalcular el prepago. (src/modules/billing/billing.service.ts)
- No se puede facturar por menos canchas que las prendidas: `DowngradeBlockedError` (`DOWNGRADE_BLOCKED`, `targetBilledCourts`). Es el único gate duro.
- Agregar una cancha nunca se bloquea por tope: si deja más canchas online que las facturadas, `createCourtAction` devuelve `requiresBillingConfirmation` sin crear nada y la UI abre el diálogo "Esto suma tu Nª cancha"; "Confirmar" reenvía el formulario. El aviso "esto te sube la cuota" solo existe con suscripción `active` o `trialing`. No existen `PLAN_LIMIT_EXCEEDED` ni bandas con tope. (src/app/(admin)/canchas/actions.ts)
- Pausar o apagar una cancha no baja la cuota sola ni lo menciona (decisión 2026-09-25: "si quieren bajar una cancha van a facturación y listo").
- Cancha en mora: si una suscripción `active` tiene más canchas online que `billed_courts` (y sin cambio pendiente), `reconcile-subscriptions` (cron horario, minuto :20) escribe el audit `subscription.courts_over_billed` (dedup de 20 h), avisa a Sentry y manda mail a los superadmins. No toca `billed_courts`, MercadoPago ni el cobro. Por decisión del dueño (2026-10-22) es solo para ops: no se le avisa al dueño del complejo (sería comunicación de precio) y prender una cancha en mora pasa sin aviso ni bloqueo.
- El reconciliador compara el monto de MercadoPago con el esperado y, si difiere, registra el audit `subscription.amount_drift` (y aviso a Sentry). El mail a superadmins sale solo cuando la suscripción tiene Plus.
- Corregir precios a mano (Superadmin):
  - "Corregir canchas" (`changeBilledCourtsForSupport`) cambia las canchas facturadas; en `trialing` sin preapproval no se cobra nada.
  - "Aplicar tarifa de lista" (`applyCurrentCatalogPrice`) pasa un mandato al catálogo vigente: exige complejo `active` o `trialing`, sin cambios pendientes de canchas ni Plus, canchas online menores o iguales a las facturadas, importe confirmado igual al calculado y, si hay preapproval, que esté `authorized` con la frecuencia correcta y próxima fecha de pago futura; si algo no cierra se detiene con un mensaje. Borra el precio especial del bot y, si el complejo tiene el bot prendido, suma Plus al débito. Es también el camino cuando cambia el precio del plan o del bot y hay un débito ya autorizado.
  - `scripts/billing/reprice-subscriptions.ts` es el script histórico de la baja lineal (inventario de solo lectura y `--apply`); el manifiesto con datos personales no se sube al repo.
- El reajuste de precios a clientes existentes es manual: no hay aviso automático de 30 días.

### La prueba de 30 días

- `TRIAL_DAYS = 30` (src/shared/constants.ts). Acceso completo. Copy (2026-12-19): "Probalo 30 días gratis", directo, sin aclarar tarjetas ni pagos ni cómo salirse; las frases prohibidas están en [diseno-y-textos.md](diseno-y-textos.md).
- El alta crea el tenant en `trialing` y su suscripción con el plan activo del catálogo (`resolveActivePlanId`) y `billed_courts = 1`; no hay techo de canchas en la prueba. (src/modules/tenants/tenant.service.ts)
- Avisos por mail: a 7 días y a 1 día de vencer (`TRIAL_ENDING_WARNING_DAYS = [1, 7]`), marcados en `tenants.trial_warning_days_sent` para no repetir; el texto usa los días reales restantes. El de 7 días tiene dos versiones según lo que hizo el complejo (`loadTenantActivity`, mismos criterios que la checklist): si cargó turnos o fijos, se los cuenta (y las reservas online que le entraron) y le dice que activando hoy no se cobra nada hasta el fin de la prueba; si no cargó nada, le ofrece mandar la foto de los fijos por WhatsApp para cargárselos. El del último día dice qué se pausa al otro día y que no se borra nada. Quien ya tocó "Activar plan" (tiene `mp_subscription_id`) no recibe estos dos avisos: sigue en `trialing` hasta el primer cobro y le llega el del primer débito (abajo). Los conteos son de turnos que existieron (confirmado, jugado o ausente), sin bloqueos. Además existe el mail de bienvenida (`trial_welcome`) al crear el complejo, con un solo botón: cargar los fijos. `trial_ends_at` solo manda si el estado es `trialing`.
- Los mails de plan y cuenta salen de `no-reply@`: no piden "respondé este mail"; la ayuda es el WhatsApp de TurnoGol (`contactWhatsappUrl`). Sin nombre cargado, el saludo es "Hola," (`greeting`). Los botones al panel llevan `utm_source=mail&utm_campaign=<mail>`. (src/modules/notifications/templates/lifecycle-layout.ts)
- Mails de seguimiento (decisión 2026-12-19), del barrido diario `lifecycle-emails` a las 10:00 ART (13:00 UTC). Salen en ventanas de días, no "desde el día X", así un complejo que ya pasó una etapa no recibe mails atrasados; cada uno una vez (`event_key`) y, los de seguimiento, como mucho uno cada 48 h por complejo. Solo al dueño. (src/shared/jobs/workers/lifecycle-emails.worker.ts)
  - Prueba, solo con el alta terminada y sin "Activar plan": días 2 a 4 desde que terminó el alta (`onboarding_completed_at`; un complejo entregado desde borrador cuenta desde la entrega) sin fijos ni turnos a mano, ofrece cargarle los fijos por foto (WhatsApp); días 5 a 7 sin reservas online, lleva a la imagen de horarios libres de Hoy; días 12 a 14 sin turnos nuevos en 7 días, ofrece ayuda por WhatsApp.
  - Primer débito: faltan 3 días o menos y tocó "Activar plan". Lee el débito en Mercado Pago: autorizado, dice cuándo sale (la fecha de MP, que no se mueve si soporte extiende la prueba) y cuánto (el monto de MP); en cualquier otro estado (a medio hacer, cancelado o pausado en MP), que termine la activación. Si MP no contesta, prueba al otro día.
  - Plan no activo, contado desde el último audit `tenant.expired`: días 3 a 6, lo que ven los jugadores (con los clics de contacto de la ficha si los hubo); días 7 a 13, "¿qué te frenó?" con botones que abren WhatsApp con el motivo escrito (versión ex cliente si vino de la mora; nada si vino de una baja voluntaria, que ya dejó su motivo); días 21 a 27, el último. Un complejo en `trial_expired` sin ese audit no recibe nada.
  - Renovación anual: cuando faltan entre 5 y 7 días, con la fecha y el monto que tiene Mercado Pago (sin monto si hay un cambio de canchas agendado para ese día).
- Qué contestar por WhatsApp a "¿qué te frenó?" (guía para soporte): "No tuve tiempo", ofrecer cargarle todo desde la foto del cuaderno; "Mis jugadores no reservan", al que no usa el link se le carga el turno con su nombre, y el link se mueve con la imagen de horarios libres en el estado; "Caro", la cuenta en turnos de su complejo que paga el plan de sus canchas por mes; "Le faltaba algo", anotarlo y, si existe, mostrarle dónde está. Ex cliente: "Se cortó por la tarjeta", mandarlo a `/reactivar`; "Temporada baja", anotarlo (sirve para medir churn estacional, la pausa sigue vetada).
- Extensión de prueba como respuesta de soporte (decisión 2026-12-19): 14 días más, a mano desde Superadmin ("Extender trial", el campo arranca en 7 días y hay que poner 14), solo a quien nunca recibió una reserva online y dice que no tuvo tiempo o que sus jugadores no reservan. Ningún mail la ofrece.
- El barrido `expire-trials` corre todos los días a las 08:00 ART (11:00 UTC): avisa a los que están por vencer y pasa a `trial_expired` (audit `tenant.expired`, mail `trial_expired`) a los `trialing` con `trial_ends_at` vencido. Si el complejo ya tocó "Activar plan" (tiene `mp_subscription_id`), espera `SUBSCRIBED_TRIAL_GRACE_DAYS = 3` días para dejar entrar el primer cobro. (src/shared/jobs/workers/expire-trials.worker.ts)
- La extensión es una herramienta interna (también la usa el premio de referidos), no una oferta pública. El service (`extendTrial`) también acepta un complejo en `trial_expired` y lo vuelve a `trialing`, y la pantalla de Superadmin habilita el botón en los dos casos (desde el 2026-12-26).
- Fuera de alcance (no se ofrece): cupones, pago por transferencia, factura fiscal con CUIT, prorrateo automático dentro del período, negociación de deuda o plan de pagos, descuento por volver tras baja, extensión de gracia caso por caso, exportación automática antes de eliminar, reembolso del período restante, cancelación parcial, entrevista de salida obligatoria y plan gratuito permanente.

### Estados del complejo

`tenant_status` tiene 11 valores: `trialing`, `active`, `past_due`, `suspended`, `blocked`, `canceled`, `churned`, `deleted`, `free`, `trial_expired`, `draft`. `subscription_status` tiene 9 (los mismos sin `deleted` ni `draft`). `player_status` y `court_status` no cambiaron. (src/shared/db/schema/enums.ts)

| Estado | Qué pasa |
|---|---|
| `trialing`, `active` | Acceso completo. |
| `past_due` | Acceso completo; 7 días de gracia desde el primer cobro rechazado. |
| `canceled` | Acceso completo hasta el fin del período pagado. |
| `suspended` | Panel en solo lectura (las escrituras se rechazan) y la ficha pública no se muestra. Es la mora entre el día 7 y el 14. |
| `trial_expired` | Ver abajo. |
| `blocked`, `churned`, `deleted` | Sin acceso. Son estados heredados: ninguna ruta nueva produce `blocked`. `deleted` es terminal. |
| `draft` | Complejo en borrador armado por TurnoGol antes de entregarlo (migración 127): solo mirar, sin dueño ni suscripción. |
| `free` | Solo queda como valor de enum y alias en `isExpiredStatus`; ningún código nuevo lo escribe. |

`trial_expired` (src/modules/tenants/tenant.lifecycle.ts, src/modules/staff/guards.ts):

- La ficha pública se ve, pero sin horarios ni reserva online. Va al final del buscador.
- El panel queda en solo lectura, salvo operar reservas ya existentes: dar por jugado, ausente, cobrar, cancelar, devolver y confirmar seña. Las acciones de acuerdos y liquidaciones (crear, editar, saldar) quedan cerradas. La lista de archivos que pueden abrir `allowExpired` es cerrada y la vigila un test (tests/unit/allow-expired-guard.test.ts).
- El bot de WhatsApp se calla.
- Soporte puede usar "Ocultar del buscador" (`marketplace_visible`, sirve para cualquier complejo): sale de la búsqueda, las localidades, el sitemap y RIVAL, y la ficha sigue abriendo por link, sin indexar. También ve los clics de contacto de la ficha de un vencido (`expired.contact_clicked`).
- Nunca se borra, ni por falta de pago ni por inactividad: canchas, precios, fotos, configuración e historial se conservan. `transitionToExpired` limpia `scheduled_deletion_at`; el worker de retención solo borra `churned` y `blocked`.
- Tres caminos llevan a `trial_expired`: prueba vencida (`trialing`), mora terminada (`suspended` a los 14 días del primer cobro fallido) y baja voluntaria al vencer lo pagado (`canceled` con fin de período vencido).
- El banner del panel dice "Terminó tu prueba de 30 días." si nunca pagó y "Tu plan no está activo." si pagó alguna vez, con botón Activar plan para el admin. No cuenta días. (src/components/layout/status-banner.tsx)
- Con los turnos fijos: en `suspended`, `trial_expired`, `blocked`, `churned`, `deleted` y `draft` los existentes se mantienen pero el worker deja de generar fechas nuevas.

### Mora (cobro rechazado)

- MercadoPago reintenta el cobro; el barrido diario de `dunning-retry` solo escala el estado. (src/modules/billing/lifecycle.service.ts, src/shared/jobs/workers/dunning-retry.worker.ts)
- Pago rechazado: `active` pasa a `past_due` (`dunning_started_at`). A los 7 días pasa a `suspended` (solo lectura, mail `subscription_suspended`). A los 14 días pasa a `trial_expired` (mail `plan_not_active`), no a `blocked`. Los números viven en `PAST_DUE_TO_SUSPENDED_DAYS = 7` y `SUSPENDED_TO_EXPIRED_DAYS = 14`.
- Un pago aprobado en cualquier momento devuelve a `active` de inmediato. El anual no tiene gracia extra. Las reservas confirmadas se mantienen, los jugadores no se penalizan y cada complejo es independiente. El dueño actualiza el medio de pago en MercadoPago o paga con otra tarjeta desde `/reactivar`.
- Mails de la mora: uno al entrar en mora (pase `active → past_due`, una sola vez por mora: `notifications.event_key = dunning:<inicio>:failed`), con la fecha en que el panel pasaría a solo lectura (`suspensionDateOf`, el primer barrido de las 16:00 UTC con 7 días cumplidos) y botón "Pagar con otra tarjeta" a `/reactivar`; dos recordatorios mientras siga en `past_due` (`dunning_reminder`, del barrido de `dunning-retry`): el del día 3 ("sigue pendiente") y el del día 6 ("mañana se pausa el panel"), en ventanas de un día para no mandar atrasados y uno por mora cada uno (`dunning:<inicio>:reminder1|2`); el del día 7 (panel en pausa, ficha oculta, botón a `/reactivar`) y el del día 14 (plan no activo). Los reintentos de Mercado Pago que vuelven a rebotar no mandan mail. (src/modules/billing/dunning.service.ts)
- En `past_due` se puede pagar con otra tarjeta desde el primer rechazo (decisión del 2026-12-19): `/reactivar` lo ofrece y `reactivate()` acepta `past_due`. Cancela el débito viejo en Mercado Pago antes de crear el nuevo, así MP deja de reintentarlo; si un reintento que ya estaba en vuelo igual se aprueba, es un cobro de un débito que no es el vigente: no reactiva, se cancela y se avisa para devolver a mano. El plan vuelve a `active` con el primer cobro del débito nuevo. El débito viejo se da de baja al tocar el botón, no al entrar el pago nuevo (decisión del dueño, 2026-12-19): si el dueño no termina el pago, Mercado Pago ya no reintenta solo, pero se evita el cobro doble; los recordatorios y el banner lo llevan de vuelta a `/reactivar`, que reusa el checkout pendiente. (src/modules/billing/billing.service.ts)
- La banda del panel en `past_due` muestra el día en que el panel pasa a solo lectura (`suspensionInstantOf`, desde `dunning_started_at`), el mismo que prometen los mails de mora. `current_period_end` no es esa fecha. (src/components/layout/status-banner.tsx, src/modules/billing/dunning-dates.ts)
- El barrido todavía pasa `blocked` a `churned` a los 90 días del primer fallo y agenda el borrado a 90 días (`CHURNED_DELETION_DAYS = 90`). Es un número legal prometido en `/terminos` y `/privacidad`: no tocarlo sin revisar esos textos. El worker semanal de retención borra `churned` y `blocked` vencidos y deja el tenant en `deleted`. Solo afecta filas heredadas.
- La acción de reactivación (también la forzada desde Superadmin) deja el audit `tenant.reactivated`.
- Los rótulos: en Facturación y Ajustes `past_due` se muestra "Pago pendiente"; en Superadmin "Pago vencido".
- `/suspended` (noindex) dice "Tu cuenta está temporalmente suspendida", con botones "Soy el dueño: regularizar el pago" (a `/reactivar`), "Contactar a soporte" y "Volver al inicio". Hoy solo la ven `blocked`, `churned` y `deleted`: `suspended` entra al panel en solo lectura.

### Solo lectura

Mecanismo para `suspended` y `trial_expired`: el guard central (`requireStaffWithRole` y `withTenant`) corta todas las escrituras. `allowReadOnly` es opt-in y la lista de acciones que lo piden es cerrada y vigilada por tests. Las acciones de facturación (`requireBillingAdminStaffAction`, `withBillingTenant`) quedan abiertas porque son la salida. En solo lectura se puede ver todo, exportar datos, activar el plan desde `/reactivar` y marcar como hecha una devolución pendiente. (src/modules/staff/guards.ts, src/server/middleware/with-tenant.ts)

### Baja voluntaria

- La pide solo el admin desde Facturación ("Dar de baja TurnoGol"; en `past_due` y `suspended` también desde `/reactivar`) (`POST /api/billing/cancel`), con un motivo en texto libre obligatorio (1 a 500 caracteres) y un diálogo de confirmación. No hay vista de retención, oferta de bajar plan ni pausa. Una deuda de cobro fallido no impide cancelar (`past_due` y `suspended` son cancelables).
- La suscripción y el tenant pasan a `canceled` con `canceled_at` y motivo, se cancela el preapproval en MercadoPago, el acceso completo sigue hasta el fin del período sin reembolso, y al vencer el barrido diario la pasa a `trial_expired` (nunca a `blocked` ni `churned`). No hay anonimización ni borrado agendado en este camino. (src/modules/billing/billing.service.ts)
- En prueba con el débito ya autorizado, el dueño también se da de baja solo desde Facturación: se cancela el débito y sigue usando todo hasta el fin de la prueba (`trial_ends_at`, extensiones incluidas). Si se arrepiente con días de prueba por delante, `/reactivar` lo devuelve a `trialing` y el primer cobro sale al terminar la prueba (`src/modules/billing/trial-resume.ts`); eso vale solo si nunca pagó. Sin débito no se muestra el botón: no hay nada que cancelar y la prueba vence sola.
- Si al darse de baja ya no queda acceso por delante (prueba vencida esperando el primer cobro, `past_due` o `suspended` con el período terminado), pasa directo a `trial_expired`: la ficha sigue a la vista, sin horarios.
- Quien ya pagó alguna vez y vuelve desde `/reactivar` después de darse de baja arma un débito nuevo sin fecha de inicio diferida: cobra al autorizarlo, aunque le quede período pago.
- Desde el instante en que termina el período de una baja, el público ya ve la ficha sin horarios, aunque el barrido diario todavía no la haya pasado a `trial_expired`. (`publicTenantStatus`, src/modules/tenants/tenant.lifecycle.ts)
- Exportar los datos: Ajustes > Tus datos (`/settings/datos`, solo dueño) baja en CSV reservas, turnos fijos (abonados) y clientes; los movimientos de caja se bajan desde Reportes. Funciona también en `suspended` y `trial_expired`. Deja el audit `tenant.data_exported`. Cantina y torneos no se exportan.

### Qué es de TurnoGol y qué del complejo

- RIVAL es gratis para el jugador y se dice públicamente: es una promesa. El jugador no tiene ningún cobro en el código. Cobrarle después sería volver atrás.

## Por qué

- **Sin freemium: prueba de 30 días y después se paga** (2026-11-27, decisión del 2026-11-27). Reemplaza el plan gratis. No volver a proponer plan gratis ni topes de reservas.
- **Precio por cantidad exacta de canchas, decreciente por cancha** (2026-11-23, decisión del 2026-11-23). La pregunta abierta de cómo contar una cancha 11 partida en dos de 7 quedó cubierta por la regla de capacidad simultánea.
- **Bot a un precio fijo por complejo** (2026-11-27), en vez de precio por cancha.
- **Bot a $75.000 por mes** (2026-12-18, antes $50.000): subió por costos. Un débito ya autorizado no cambia al publicar: se corrige a mano con "Aplicar tarifa de lista" (que además pasa el complejo al catálogo vigente y borra su precio especial). Si no se corrige, toma la lista nueva la próxima vez que el sistema recalcule el débito (cambio de canchas, alta o reactivación).
- **Precio final, sin IVA aparte** (2026-10-31, decisión del 2026-10-31); pasar a "+ IVA" sería un cambio de precio.
- **Sin costos de instalación** (2026-11-27): el mercado no paga instalación.
- **La mora y la baja terminan en `trial_expired`, no en borrado** (2026-11-27): el complejo conserva sus datos.
- **Alerta de cancha en mora solo para ops** (2026-10-22, decisión del 2026-10-22).
- **Baja sola también en la prueba, y volver no adelanta el cobro** (2026-12-25): con la baja en prueba se sigue usando todo hasta que termina, y quien vuelve antes paga el primer cobro recién ahí. Sin acceso por delante, la baja pasa directo a plan no activo y la ficha queda a la vista sin horarios.
- **Sin pausa de temporada baja** (2026-09-01): se reconsidera solo si clientes pagos muestran churn estacional repetido.
- **Facturación AFIP fuera de scope v1** (ADR-011).
- **Política de reajuste decidida** (2026-11-27): revisar precios cada 3 meses por IPC; los mensuales recibirían aviso 30 días antes y se actualizarían automáticamente; los anuales mantienen su precio hasta renovar; sin cobertura en USD, con repricing extraordinario ante una devaluación brusca respetando el preaviso. No está construido: hoy todo es manual (ver "No decidido / falta construir").

## Lo que ya no es así

- Darse de baja durante la prueba desde el panel no se podía, y una baja sin acceso por delante podía esconder la ficha hasta el barrido diario: desde 2026-12-25 ya no.
- En `past_due` no se podía pagar con otra tarjeta (`reactivate()` lo excluía por el riesgo de doble cobro): desde 2026-12-19 sí, y el mail lleva a `/reactivar`.
- Mail de cobro rechazado en cada reintento de Mercado Pago (hasta 4 en unos 10 días), con "vamos a reintentar el cobro el X" calculado como rechazo + 3 días, que no era la fecha de MP: desde 2026-12-19 sale uno por mora y sin esa fecha.
- "Plan Completo" en los mails de la prueba y "respondé este mail" en la bienvenida (el mail sale de no-reply@): corregido el 2026-12-19.
- Plan gratis (freemium 2026-11-08 al 2026-11-19): ya no existe desde 2026-11-27; lo reemplazó `trial_expired`. Desaparecieron `isFreePlan`, `allowFree`, `transitionToFree`, el tope de 20 reservas online por mes, la pausa con 5 cancelaciones del dueño, las vistas ocultas de caja/jugadores/fijos/métricas, el borrado a los 6 meses y el gancho anual con precio congelado.
- Prueba de 14 días con baja al plan Gratis ("se vende gratis", 2026-11-16): ya no vale desde 2026-11-27; la reemplazó la prueba de 30 días.
- Prueba vencida que iba a `blocked` el día 31, o a `suspended` por 14 días y después `blocked` (decisión 2026-10-22), con `TRIAL_READ_ONLY_DAYS`, `trialReadOnlyEndsAt`, mail con fecha de corte, `churned` el día 91 y `deleted` el día 98: ya no desde 2026-11-27; lo reemplazó `trial_expired`. Tampoco existen `CANCELED_BLOCKED_DELETION_DAYS` ni `transitionCanceledToBlocked`.
- La mora que terminaba en `blocked` a los 14 días: ya no; ahora termina en `trial_expired`.
- Cronograma de 10 mails de la prueba (días 0, 1, 7, 14, 21, 25, 28, 30, 31, 37): nunca se construyó; lo reemplazó la secuencia del 2026-12-19 (bienvenida, seguimiento según lo que falta, avisos a 7 y 1 días, primer débito).
- Después de quedar con el plan no activo no salía ningún mail más, nunca: desde 2026-12-19 salen tres (días 3, 7 y 21). El copy "tu cuenta queda en solo lectura 14 días para que exportes" ya no es verdad.
- Planes por bandas (Predio, Complejo, Estadio): julio 2026 ($55.000 / $85.000 / $115.000, migración 043), agosto ($63.000 / $99.000 / $129.000, migración 071, alineados con la competencia) y las specs de junio-julio (con IVA 21% aparte y anual 33% o 20%): ninguno rige. Quedan apagados en `plans`.
- Lista lineal del 2026-09-17 ($47.000 la primera cancha + $30.000 por extra, anual 10%) y la baja a $30.000 uniforme del 2026-10-20: la comercialización la superó el precio por cantidad del 2026-11-23. La fórmula sigue viva solo para mandatos viejos.
- Planes del 2026-11-19 (Completo $30.000 por cancha, Completo + WhatsApp $45.000 por cancha): superados por el precio por cantidad y el fin del gratis.
- Precio del bot por cancha ($20.000, $15.000, $30.000, $45.000 en sus distintas versiones) y la tabla del 23/11 (1-2 canchas $25.000, 3-5 $35.000, 6-7 $45.000): superados el 2026-11-27 por $50.000 fijo por complejo. La constante por cancha ya no existe. "Hasta entonces se cobra a mano": ya no, el cobro automático de Plus en el mismo débito está implementado.
- Bot a $50.000 por mes (2026-11-27 a 2026-12-18): hoy $75.000.
- Un precio distinto para un solo complejo mediante una columna en `plans` que apunte al tenant: propuesta superada; los mandatos conservan su `plan_id`, las cotizaciones 8+ son filas privadas y el bot tiene precio especial propio.
- Alcance inicial de la tarifa por cantidad ("solo precio y facturación, la prueba sin cambios"): superado por la decisión del 2026-11-27.
- Endpoints `upgrade` y `downgrade`, prorrateo con checkout, `PLAN_LIMIT_EXCEEDED`, `changePlanForSupport`, `handleUpgradeApproved`, pagos `saas-upgrade:<tenant>:<plan>` y el soft-limit `history_months`: no existen.
- Alta con plan "predio" y techo de 2 canchas en la prueba: ya no; la suscripción nace con el plan activo del catálogo y `billed_courts = 1`.
- La columna `tenants.online_cap_month` se borró (migración 113).
- La nota de IVA sin definir (septiembre): resuelta el 2026-10-31 con la decisión de precio final.
- Bug de septiembre 2026 del cobro anual (se mandaba un monto mensual en un preapproval anual): corregido; el anual manda frecuencia 12 meses con el monto del ciclo.
- Propuestas de precio fundador (25% de descuento 6 meses, 20-30% a los primeros 20): descartadas.
- Código y diseño técnico del freemium (noveno estado `free`, transiciones a `free`): reemplazados por `trial_expired`.
- Rótulo "Moroso" para `past_due`: no existe.
- Un complejo en `suspended` o `trial_expired` sí puede exportar sus datos; la idea de que "bloqueado no exporta" ya no aplica.

## No decidido / falta construir

- **Aviso de 30 días y ajuste automático por IPC**: decidido el 2026-11-27 pero no construido; hoy el reajuste es manual y los clientes existentes no reciben aviso automático. El plan lineal "con revisión el 2026-12-15" quedó sin objeto.
- **Retiro del valor `free`** de los enums, y retiro de `plans.price_monthly` / `price_annual` y `pending_plan_change`: tareas técnicas con expand & contract; hoy siguen declarados.
- **Test `pricing-sync` (integración)**: compara el respaldo `UNIFORM_PRICING` ($30.000 / 10%) contra la fila activa y asume `slug = turnogol`; con el catálogo por cantidad activo hay que actualizarlo (anotado como pendiente técnico).
- **Decir "precio final" donde se paga**: `/precios` ya lo dice; la pantalla de Suscripción del panel (activar o reactivar el plan) no; pendiente del dueño.
- **Monto del piloto**: pendiente del dueño; detalle en el repo privado turnogol-negocio.
- **Cuándo contratar recuperación punto en el tiempo (PITR)**: hoy no hay PITR, el respaldo es diario y se puede perder hasta 24 horas.
- **Oferta de retención al cancelar** (bajar canchas o pausar): sin construir. La pausa de temporada baja está vetada hasta ver churn estacional.
- **Precio del bot para 8+ canchas**: un complejo cotizado no puede prender Plus.
