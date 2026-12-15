---
tema: Avisos y notificaciones con la app nativa (decidido, no construido)
verificado: 2026-12-15
codigo:
  - src/modules/notifications/
  - src/modules/rival/rival-mail.service.ts
  - src/modules/super-admin/ops-alerts.service.ts
  - src/modules/whatsapp-bot/whatsapp-bot.notices.ts
  - src/modules/home/
  - src/shared/jobs/workers/send-email.worker.ts
  - src/shared/jobs/definitions.ts
---
# Avisos y notificaciones con la app nativa

> Fuente de verdad sobre qué avisos pasan a notificación nativa cuando exista la app iOS/Android. **Nada de esto está construido.** El estado de hoy de los avisos al complejo está en [avisos.md](avisos.md). Las líneas de código citadas se verificaron el 2026-12-15 sobre `main` (36f5942e1) y se mueven: buscar por nombre.

## Qué es

El mapa completo de todo lo que hoy le avisa algo a alguien (mails, WhatsApp, alertas internas y pantallas) y, para cada aviso, qué pasa con la app: si suena, si llega sin sonar, si queda solo adentro de la app, si sigue en mail o si no avisa. Lo pidió Lazar el 2026-12-15: "por ahora los 2 mails, pero cuando tengamos app nativa deberían ser notificaciones".

Límites que no cambian: sin push web, service worker, VAPID ni carteles de permiso ([avisos.md](avisos.md), "Por qué"). **Ningún texto visible puede prometer notificaciones hasta que la app exista.** Torneos queda afuera.

## Cómo funciona hoy

Todos los mails de la tabla `notifications` salen por el mismo caño: se guardan en la tabla y un barrido cada minuto (`src/shared/jobs/workers/send-email.worker.ts`) los manda por Resend, a cualquier hora. Hoy son 29 plantillas propias (`src/modules/notifications/templates/index.ts`), más los mails de Supabase Auth, la verificación del dueño, las alertas internas y avisos por WhatsApp del bot. El horario silencioso existe solo en los mails de RIVAL al jugador (`src/modules/rival/rival-mail.service.ts`). "Todo el staff" = dueño y encargado activos, hasta 5 personas (`enqueueTenantOwnerNotification`, `src/modules/notifications/notification.service.ts`); "solo dueño" = `onlyRole: 'admin'`. Los nombres entre paréntesis son las plantillas.

### Mails al jugador

| Aviso | Qué lo dispara | Cuándo sale | Código |
| --- | --- | --- | --- |
| Reserva confirmada (`booking_confirmed`) | Reserva online sin seña, o la seña se acredita | Al instante | `booking.service.ts:943`, `payment.service.ts:667` |
| Reserva cancelada (`booking_canceled`) | Cancela el jugador, o el staff cancela "a pedido" | Al instante | `booking.cancellation.ts:489`, `:856` |
| El complejo canceló tu turno (`booking_canceled_by_complex`) | El staff cancela con tipo "complejo"; dice si la seña se devolvió | Al instante | `booking.cancellation.ts:833` |
| Turno reprogramado (`booking_rescheduled`) | El staff mueve la reserva desde la grilla | Al instante | `booking.reschedule.ts:438` |
| Tu reserva expiró (`deposit_expired`) | Pasaron los 6 minutos de la seña sin pagar | Al instante | `booking.expiry.ts:239` |
| Devolución de tu seña en curso (`player_late_payment_refunded`) | La seña entró cuando el turno ya se había liberado | Al instante | `payment.service.ts:792` |

Sin ningún aviso hoy: ausencia, baneo por complejo, cancelación tardía con penalidad (solo se avisa en el diálogo antes de cancelar, `src/modules/bookings/late-cancel.ts`).

### Mails de RIVAL al jugador

Salen por un job que se difiere a las 08:00 si cae entre 00 y 08, y revalida contra la base antes de insertar (`rival-mail.service.ts`).

| Aviso | Quién | Qué lo dispara |
| --- | --- | --- |
| Alguien quiere sumarse / jugarle a tu equipo (`rival_join_request`) | Organizador | Un pedido en el tablón. **Un mail por cada pedido** |
| Te aceptaron (`rival_accepted`) | El aceptado (tablón v1) | El organizador acepta |
| Se canceló el partido (`rival_canceled`) | Confirmados y banco, menos el organizador | El organizador saca el partido del tablón |
| Hay un partido nuevo en un complejo que seguís (`rival_alert`) | Quien activó alertas de ese complejo (opt-in, baja de un toque, un aviso por día) | Se publica un partido que busca gente |
| Entraste al partido (`rival_md_promoted`) | Quien sube del banco a titular en La cancha | Alguien se baja |

Sin aviso a propósito (poco mail): rechazo de un pedido, baja del plantel.

### Mails al complejo: operación

El detalle de a quién le llega cada uno está en [avisos.md](avisos.md).

| Aviso | Quién | Qué lo dispara | Cuándo sale | Código |
| --- | --- | --- | --- | --- |
| Nueva reserva (`admin_new_booking`) | Todo el staff | Reserva online **(también con la seña pendiente, que puede caerse a los 6 min)** o por el bot | Al instante | `booking.service.ts:964`, `booking.whatsapp.ts:266` |
| Transferencia no acreditada, turno liberado (`admin_transfer_expired`) | Todo el staff | Seña por transferencia 48 h "en proceso" sin acreditarse | Al instante | `booking.expiry.ts:261` |
| Pago tardío / seña cobrada dos veces (`admin_late_payment`) | Todo el staff | Entra un pago de un turno ya liberado o ya pagado | Al instante | `payment.service.ts:770`, `:847` |
| Reembolso hecho desde Mercado Pago (`admin_external_refund_detected`) | Solo dueño | Webhook: devolución hecha fuera de TurnoGol | Al instante | `payment.service.ts:491` |
| Devolución pendiente hace 7 días (`admin_refund_pending_reminder`) | Todo el staff | Devolución sin resolver; una vez por devolución | Diario 09:00 ART | `retry-refunds.worker.ts:99` |
| MercadoPago se desconectó (`staff_alert`) | Solo dueño | Token muerto detectado | Al instante | `mp-connection.service.ts:90` |
| WhatsApp: te necesitan en un chat (`staff_alert`) | Todo el staff | El bot pasa un chat a una persona | Al instante | `whatsapp-bot.tools.ts:921` |
| Resumen semanal (`daily_summary`) | Solo dueño, opt-in | Lunes, si la semana tuvo ingresos | Lunes desde 08:00 ART | `daily-summary.worker.ts:122` |

### Mails de plan y cuenta

Tabla de lo que sale hoy (a quién va, ver [avisos.md](avisos.md): desde el 2026-12-15 es solo el dueño).

| Aviso | Qué lo dispara | Cuándo sale | Código |
| --- | --- | --- | --- |
| Bienvenida a la prueba (`trial_welcome`) | Alta del complejo | Al instante | `tenant.service.ts:171` |
| Te quedan 7 o 1 días de prueba (`trial_ending`) | Barrido diario | 08:00 ART | `expire-trials.worker.ts:101` |
| Terminó tu prueba (`trial_expired`) | Barrido diario | 08:00 ART | `expire-trials.worker.ts:206` |
| Te faltó un paso para configurar (`onboarding_abandoned`) | 24 h sin terminar el alta; una vez | Barrido horario | `onboarding-abandonment.worker.ts:76` |
| Suscripción activada o renovada (`subscription_activated`, `subscription_renewed`) | Pago aprobado o reconciliación | Al instante / horario | `dunning.service.ts:463`, `reconcile-subscriptions.worker.ts:556` |
| Cancelaste tu suscripción (`subscription_canceled`) | El dueño cancela | Al instante | `billing.service.ts:1103` |
| Problema con tu pago (`dunning_payment_failed`) | Pago rechazado | Al instante | `dunning.service.ts:220` |
| Cuenta suspendida (`subscription_suspended`) | 7 días de mora | 13:00 ART | `dunning-retry.worker.ts:154` |
| El plan no está activo (`plan_not_active`) | 14 días suspendido, o cancelada ya vencida | 13:00 ART | `dunning-retry.worker.ts:185`, `:252` |
| Eliminación programada (`tenant_deletion_warning`) | 90 días bloqueado (circuito viejo) | 13:00 ART | `dunning-retry.worker.ts:219` |

### Mails de acceso (no pasan por `notifications`)

| Aviso | Quién | Código |
| --- | --- | --- |
| Link de ingreso del jugador (Magic Link) | Jugador | `auth.service.ts`; plantilla `supabase/templates/magic_link.html` |
| Recuperar contraseña, invitación al equipo, confirmación de cuenta | Staff | `forgot-password/actions.ts`, `settings/equipo/actions.ts`; `supabase/config.toml` |
| Confirmá tu mail | Dueño | `src/modules/auth/email-verification.service.ts` (Resend directo) |

### WhatsApp que sale hoy

| Aviso | De qué número | Quién lo recibe | Código |
| --- | --- | --- | --- |
| Seña acreditada, link de pago vencido, devolución (3 avisos del bot) | Del complejo | Cliente que reservó por chat, aunque no tenga cuenta | `whatsapp-bot.notices.ts:63` |
| Alerta de derivación (plantilla `turnogol_alerta_derivacion`) | De TurnoGol | Un único número de la variable `WHATSAPP_OWNER_ALERT_PHONE`, no un dato por complejo. **Dormida desde el 2026-12-01** (se borró la variable en Railway, según [avisos.md](avisos.md); no se verificó acá) | `whatsapp-bot.tools.ts:855` |

No existe hoy ningún aviso de TurnoGol al complejo desde el número propio.

### Alertas internas a TurnoGol

Mail a los super admins activos, con dedupe en `ops_alerts` (`src/modules/super-admin/ops-alerts.service.ts`). No son del complejo ni del jugador.

- **Bot de WhatsApp:** cupo de mensajes al 80 % y al 100 %, mensajes sin contestar, el bot falló y pausó chats, el webhook rechaza mensajes (`whatsapp-ops-alerts.service.ts`, barrido cada 5 min).
- **Números de WhatsApp:** hace horas que no llega nada, caído, degradado o "no pudimos revisar".
- **Plus y cobros:** pago que no coincide, devolución o contracargo, débito que no refleja Plus, complejo con más canchas de las que paga (`plus.service.ts`, `reconcile-subscriptions.worker.ts`).
- **Solo Sentry (sin mail):** servicio degradado (`health-ping.worker.ts`), desfasaje contable (`reconcile-accounting-drift.worker.ts`).

### Lo que hoy solo se ve al abrir la pantalla

**Panel del complejo:** Hoy → "Necesita tu atención" (MercadoPago desconectado, seña rechazada, devoluciones pendientes) y "Mientras no estabas" (reservas online, señas acreditadas, cancelaciones desde la última visita, con `last_staff_seen_at`) en `src/modules/home/home.service.ts`; la grilla en vivo (`use-booking-realtime.ts`); puntos rojos del menú (canchas sin foto, perfil incompleto); bandas de estado (pago vencido, cuenta pausada, prueba terminada, servicio degradado, confirmá tu mail); devoluciones pendientes en `/caja/cuentas`.

**Portal del jugador:** Mis reservas (estado de cada turno, contador de próximos, contacto para la devolución) y el aviso antes de cancelar cuando faltan menos de 24 h.

**RIVAL:** "Pedido enviado" en Mis partidos; "Subió X del banco" en La cancha; cargar el resultado es un botón que existe 7 días desde la hora del partido y no avisa a nadie (`src/modules/rival/post-match.ts`).

## Por qué

- **Respaldo por mail, sin duplicar (2026-12-15):** la mayoría de los jugadores va a seguir usando la web sin la app; el mail es el canal de todos hasta que instalen la app. Con la app y el permiso, un aviso por mail además de la notificación es ruido.
- **Comprobantes, cuenta, legal y plata siguen en mail:** son el registro que la persona guarda y no depende de que tenga la app instalada o el permiso dado.
- **Pocos avisos suenan:** poco ruido es regla de RIVAL y del panel. Suena solo lo que cambia un turno cercano (jugador) y lo que alguien tiene que ver ya (complejo).
- **"Primera reserva del día" sin WhatsApp (2026-12-15):** Lazar dijo que es la notificación que más le gustaba y que no cree que se haga por WhatsApp. Se ahorra construir el envío, aprobar la plantilla Utility en Meta y pagar un mensaje por día. Deja sin efecto la propuesta del 2026-12-01 y conserva el seguimiento de la prueba por WhatsApp.
- **Horario silencioso según el aviso (decisión del 2026-12-13, reconfirmada el 2026-12-15 para la app):** la plata no espera a la mañana; lo demás sí.
- **Plan y plata solo al dueño:** el encargado no ve Configuración ni facturación y no puede resolver un cobro fallido.

## Lo que ya no es así

- La propuesta del 2026-12-01 de avisar la "primera reserva del día" por WhatsApp desde el número de TurnoGol: **descartada el 2026-12-15.** `staff_agenda_state` se había conservado para eso y queda sin uso; se decide su destino con la app.
- "La cancelación del jugador y la reprogramación por el bot no avisan al complejo" ([avisos.md](avisos.md)): vale hasta la app. Con la app, la cancelación es urgente y la reprogramación del bot es importante.

## No decidido / falta construir

Decidido el 2026-12-15 y sin construir:

### Cómo se clasifica

| Categoría | Qué significa para quien lo recibe |
| --- | --- |
| **URGENTE** | Suena y queda fijo hasta que lo toca. |
| **IMPORTANTE** | Llega sin sonar y queda en la bandeja del teléfono. |
| **EN LA APP** | Solo punto rojo, contador o banda dentro de la app. No sale del teléfono. |
| **MAIL** | Se queda en mail con o sin app: comprobantes, cuenta, legal, plata. |
| **NADA** | Hoy no avisa y no hace falta que avise. |

Leyenda de las tablas: **A** = aprobado por Lazar el 2026-12-15 · **P** = propuesto por defecto, sin pregunta.

### Reglas aprobadas (Lazar, 2026-12-15)

1. **Respaldo sin duplicar.** Con la app y el permiso dado, el aviso va **solo** por notificación. Sin app o sin permiso, sale el mail de siempre. Los comprobantes, la cuenta, lo legal y la plata van **siempre** por mail. Excepción: pago fallido y cuenta suspendida van por mail **y además** como aviso sin sonar en la app del dueño.
2. **Qué suena, jugador.** Solo lo que cambia un turno cercano: el complejo cancela o mueve un turno que empieza en **menos de 24 h**, y el recordatorio de **2 h** antes. Lo demás llega sin sonar.
3. **Qué suena, complejo.** Reserva online nueva, cancelación del jugador, "te necesitan en un chat" del bot y MercadoPago desconectado. Pago tardío, transferencia vencida y devoluciones llegan sin sonar.
4. **Silencio.** Jugador: de 00 a 08 (hora Argentina) nada suena ni llega; espera y sale a las 8. Complejo: **según el aviso**, como decidió el 2026-12-13 y reconfirmó el 2026-12-15: lo que es plata o corta un servicio sale al instante, también de noche (sin sonar si es IMPORTANTE); lo que puede esperar (reserva nueva, cancelación del jugador y el resto) espera hasta las 08:00. La misma regla vale para los mails de hoy cuando se construya.
5. **Postulantes.** Se postulan varios a un partido o aviso: avisa **solo el primero**; los demás aparecen con un punto rojo adentro.
6. **Plan y plata, solo al dueño**, en mails y en la app. Se corrige ya en los mails (PR aparte, ver [avisos.md](avisos.md)).
7. **Los cuatro avisos de RIVAL que hoy están solo en pantalla pasan a notificación:** el complejo movió o canceló el turno, falta cargar el resultado, el otro capitán tiene que confirmar y falta armar la fecha del Fijo.
8. **WhatsApp de TurnoGol al complejo:** la "primera reserva del día" no va por WhatsApp; con la app es una notificación importante, sin sonar, todos los días a las 8:00, y sin app no hay aviso. El seguimiento de la prueba de 30 días **sigue por WhatsApp** (no es operativo y quien prueba no tiene la app).
9. **Reserva online nueva avisa al confirmarse** (seña acreditada, o apenas reserva si no lleva seña); si la seña se cae a los 6 minutos no suena nada. El mail de hoy no cambia.
10. **"Se canceló el partido" (RIVAL):** urgente si el partido es en menos de 24 h; si no, importante.
11. **Alertas internas de TurnoGol:** las que cortan un servicio (número de WhatsApp caído o degradado, bot pausado por error) también llegan como notificación. El resto sigue solo por mail.
12. **Reprogramación hecha por el bot:** importante para el complejo.
13. **Pase a humano del bot ("te necesitan en un chat"):** a todo el staff, dueño y encargado.

**Reglas propuestas por defecto (P):**

- **Apagar, jugador:** dos interruptores, "Mis turnos" y "RIVAL". Lo que cambia un turno ya reservado por el complejo no se apaga.
- **Apagar, complejo:** cada persona decide en su teléfono: "Reservas y cancelaciones", "Bot de WhatsApp" y "Plata" (solo dueño). MercadoPago desconectado y pago fallido o suspensión del plan no se apagan.
- **Sin datos personales en la pantalla bloqueada:** ni teléfono ni nombre completo.
- **Un aviso, un registro:** el canal se decide al enviar; nunca por dos canales (salvo la excepción de la regla 1).

### Jugador (portal)

| Aviso | Categoría | Por qué | Silencio / agrupa | Se apaga | Sin app o sin permiso |
| --- | --- | --- | --- | --- | --- |
| Reserva confirmada | MAIL (A) | Es el comprobante; el jugador está en la pantalla cuando reserva | n/c | No | Igual: mail |
| Reserva cancelada (la hizo él, o el staff a su pedido) | MAIL (A) | Comprobante de lo que él mismo hizo | n/c | No | Igual: mail |
| Devolución de tu seña en curso | MAIL (A) | Plata | n/c | No | Igual: mail |
| El complejo canceló tu turno | URGENTE si empieza en menos de 24 h; si no, IMPORTANTE (A) | Cambia lo que va a hacer | 00–08 espera | No (P) | Mail, como hoy. La pantalla del turno tiene que mostrar el estado de la seña, porque la notificación reemplaza al mail que lo contaba |
| El complejo movió tu turno | URGENTE si empieza en menos de 24 h; si no, IMPORTANTE (A) | Ídem | 00–08 espera | No (P) | Mail, como hoy |
| Recordatorio 24 h antes | IMPORTANTE (A) | Útil, no crítico | 00–08 espera. No se manda pegado al de 2 h | "Mis turnos" (P) | **Nada**: vetado en la web (2026-11-27) |
| Recordatorio 2 h antes | URGENTE (A) | Es lo que evita el faltazo | 00–08 espera | "Mis turnos" (P) | **Nada** |
| Tu reserva expiró (sin seña) | EN LA APP (P) | Se ve en Mis reservas; casi siempre el jugador ya se fue a propósito | n/c | n/c | Mail, como hoy |
| Link de ingreso, recuperar contraseña | MAIL (P) | Cuenta y seguridad | n/c | No | Igual: mail |
| Avisos del bot por WhatsApp (seña acreditada, link vencido) | Se quedan en WhatsApp (P) | Es el chat donde reservó y puede no tener cuenta | n/c | No | n/c |
| Ausencia, baneo, penalidad por cancelar tarde | NADA (P) | Lo negativo nunca se publica ni se empuja | n/c | n/c | n/c |

### RIVAL (jugador)

| Aviso | Categoría | Por qué | Silencio / agrupa | Se apaga | Sin app o sin permiso |
| --- | --- | --- | --- | --- | --- |
| Se postuló alguien a tu partido (tablón v1) | IMPORTANTE (A) | Hay que decidir, pero no es urgente | Solo el primero; el resto con punto rojo adentro (A). **Hoy es un mail por pedido** | "RIVAL" (P) | Mail, como hoy |
| Se postuló el primero a tu aviso de búsqueda (Sprint 3) | IMPORTANTE (A) | Ídem | Solo el primero (ya decidido) | "RIVAL" (P) | Mail (decidido el 15/12) |
| Te aceptaron (tablón v1) | IMPORTANTE (A) | Es la respuesta que esperabas | 00–08 espera | "RIVAL" (P) | Mail |
| Te aceptaron en un aviso de búsqueda (Sprint 3) | IMPORTANTE (A) | Ídem; no tenés otra forma de enterarte | 00–08 espera | "RIVAL" (P) | Mail (decidido el 15/12) |
| Subiste del banco a titular | IMPORTANTE (P) | Tenés que ir, pero no cambia un turno ya tuyo | 00–08 espera | "RIVAL" (P) | Mail |
| Se canceló el partido | URGENTE si es en menos de 24 h; si no, IMPORTANTE (A) | Evita ir a la cancha por nada | 00–08 espera | "RIVAL" (P) | Mail |
| Hay un partido nuevo en un complejo que seguís | IMPORTANTE (P) | Lo pediste vos, por complejo | Ya limitado a uno por día y jugador | Ya hay baja por complejo, y "RIVAL" | Mail, con "Dejar de recibirlos" |
| El complejo movió o canceló el turno del partido o del Fijo | URGENTE si es en menos de 24 h; si no, IMPORTANTE (A) | Afecta a todo el grupo | 00–08 espera. Un solo aviso por cambio, a todos los del grupo | No (P) | **Sin mail** (decisión de Lazar). Queda la pantalla y "Avisar al grupo" por WhatsApp |
| Falta cargar el resultado | IMPORTANTE (A) | Sin resultado no hay tabla | Una sola vez, al día siguiente del partido, solo a quien puede cargarlo (P) | "RIVAL" (P) | Solo la banda en pantalla |
| El otro capitán tiene que confirmar | IMPORTANTE (A) | Sin confirmación no es oficial | Una sola vez, solo al otro capitán (P) | "RIVAL" (P) | Solo la banda en pantalla |
| Falta armar la fecha del Fijo | IMPORTANTE (A) | Sin fecha no hay partido | Como mucho una por Fijo por semana, al admin (P) | "RIVAL" (P) | Solo la banda en pantalla |
| Rechazo de un pedido, baja del plantel | NADA (decisión previa) | Poco ruido; lo negativo no se empuja | n/c | n/c | n/c |

Las filas marcadas "Sprint 3" son del plan de RIVAL Fase 1, Sprint 3 (decisión del 2026-12-15, todavía sin mergear): ver [rival.md](rival.md) cuando entre.

### Complejo (dueño y encargado)

"Al instante" = sale aunque sea de noche (si es IMPORTANTE, llega sin sonar). "Espera 08:00" = si cae entre 00 y 08, se difiere a las 8.

| Aviso | Quién | Categoría | Por qué | Silencio / agrupa | Se apaga | Sin app o sin permiso |
| --- | --- | --- | --- | --- | --- | --- |
| Reserva online nueva | Todo el staff | URGENTE (A) | Hay alguien esperando que lo vean | Avisa **al confirmarse** (A). Espera 08:00 (A). Si entran varias de noche, un solo aviso a las 8 (P). Sin nombre ni teléfono (P) | "Reservas y cancelaciones" (P) | Mail al crear la reserva, como hoy |
| Cancelación del jugador | Todo el staff | URGENTE (A) | El turno vuelve a estar libre y se puede revender | Espera 08:00 (A) | "Reservas y cancelaciones" (P) | Hoy no avisa; sin app sigue sin aviso (Hoy y la grilla) |
| Reprogramación hecha por el bot | Todo el staff | IMPORTANTE (A) | Es un cambio en un turno que el staff no hizo | Espera 08:00 (A) | "Reservas y cancelaciones" (P) | Hoy no avisa; sin app sigue sin aviso (grilla) |
| "Te necesitan en un chat" (bot) | Todo el staff (A) | URGENTE (A) | Hay un cliente esperando a una persona | Espera 08:00 (A) | "Bot de WhatsApp" (P) | Mail. La alerta por WhatsApp al dueño (hoy dormida) se reemplaza por la notificación (P) |
| MercadoPago se desconectó | Solo dueño | URGENTE (A) | Cada reserva online sin seña es plata perdida | **Al instante** (A) | **No** (P) | Mail y banda en Hoy |
| Pago tardío / seña cobrada dos veces | Todo el staff | IMPORTANTE (A) | Hay plata para devolver, pero no es de minutos | **Al instante**, sin sonar (A) | "Plata" (P) | Mail |
| Transferencia no acreditada, turno liberado | Todo el staff | IMPORTANTE (A) | Informa algo que ya pasó | Al instante, sin sonar (P) | "Reservas" (P) | Mail |
| Reembolso hecho desde Mercado Pago | Solo dueño | IMPORTANTE (A) | Plata; informa algo ya hecho | Al instante, sin sonar (P) | "Plata" (P) | Mail |
| Devolución pendiente hace 7 días | Todo el staff | IMPORTANTE (A) | Recordatorio de algo que se está demorando | Una vez por devolución; sale a las 09:00 (ya hoy) | "Plata" (P) | Mail |
| Primera reserva del día | Todo el staff | IMPORTANTE, sin sonar (A) | Informa, no exige acción | Todos los días a las 08:00 (A); una por día | "Reservas" (P) | **Nada** (A): ni mail ni WhatsApp |
| Resumen semanal | Solo dueño, opt-in | MAIL (P) | Es un informe con números; no cabe en una notificación | Lunes 08:00 | Ya tiene opt-in | Igual: mail |
| Prueba por terminar (7 y 1 días), terminó la prueba, plan no activo, eliminación programada | **Solo dueño** (A) | MAIL (A) | Cuenta y plata | n/c | No | Igual: mail |
| Pago fallido, cuenta suspendida | **Solo dueño** (A) | MAIL **y** IMPORTANTE en la app (A) | Cortan el servicio: se tolera el duplicado a propósito | Al instante, sin sonar (P) | No (P) | Mail |
| Suscripción activada, renovada o cancelada; bienvenida; alta sin terminar | **Solo dueño** (A) | MAIL (A) | Comprobantes y cuenta | n/c | No | Igual: mail |
| Acceso (invitación, recuperar contraseña, confirmá tu mail) | Quien corresponda | MAIL (P) | Seguridad | n/c | No | Igual: mail |
| Hoy → "Necesita tu atención" y "Mientras no estabas" | Todo el staff | EN LA APP (P) | Es el tablero; el ícono de la app puede mostrar el total de "necesita tu atención" | n/c | n/c | Igual |
| Seguimiento de la prueba de 30 días | Dueño en prueba | WhatsApp (A) | Todavía no tiene la app | Tope por complejo (decisión del 2026-12-01) | n/c | n/c |

### Internos de TurnoGol

Siguen por mail a los super admins y por Sentry. **Las que cortan un servicio también llegan como notificación en la app (A):** número de WhatsApp caído o degradado y bot pausado por error. La categoría no se preguntó: se propone IMPORTANTE (P). Cupo de mensajes, pagos de Plus que no coinciden y contracargos siguen solo por mail.

### Todavía abierto

- **Categoría de las alertas internas que cortan un servicio:** se propone IMPORTANTE, sin preguntar.
- **Textos legales de RIVAL:** las reglas publicadas prometen "un solo mail" y el Sprint 3 las cambia a "tres casos". Con notificaciones hay que revisarlas de nuevo; ninguna puede prometer notificaciones antes de que exista la app.
- **Recordatorio de turno al jugador:** vetado en la web (2026-11-27); en la app es idea de Lazar (24 h y 2 h antes, ver la tabla del jugador). No se manda por mail ni WhatsApp a quien no tenga la app.

### Qué dejar preparado antes de la app

Nada de esto se hace hoy. Es lo que, si está pensado antes, evita rehacer los avisos.

1. **Un catálogo único de avisos.** Hoy cada aviso se arma con un `templateName` y un `triggerEvent` sueltos en unos 20 archivos. Un catálogo (id, destinatario, categoría, interruptor, destino en la app, respaldo) es la fuente de la que salen el canal, el silencio y los interruptores.
2. **Un solo lugar que decide el canal.** Casi todo ya pasa por `notification.service.ts` y `send-email.worker.ts`. Falta que ese punto lea la categoría y decida notificación o mail, sin duplicar. Los envíos directos por Resend (verificación, alertas internas, Supabase) quedan afuera a propósito.
3. **El silencio en un solo lugar.** Hoy vive solo en RIVAL, difiriendo un job. La tabla `notifications` ya tiene `available_at` y `expires_at`, que los mails no usan; ponerlos al encolar sirve para todos (`quiet-hours.ts` ya calcula la hora de salida). Hay que poder elegir por aviso entre "al instante" y "espera 08:00".
4. **Dispositivos y preferencias.** Tablas nuevas (token del dispositivo, plataforma, permiso, última vez visto; preferencia por persona y por categoría) con su régimen de RLS según `.claude/rules/tablas-y-rls.md`. No se reusan las `push_*` que se van a bajar. Con eso se sabe si alguien "tiene la app" para el respaldo por mail.
5. **Idempotencia por evento y canal.** El índice único `(tenant_id, recipient_id, channel, event_key)` ya existe y nadie escribe `event_key`. Es la base para que un aviso no salga por dos canales.
6. **Destinatario por rol en el catálogo.** `onlyRole` hoy se pasa a mano en cada emisor; "solo dueño" tiene que ser una propiedad del aviso.
7. **Detectar los pendientes derivados.** "Falta cargar el resultado", "el otro capitán tiene que confirmar" y "falta armar la fecha del Fijo" hoy se calculan al leer la pantalla. Para avisarlos una sola vez hace falta algo que detecte que pasó a estar pendiente y deje una marca: una cola o un barrido nuevo, que se diseña cuando se construya la app.
8. **Destino de cada aviso.** `appLink` (`src/modules/notifications/templates/app-link.ts`) ya arma links; cada aviso tiene que abrir su pantalla exacta.
9. **Textos.** Pasarlos por la skill `turnogol-copy`, cortos, sin teléfono ni nombre completo en la pantalla bloqueada.
10. **Medición desde el día uno.**

### Cómo medir si cada aviso está en la categoría correcta

Registrar por aviso: enviado, entregado, abierto, tiempo hasta abrir y cuántos lo apagan. A las 4 semanas de uso real, revisar con Lazar:

- Un URGENTE que casi nadie abre en menos de una hora, o que muchos apagan, baja a IMPORTANTE.
- Un IMPORTANTE que se abre en minutos y termina en una acción (aceptar, cargar resultado, cobrar) sube a URGENTE.
- Un aviso que se apaga más del 20 % de las veces se agrupa o se pasa a EN LA APP.
