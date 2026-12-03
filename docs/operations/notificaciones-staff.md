# Notificaciones del complejo

Desde el 2026-12-01 no hay push web ([decisión](../decisions/2026-12-01-fin-de-push-y-avisos-por-whatsapp.md)). Al complejo le llegan mails; los avisos por WhatsApp desde el número de TurnoGol están en construcción. La versión anterior de este documento (push v2, `/notificaciones`, `PUSH_RECEIPT_SECRET`) está en el historial de git.

## Matriz de avisos

| Disparador | Destinatario | Canal |
|---|---|---|
| Reserva online confirmada (sin seña, MP, confirmación manual o reconciliación) | Dueños | Mail `admin_new_booking` |
| Pago tardío, duplicado o devolución pendiente | Dueños | Mail de su template |
| MercadoPago desconectado | Solo dueños | Mail `staff_alert` |
| El bot de WhatsApp pasa un chat a humano | Dueños | Mail `staff_alert` (además de la plantilla de alerta, si está configurada) |
| Prueba por vencer o vencida, cobro del plan fallido, suspensión o bloqueo | Solo dueños | Mail de su template |
| Bienvenida, activación, renovación o cancelación del plan | Destinatarios actuales | Mail de su template |
| Resumen semanal (opt-in) | Solo dueños | Mail |
| Cancelación del jugador, reprogramación por el bot | — | Sin aviso: se ve en la grilla |
| Confirmación, cancelación y devolución al jugador, RIVAL | Jugador | Mail y aviso por WhatsApp del bot, sin cambios |

Los mails se encolan en `notifications` dentro de la transacción del evento y se despachan después del commit; si el despacho falla, el barrido de `send-email` los levanta.

## Lo que queda del push

- `public/sw.js` es un apagador: da de baja la suscripción y se desinstala. Se borra después del 2027-02-01.
- Las tablas `push_subscriptions`, `player_push_subscriptions`, `push_send_log` y `player_reminder_sends` quedan sin escritores hasta la migración que las baja.
- `staff_agenda_state` se conserva para el aviso "primera reserva del día" por WhatsApp.
