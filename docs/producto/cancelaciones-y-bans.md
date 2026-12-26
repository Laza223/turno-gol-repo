---
tema: Cancelaciones, ausencias y bloqueos de jugadores
verificado: 2026-12-26
codigo:
  - src/modules/bookings/booking.cancellation.ts
  - src/modules/bookings/booking.player-cancel.ts
  - src/modules/bookings/cancellation-preview.ts
  - src/modules/bookings/refund-policy.ts
  - src/modules/bookings/late-cancel.ts
  - src/modules/bookings/guest-late-cancel.ts
  - src/modules/bookings/booking.state-machine.ts
  - src/modules/relationships/ptr.service.ts
  - src/modules/bans
  - src/shared/constants.ts
  - src/shared/cancel-reasons.ts
  - src/shared/ban-reasons.ts
  - src/app/(player)/mis-reservas
  - src/app/(admin)/jugadores
  - src/app/(admin)/settings/reservas
---
# Cancelaciones, ausencias y bloqueos de jugadores

> Fuente de verdad sobre cancelaciones, ausencias (no-show) y bloqueos de jugadores. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR.

## Qué es
Cuando un jugador cancela o no se presenta, el complejo decide qué pasa con la seña y el sistema puede bloquearlo para reservar online en ese complejo. No hay deudas de plata: el único costo de faltar o cancelar tarde es la seña (si la hubo) y el bloqueo.

## Cómo funciona hoy

### Cancelación del jugador
- Desde Mis reservas, hasta que el turno termina (`ends_at`). Después ya es una ausencia y falla con `BookingAlreadyEndedError` (src/modules/bookings/booking.cancellation.ts).
- Solo se cancelan reservas `confirmed`. Una `pending_payment` no se cancela (queda hasta que vence el hold); `completed` y `no_show` tampoco. Cualquier otro estado lanza `BookingNotCancelableError` (src/modules/bookings/booking.state-machine.ts).
- No se puede cancelar si el complejo está `deleted` o `blocked` (`TenantInactiveError`).
- Cancelar dos veces es idempotente: el reintento del mismo jugador (o del mismo staff con el mismo motivo) devuelve el estado actual sin escribir nada (ni devolución, ni mails). Otro staff, otro motivo o una cancelación del sistema sí dan error de estado.
- Los jugadores sin cuenta (reserva manual) cancelan llamando al complejo. No hay cancelación masiva, ni reembolso parcial, ni política distinta por cancha, ni cancelación automática por clima.
- Una reserva de abonado (turno fijo) se cancela puntual desde Mis reservas: solo cae esa fecha, el abonado sigue activo y nunca marca cancelación tardía. Existe reprogramación (src/modules/bookings/booking.reschedule.ts).

### Política de devolución de la seña
- Es a nivel complejo (no por cancha): `cancellation_policy.hours_before`, default 12 horas (`DEFAULT_CANCELLATION_HOURS_BEFORE`, src/shared/constants.ts).
- Esas horas **no limitan cuándo se puede cancelar**: solo deciden si la seña pagada se devuelve o queda para el complejo (src/modules/bookings/refund-policy.ts).
- Hay que cancelar con **más** de esas horas de anticipación para tener devolución; un número mayor es una política más dura. Con 0 ("Hasta que empieza") se devuelve hasta el inicio del turno.
- Cancelar con seña pagada, dentro de plazo: `canceled_refunded`, `deposit_status='refunded'` y una fila en `payments` tipo `refund` estado `pending`. **TurnoGol no devuelve la plata por API**: la devuelve el complejo y el sistema solo la registra y la lista en `/caja/cuentas`.
- Fuera de plazo: `canceled_no_refund`, `deposit_status='captured'` (la seña queda firme, no se crea devolución). No se registra un movimiento de caja aparte: la seña ya figuraba como ingreso al cobrarse.
- Sin seña pagada nunca se termina en `canceled_refunded`; si el complejo no cobra seña, cancelar fuera de plazo solo libera el slot.
- Al cancelar se libera el slot y se encola el aviso `booking_canceled`. Siempre `canceled_by='player'` (enum `cancellation_actor`: `player`, `admin`, `system`).
- Diálogo del jugador (src/app/(player)/mis-reservas/CancelBookingButton.tsx): muestra la consecuencia concreta ("No hay seña que devolver.", "El complejo te tiene que devolver la seña de $X…", "El complejo se queda con la seña de $X porque faltan menos de N h.").
- Aviso de último momento: si faltan menos de 24 horas (`LAST_MINUTE_CANCEL_HOURS`) el diálogo suma "Faltan N horas. A esta altura es difícil que el complejo vuelva a alquilar la cancha." No se prohíbe cancelar cerca del turno; es una advertencia, una por vez.

### Motivo de cancelación
- Lista **cerrada**, de un toque, obligatoria para el jugador y para el staff, sin texto libre (Ley 25.326): enum `cancel_reason` (src/shared/cancel-reasons.ts, migración 109).
- Son 8 motivos: Llueve, No juntamos gente, El otro equipo no viene, Cambiamos de día u horario, Lesión o imprevisto, Cancha no disponible, Evento del complejo, Otro motivo.
- El jugador ve 6 (los primeros 5 más Otro motivo). "Cancha no disponible" y "Evento del complejo" son solo del staff.
- `bookings.canceled_reason_code` guarda el código; `canceled_reason` guarda el rótulo legible (para staff con prefijo "Cancelado por el complejo: …" o "Cancelado a pedido del jugador: …"). El dueño ve el porqué de los turnos caídos en Reportes (`/analiticas`).

### Cancelación por el staff
- El staff elige "¿Quién cancela?" (complejo o jugador) y el servidor decide la devolución (`decideAdminRefund`): un turno ya terminado nunca devuelve; "complejo" devuelve siempre; "jugador" aplica la política horaria.
- Con devolución y seña paga: `canceled_refunded` + devolución registrada. Sin devolución: `canceled_no_refund` y la seña queda `captured`. `canceled_by='admin'`.
- El jugador recibe un mail diferenciado cuando cancela el complejo.
- Auditoría `booking.canceled_by_admin`, con metadata (`reasonCode`, `cancellationType`, `inPolicy`, `shouldRefund`, `depositStatus` y datos de cancelación tardía). La clave es `reasonCode`, no un texto libre.

### Cancelación tardía (solo reservas sin seña)
- `settings.late_cancel_hours`: entero de 0 a 24; 0 = apagado y es el default. Rige para toda la plataforma, sin depender del plan.
- Aplica solo si la reserva tenía `deposit_status='not_required'`. Es tarde si ahora >= `starts_at` - `late_cancel_hours`.
- Se cuentan las cancelaciones tardías de los últimos 60 días (`LATE_CANCEL_WINDOW_DAYS`) en el mismo complejo: 1ª solo aviso; 2ª, 7 días sin reservar online; 3ª o más, 30 días (el tope). Los bloqueos van por `tenant_player_bans` (`LATE_CANCEL_BAN_DAYS` = 7 y 30).
- A los 60 días sin cancelar tarde, el contador vuelve a cero.
- Cuentan: la del jugador desde Mis reservas, la del invitado por WhatsApp y la del staff con tipo "jugador" con jugador vinculado. Con tipo "complejo" nunca cuenta; un turno fijo (abonado) nunca cuenta; un turno ya terminado es ausencia, no cancelación.
- Datos: `bookings.canceled_late` (boolean, default false, índice parcial `idx_bookings_late_cancel`). El bloqueo reusa `tenant_player_bans` con reason "Cancelaciones tardías reiteradas".
- Al guardar Configuración > Reservas con seña, `late_cancel_hours` se fuerza a 0 y la pantalla no muestra la devolución de la seña si no hay seña.
- Avisos: al jugador en el diálogo de cancelar y en el checkout; al staff antes de confirmar.
- Levantar el bloqueo (Jugadores) guarda `tenant_player_bans.late_cancel_reset_at = NOW()` y el conteo solo cuenta cancelaciones posteriores (no se puede resetear `canceled_late` porque el trigger prohíbe UPDATE sobre reservas terminales). Levantar un ban por ausencias no toca este conteo.
- Invitados del bot de WhatsApp (sin `player_id`): la escalera también se aplica, derivada de las reservas `canceled_late` cruzadas por los últimos 8 dígitos del teléfono (`phone_hint8`; src/modules/bookings/guest-late-cancel.ts). Como no hay fila de ban, el dueño no puede levantarla desde el panel: si quiere atender a ese invitado, le reserva a mano.

### Ausencias (no-show)
- Solo el staff marca "Marcar ausente" (admin y encargado: `requireOperatorStaff`), y solo con el turno ya **terminado** (`ends_at` pasado; si no, `NoShowNotYetEndedError`).
- Corrección: `completed → no_show` se puede dentro de las 24 h desde `bookings.updated_at`; pasadas las 24 h ambos estados quedan terminales. No escribe en `cash_flows`: la categoría "Corrección por ausencia" existe en Caja, pero la carga el staff a mano.
- Si nadie marca asistencia, el cron `auto-complete-bookings` (cada 30 min) pasa a `completed` las reservas `confirmed` (no de torneo) cuyo `ends_at` es anterior a ahora menos 30 minutos. Nunca marca `no_show` solo.
- Al marcar ausente: la seña pagada pasa a `captured` y se registra la ausencia en `player_tenant_relationships` (`noshow_count`, `last_no_show_at`). La lógica está en `handleNoShow` (src/modules/bookings/booking.cancellation.ts) → `markNoShow` (booking.service.ts) → `applyNoShowStrike` (src/modules/relationships/ptr.service.ts).
- La 1ª ausencia solo se registra. La 2ª dentro de 90 días (`NO_SHOW_STRIKE_WINDOW_DAYS`; si la última fue hace más, el contador vuelve a 1) bloquea las reservas **online** del jugador en **ese** complejo por 14 días (`NO_SHOW_SOFTBAN_DAYS`), con una fila en `tenant_player_bans` (reason "Ausencias reiteradas (2+ en 90 días)", `banned_by` NULL). Con 2 o más ausencias el bloqueo se crea o se extiende. Se levanta solo al vencer.
- Auditoría: `player.no_show_softban_applied` (o `player.no_show_recorded` si no bloquea) más `booking.marked_no_show`. El bloqueo es interno: no dispara mail ni aviso al jugador. El diálogo del staff avisa "Si es su segunda ausencia en 90 días, queda bloqueado 14 días para reservar online".
- Corregir un `no_show` a `completed` (`handleNoShowRevert` → `revertNoShowStrike`): baja `noshow_count` (piso 0), recalcula `last_no_show_at` y levanta el bloqueo **solo** si lo creó ese strike (`banned_by` NULL y reason exacto; un ban manual no se toca). La seña ya capturada **no** se devuelve automáticamente: se resuelve entre jugador y complejo.
- Los bloqueos por ausencia son por complejo, no se configuran (no existe `no_show_penalty`; en Configuración > Reservas solo hay un texto informativo). Una reserva manual sin jugador vinculado no genera strike ni ban.
- `player_tenant_relationships` (jugador por complejo) guarda `bookings_count` (lo actualizan triggers), `noshow_count` (lo escribe la app, no un trigger), `last_no_show_at`, `status` (`active`/`blocked`), `tags` y `data_consent_at`; se crea en la primera reserva (`ensurePTR`) o al aplicar un strike.

### Bloqueos (bans)
- Dos niveles: **por complejo** (`tenant_player_bans`, con historial de vencidos) y **global** (`players.status='banned'` con `ban_until`; NULL = permanente). El global solo lo pone el sistema, nunca un admin de complejo ni automáticamente. `anonymized` es ARCO, otra cosa.
- En `tenant_player_bans` puede haber varias filas por jugador y complejo (historial), pero solo **un ban activo** a la vez: lo impone el trigger `enforce_single_active_ban`, no un índice. `banned_until` NULL = permanente hasta que un admin lo levante; vigente es `banned_until IS NULL OR > NOW()` (src/modules/bans/ban.service.ts).
- El ban activo conserva el reason con que nació, así que mezclar ausencias y tardías puede equivocar a `revertNoShowStrike` y al reinicio en dos casos raros (imprecisión aceptada).
- Al reservar se chequea primero el ban global y después el del complejo (la policy `player_own_bans_select` deja al jugador leer sus bans). Mensaje del complejo: "No podés reservar en este complejo [hasta …]", con motivo si hay. El global muestra "Jugador suspendido globalmente.".
- Bloqueo manual desde la ficha del jugador (`/jugadores/[playerId]`): banner "Bloqueado para reservar online" con motivo y fecha; "Bloquear jugador" con duración 7 días, 30 días o Permanente y motivo de lista cerrada; "Levantar bloqueo". Si el ban es global, el control se oculta.
- Motivo del bloqueo manual: lista cerrada (enum `ban_reason`, migración 123, src/shared/ban-reasons.ts): Faltó sin avisar, Canceló a último momento, Quedó sin pagar, Problemas de conducta, Rompió algo del complejo, Otro motivo. Sin campo de texto (Ley 25.326). La persona bloqueada ve el motivo al intentar reservar; con "Otro motivo" ve el bloqueo sin motivo. Los bloqueos automáticos dejan `reason_code` en NULL.

## Por qué
- **El no-show no es deuda** (decisión vigente): `player_tenant_relationships.balance` no existe (migración 044 la eliminó). Es un bloqueo por reincidencia vía `tenant_player_bans`; no se inventa otro gate. No hablar de "deuda" en ventas: el único costo de faltar es perder la seña.
- **Bloqueo por complejo, no global**: cada complejo tiene su lista propia.
- **Motivos cerrados** (2026-12-01 para bans; migración 109 para cancelaciones): no hay texto libre sobre personas.
- **La seña es la única palanca** que cambia la conducta de cancelación; por eso la cancelación tardía solo se pena cuando no hay seña.
- Dato de producción (diciembre 2026, depende de la base real y no se puede reverificar desde el repo): la cancelación en la app es parecida a la del bot y a la de turnos fijos y viene bajando; la penalidad por cancelar tarde casi no actúa porque la mayoría reserva una sola vez.

## Lo que ya no es así
- El motivo de cancelación como texto libre (opcional para el jugador, mínimo 3 letras para el encargado) ya no existe; hoy es lista cerrada.
- Los textos "Se te devuelve la seña de $X", "Perdés la seña de $X" y "Contactá al complejo para el reembolso" ya no existen en el diálogo.
- Los radios "Sin reembolso / Con reembolso" del admin ya no están: se elige quién cancela y el servidor decide.
- El default de 24 h de la política de cancelación nunca fue el vigente: es 12 h.
- Ya no se registra un movimiento "Seña capturada por cancelación tardía" en Caja.
- Lo del plan gratis ("pausa automática a las 5 cancelaciones", `late_cancel_hours` y bans "exclusivos del Completo") quedó superado con el fin del freemium (2026-11-27): hoy no dependen del plan.
- Las penalizaciones originales (amarilla/roja/anual cross-complejo copiadas de otro sistema, tabla `penalties`, lista negra por teléfono, deuda precio-seña con bloqueo por saldo, ausencia que cobra seña o 7 días sin reservar) fueron reemplazadas por el bloqueo por complejo (2 faltas en 90 días = 14 días) y el no-show sin deuda.
- El bot de WhatsApp ya aplica la escalera de cancelación tardía (antes quedaba "para un PR aparte").
- No existe el motivo "Clima" propuesto el 2026-11-08; lo cubre "Llueve". Tampoco existe la clase `BookingNotYetStartedError` ni "marcar ausente si el turno ya empezó": es con el turno terminado.
- No existe un índice `uq_tenant_player_active_ban`; la unicidad del ban activo la da un trigger.

## No decidido
- Pendiente del 2026-12-01: pasar los bloqueos manuales viejos con texto libre a `reason_code='other'` / "Otro motivo" y borrar `metadata.reason` de `audit_logs` (`player.banned`). El paso de agregar columna y enum (migración 123) está hecho; la limpieza no tiene migración.
- Idea abierta, sin decidir y sin código: pedir seña solo en horario pico, para cambiar la conducta de cancelación. Es decisión de negocio del dueño.
