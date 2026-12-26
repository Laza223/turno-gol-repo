---
tema: Avisos al complejo y notificaciones
verificado: 2026-12-26
codigo:
  - src/modules/notifications/
  - src/modules/home/
  - src/components/dashboard/NeedsAttention.tsx
  - src/shared/jobs/workers/send-email.worker.ts
  - src/shared/jobs/workers/daily-summary.worker.ts
  - src/shared/jobs/workers/expire-trials.worker.ts
  - src/shared/jobs/workers/dunning-retry.worker.ts
  - src/shared/jobs/workers/lifecycle-emails.worker.ts
  - src/shared/jobs/workers/onboarding-abandonment.worker.ts
  - src/shared/jobs/workers/retry-refunds.worker.ts
  - src/modules/whatsapp-bot/whatsapp-bot.tools.ts
  - src/modules/payments/mp-connection.service.ts
  - public/sw.js
---
# Avisos al complejo y notificaciones

> Fuente de verdad sobre avisos y notificaciones. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR.

## Qué es

Cómo se entera el complejo de lo que pasa: el bloque "Necesita tu atención" de Hoy, los mails que le llegan y, más adelante, avisos por WhatsApp desde el número de TurnoGol. No hay push web: hoy el canal es el mail.

## Cómo funciona hoy

### Bloque "Necesita tu atención" en Hoy

Lista cerrada de tres alertas (`ATTENTION_PRIORITY` en src/modules/home/home.lib.ts). Para sumar una hay que decidirlo por escrito (taxonomía en decisión del 2026-08-02).

| Prioridad | Alerta | Tipo | Cuándo aparece | Botón |
|---|---|---|---|---|
| P1 | MercadoPago desconectado | `mp_disconnected` | `tenants.mp_disconnected_at` no es nulo; se va sola al reconectar | Dueño: "Reconectar" (/api/mp/oauth-start). Encargado: texto "Avisale al dueño para que lo reconecte" |
| P2 | Devoluciones de seña pendientes | `pending_refunds` | Un solo ítem por complejo con cantidad y total; cuenta todos los pagos `type='refund'` y `status='pending'`, sin filtro de fecha | "Ver devoluciones" (/caja/cuentas) |
| P3 | Seña que falló | `failed_deposit` | Al instante: pago `type='deposit'` en `rejected` o `canceled`, solo si es el pago activo de la reserva y se creó dentro del día operativo | "Ver reserva" |

- Orden: primero prioridad (P1 a P3) y, dentro de cada una, la más vieja primero. (src/modules/home/home.lib.ts)
- Con MercadoPago desconectado la reserva online entra sin seña. El dueño lo ve en Hoy, en Configuración y por mail. Es la única alerta "destructive". (src/components/dashboard/NeedsAttention.tsx, src/modules/payments/mp-connection.service.ts)
- Si no hay nada para atender, el bloque no dibuja nada.
- Un turno terminado con saldo no es alerta: sale en rojo en Hoy, en la fila de su cancha con "Cobrar $X" (src/components/dashboard/CourtBoard.tsx), y en la grilla como "No cobrado", también en rojo (`PENDING_CHARGE_BADGE`, src/lib/booking/slot-visual.ts). Nunca como deuda.
- Hoy también tiene el feed "Mientras no estabas" (reservas online, cancelaciones, señas pagadas). No existe una campana de notificaciones internas. (src/components/dashboard/WhileYouWereAway.tsx)

### Mails al complejo

| Disparador | Mail | A quién |
|---|---|---|
| Reserva nueva del portal o del bot, al crearse (con seña, antes de que se pague) | `admin_new_booking` | Todo el staff activo (admin y encargado) |
| Pago tardío, duplicado o que llegó sobre una seña anotada a mano | `admin_late_payment` | Todo el staff activo |
| Reembolso hecho por fuera en MercadoPago (o pago online devuelto sobre una seña anotada a mano) | `admin_external_refund_detected` | Solo admin |
| Transferencia que no se acreditó y venció | `admin_transfer_expired` | Todo el staff activo |
| Devolución de seña pendiente hace 7 días (un solo recordatorio por devolución) | `admin_refund_pending_reminder` | Todo el staff activo |
| MercadoPago desconectado | `staff_alert` | Solo admin |
| El bot de WhatsApp pasa un chat a humano | `staff_alert` | Todo el staff activo |
| Plan y cuenta: bienvenida, prueba por vencer (7 días y 1 día antes) o terminada, alta sin terminar (a las 24 h), plan activado, renovado o cancelado, cobro fallido y recordatorios de mora, cuenta suspendida, plan no activo, eliminación programada | su template | Solo admin (el dueño) |
| Seguimiento (`lifecycle-emails`, una corrida diaria): en la prueba según lo que falta, aviso del primer débito, después de quedar sin plan y renovación anual | `trial_followup`, `trial_first_charge`, `expired_followup`, `annual_renewal` | Solo admin |
| Resumen semanal (opt-in) | `daily_summary` (template) | Solo admin |

- `enqueueTenantOwnerNotification` manda a todo el staff activo del complejo (hasta 5 personas) salvo que se pase `onlyRole` (src/modules/notifications/notification.service.ts). Van únicamente al admin: el reembolso externo, MP desconectado, el resumen semanal y todos los mails de plan y cuenta de la tabla de arriba. Lo operativo (reserva nueva, transferencia vencida, pago tardío, devolución pendiente, pase a humano del bot) sigue a todo el staff.
- Anti-repetición: `enqueueTenantOwnerNotification` acepta `eventKey` (columna `notifications.event_key`, índice único por complejo, destinatario y canal, migración 107). Con clave, encolar dos veces el mismo evento no inserta la segunda fila. Lo usan el mail de cobro rechazado, los recordatorios de mora de los días 3 y 6 (uno por mora cada uno) y los de seguimiento de `lifecycle-emails` (prueba, primer débito, plan no activo y renovación anual; detalle en [plan-y-suscripcion.md](plan-y-suscripcion.md)).
- Un aviso con `onlyRole` y ningún staff activo con ese rol no se manda a otro rol: queda un `logger.error` (llega a Sentry) con el complejo y la plantilla. La pantalla de Equipo no deja desactivar al último admin, así que es un estado roto. El saludo ("Hola …") sale del admin más antiguo, no de cualquier staff.
- La cancelación del jugador y la reprogramación por el bot no avisan al complejo: se ven en la grilla.
- `admin_new_booking` sale al crear la reserva (src/modules/bookings/booking.service.ts, src/modules/bookings/booking.whatsapp.ts): si tiene seña, el complejo se entera antes del pago y el asunto igual dice "Nueva reserva".

### Mails al jugador

- Solo si la reserva tiene `player_id` (las manuales sin jugador y las del bot no mandan mail; al que reservó por el bot el chat le avisa solo lo de la seña, no una cancelación ni un cambio de horario hecho por el complejo).
- Al confirmarse una reserva online, ya sea al crearse sin seña o al acreditarse el pago (`booking_confirmed`; la que carga el staff y la seña que el staff confirma a mano no mandan confirmación), al cancelarse (`booking_canceled`, o `booking_canceled_by_complex` si cancela el complejo), al cambiar el horario (`booking_rescheduled`), al vencerse la seña (`deposit_expired`) y cuando su seña llegó tarde o pagó dos veces y queda anotada la devolución (`player_late_payment_refunded`).
- RIVAL tiene mails propios al jugador (`rival_*`, ver [rival.md](rival.md)).
- Los interruptores `notify_email` / `notify_push` se sacaron (las columnas quedan en la base, sin uso).
- No existe un template de "deuda por no-show": el no-show no es deuda.
- Hay más de 30 templates en src/modules/notifications/templates (trial_expired, staff_alert, rival_*, booking_rescheduled, plan_not_active, etc.).

### Resumen semanal

- Sale los lunes ~08:00 ART con la semana operativa lun-dom que cerró. No sale si la semana dio $0 de ingresos.
- Es opt-in (`settings.weekly_summary_email_opt_in`), solo por mail, solo al admin (el encargado no ve Reportes).
- Cuelga del cron por minuto de `daily-summary.worker.ts`, con trigger `weekly_summary.sweep`. No duplica si ya hay uno de la misma semana o de los últimos 6 días. (src/shared/jobs/workers/daily-summary.worker.ts)

### Envío de mail

- Proveedor: Resend, encapsulado en src/modules/notifications/email.provider.ts. Remitente "TurnoGol <no-reply@turnogol.app>". Clave `RESEND_API_KEY` obligatoria. No hay variable `FROM_EMAIL` ni webhook de rebotes.
- Los templates son módulos TypeScript propios (no React Email).
- El magic link del jugador y la confirmación de alta del staff salen por Supabase Auth, no por Resend.
- Los mails se encolan en la tabla `notifications` dentro de la transacción del evento y se despachan después del commit. Si el despacho falla, el barrido de `send-email` (cron cada minuto) los levanta. (src/shared/jobs/workers/send-email.worker.ts)
- Reintentos: 3 intentos (`MAX_ATTEMPTS = 3`); los jobs tienen `retryLimit` 3 con 60 s y backoff (src/shared/jobs/definitions.ts). No hay estado `bounced`, ni tope de mails por hora, ni SMS, ni opt-out general.
- Si Resend se cae, los mensajes quedan `queued` en `notifications` y el barrido los reenvía; las reservas igual se crean. Para diagnosticar: SELECT sobre `notifications` o sobre `pgboss_v12.job` con `name='send-email'`.
- Registro: `notifications` tiene `recipient_type` (player / staff / tenant_owner), `status` (queued / sending / sent / delivered / failed) y `audit_actor_type` (staff / player / system). El enum `notification_channel` tiene dos valores, `email` y `push`, pero hoy solo se envía email. (src/shared/db/schema/enums.ts)
- Entregabilidad (depende de Resend y del DNS, no del código): dominio propio turnogol.app con SPF, DKIM y DMARC (`p=none` al inicio, endurecer con las semanas). Un dominio nuevo no tiene reputación: conviene enviar solo mail legítimo durante 2 a 4 semanas, sin listas ni envíos masivos.

### Horario silencioso

- `src/modules/notifications/quiet-hours.ts` difiere un envío de madrugada (00 a 08) a las 08:00 locales con `startAfter` (nunca con sleep). Hoy lo usa solo el mail de RIVAL (src/modules/rival/rival-mail.service.ts).
- Los mails al staff hoy salen al instante, a cualquier hora.

### Bot de WhatsApp: pase a humano

- Además del mail `staff_alert`, el código puede avisar por WhatsApp al celular del dueño con la plantilla Utility `turnogol_alerta_derivacion` (es_AR) si hay un número en `WHATSAPP_OWNER_ALERT_PHONE` (y `KAPSO_ALERTS_PHONE_NUMBER_ID` opcional para otro remitente). Ese camino está dormido: el 2026-12-01 se cortó borrando la variable en Railway. La columna `whatsapp_connections.owner_alert_phone` existe pero el turno del bot no la lee todavía. (src/modules/whatsapp-bot/whatsapp-bot.tools.ts, src/modules/whatsapp-bot/whatsapp-bot.turn.ts)

### Restos del push

- `public/sw.js` es un apagador: da de baja la suscripción y se desinstala solo. Se borra después del 2027-02-01. Instalar TurnoGol en el celular (manifest e íconos) sigue andando. (src/app/manifest.ts)
- Tablas sin escritores, a bajar con una migración aparte (expand & contract, todavía no existe): `push_subscriptions`, `player_push_subscriptions`, `push_send_log`, `player_reminder_sends`. La anonimización ARCO sigue borrando `player_push_subscriptions` (src/modules/players/player.anonymization.ts). El enum `notification_channel` conserva el valor `push`.
- `staff_agenda_state` (PK `tenant_id`, con RLS; guarda `operating_date`, `first_booking_id`, `first_starts_at`, `revision`, `started`, sin datos de personas) se conserva para el aviso de "primera reserva del día" por WhatsApp. Hoy solo está el schema, nadie escribe. (src/shared/db/schema/staff-agenda-state.ts)

## Por qué

- **Sin push web (2026-12-01):** nunca anduvo de forma confiable. Se eliminó entero, para staff y jugador. El push vuelve solo con la app nativa. No reintroducir service worker, VAPID ni carteles de permiso, ni prometer notificaciones push en textos (decisión del 2026-12-01).
- **Sin recordatorio de turno al jugador (2026-11-27):** ni 24 h ni 2 h. Desde el 2026-12-15 está decidido para la app nativa, sin construir ([app-jugador](app-jugador.md)). No existe template ni worker, y el bot no habilita recordatorios por template.
- **La caja del día se eliminó (2026-09-11)** y con ella su alerta y el mail asociado.
- **"Turno terminado sin cobrar" dejó de ser alerta (2026-09-19):** pasó a "Cobrar ahora".
- **Horario silencioso según el aviso (decisión 2026-12-13):** ver "No decidido / falta construir".
- **Plan y plata, solo al dueño (2026-12-15):** el encargado no entra a Ajustes ni a la facturación y no puede hacer nada con un cobro fallido o una prueba por terminar, así que esos mails van solo al `admin`. El pase a humano del bot y lo operativo siguen a todo el staff porque el encargado atiende el mostrador. Con la app nativa, "pago fallido" y "cuenta suspendida" van además como aviso sin sonar al dueño; hasta entonces el canal es solo el mail.

## Lo que ya no es así

- Los mails de plan y cuenta (prueba, alta sin terminar, activación, renovación, cancelación, cobro fallido, suspensión, plan no activo, eliminación programada) llegaban también al encargado: desde el 2026-12-15 llegan solo al dueño.
- Push web al complejo y al jugador (carteles de permiso, pantalla /notificaciones, rutas /api/*/push, VAPID, dependencia `web-push`, workers `push-send` y `player-reminders`, agenda del staff por push): eliminado el 2026-12-01.
- Plan de notificaciones confiables del 2026-11-06 (push preferido con backup por mail, outbox, flag `staff_notifications_v2`, recibos en /api/public/push/receipt): superado el 2026-12-01; no existe nada de eso.
- Push urgente del 2026-11-16 y push al jugador con recordatorio 24 h y 2 h: superados por el fin del push y por el veto de recordatorios.
- Cartel de avisos push del panel mobile (2026-11-17): eliminado el 2026-12-01.
- Horario silencioso del push al staff (`push-quiet-hours.ts`, `quietHoursReleaseAt`): desapareció con el push el 2026-12-01.
- Alerta "Caja de ayer sin cerrar" (`yesterday_cash_unclosed`), mail `admin_deposit_after_close` y mención de caja cerrada en el resumen: eliminados el 2026-09-11. Ya no son 4 alertas sino 3.
- Resumen diario (push, mail y el ajuste `daily_summary_email_opt_in`): ya no existe; solo queda el semanal.
- Campana de notificaciones internas del panel (badge, 100 notificaciones): no existe.
- Mail al jugador "no-show-debt-created": no existe, el no-show no es deuda.
- Avisos para pasar de plan del freemium (cierre de la noche "¿se cobró?", nombre y horario repetido "¿es un fijo?", tope de reservas): superados el 2026-11-27 por la prueba de 30 días sin freemium.
- Canal "solo email, WhatsApp para v1.5" y el admin que quería push y sonido (decisión de julio): reemplazado el 2026-12-01; hoy el canal del complejo es el mail y WhatsApp está en construcción.
- PRODUCT.md decía que el panel manda push al dueño por cada reserva online: ya no, el aviso es por mail.

## No decidido / falta construir

- **Horario silencioso según el aviso (decidido 2026-12-13, no construido):** lo que es plata (pago tardío, MercadoPago desconectado) sale al instante; lo que puede esperar (reserva nueva) se manda a las 08:00 si cae entre 00 y 08. Hoy todos los mails al staff salen al instante. El módulo `quiet-hours.ts` ya existe para hacerlo.
- **Avisos al complejo por WhatsApp desde el número de TurnoGol (decidido 2026-12-01, no construido):** no prometer "te avisa por WhatsApp" en textos ni ventas; hoy el aviso de reserva es por mail.
- **Aviso "primera reserva del día" por WhatsApp (propuesta):** TurnoGol escribe al complejo desde su propio número (Kapso, coexistencia) con plantilla Utility (el costo por mensaje lo fija Meta); el complejo lo activa y queda registro del consentimiento. Durante la prueba de 30 días, mensajes de seguimiento según lo que el complejo hizo o no (no por calendario), con tope y textos aprobados por el dueño antes de mandarlos a Meta. Sin implementación.
