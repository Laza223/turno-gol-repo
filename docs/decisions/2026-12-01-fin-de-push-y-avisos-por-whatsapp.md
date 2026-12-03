# Fin del push web y avisos al complejo por WhatsApp

Fecha: 2026-12-01. Decisor: Lazar, en el chat. **Estado del código:** la limpieza del push (punto 1) está hecha; las tablas (punto 2) y los avisos por WhatsApp (puntos 3 y 4) faltan.

Deja sin efecto [`2026-11-16-push-urgente-permiso-y-recordatorio-jugador.md`](2026-11-16-push-urgente-permiso-y-recordatorio-jugador.md), [`2026-11-06-notificaciones-push-y-agenda.md`](2026-11-06-notificaciones-push-y-agenda.md) y la parte de push de [`2026-09-03-resumen-diario-push-y-mail.md`](2026-09-03-resumen-diario-push-y-mail.md).

## 1. Sin push web

Las notificaciones push de la PWA nunca funcionaron de forma confiable: en muchos celulares el permiso queda bloqueado y el cartel "Las notificaciones están bloqueadas en este dispositivo" aparecía en el panel sin que el dueño pudiera hacer nada útil.

- Se elimina todo el push web: staff y jugador, carteles de permiso, pantalla `/notificaciones`, rutas `/api/*/push`, VAPID, `web-push`, workers `push-send` y `player-reminders` y la agenda del staff por push.
- `public/sw.js` queda como apagador: el navegador que tenía el service worker viejo lo actualiza, da de baja la suscripción y se desinstala. Se borra después del 2027-02-01.
- Instalar TurnoGol en el celular (manifest e íconos) sigue andando.
- **El push vuelve solo con la app nativa** (Play Store / App Store): [`docs/planning/2026-11-27-app-nativa-ideas.md`](../planning/2026-11-27-app-nativa-ideas.md).
- Ningún texto promete notificaciones push.

Qué recibe el complejo mientras tanto, por mail como siempre: reserva online confirmada (`admin_new_booking`), pagos tardíos, avisos del plan. Los dos avisos que eran solo push pasan a mail (`staff_alert`): MercadoPago desconectado (solo al dueño) y "te necesitan en un chat" del bot. La cancelación del jugador y la reprogramación por el bot quedan sin aviso propio: se ven en la grilla.

## 2. Tablas

`push_subscriptions`, `player_push_subscriptions`, `push_send_log` y `player_reminder_sends` quedan sin escritores y se bajan en una migración aparte, después de que la limpieza esté en producción. `staff_agenda_state` se conserva para el punto 3.

## 3. Aviso "primera reserva del día" por WhatsApp

Un solo aviso operativo por ahora: TurnoGol le escribe al complejo desde **su propio número** (Kapso, coexistencia) cuál es la primera reserva del día. Cuesta una plantilla Utility por mensaje (≈ USD 0,026 en Argentina). El complejo lo activa con su número y queda registro del consentimiento.

## 4. Mensajes durante la prueba de 30 días

Mensajes de seguimiento por WhatsApp según lo que el complejo hizo o no hizo (no por calendario fijo), con tope por complejo. Los textos los aprueba Lazar antes de mandarlos a Meta.
