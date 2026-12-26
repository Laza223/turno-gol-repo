---
tema: Abonados (turnos fijos)
verificado: 2026-12-26
codigo:
  - src/modules/abonados
  - src/modules/settlements
  - src/shared/db/schema/abonados.ts
  - src/shared/db/schema/booking-settlements.ts
  - src/shared/jobs/workers/generate-abonado-slots.worker.ts
  - src/app/(admin)/abonados
  - src/components/booking/create-modal
  - src/modules/relationships/player-tags.ts
---
# Abonados (turnos fijos)

> Fuente de verdad sobre abonados. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR.

## Qué es
Un abonado es un turno fijo: alguien (un jugador con cuenta o un contacto sin cuenta) tiene todas las semanas la misma cancha, el mismo día y el mismo horario. No es un tipo de usuario: es un acuerdo dentro de un complejo. Lo crea, cobra y cancela el staff desde el panel; el jugador solo ve sus turnos en Mis turnos.

## Cómo funciona hoy

### Datos (src/shared/db/schema/abonados.ts)
- Es semanal: `day_of_week` 0 (domingo) a 6 (sábado), `time_start` / `time_end`, `starts_on`, `ends_on` opcional (NULL = indefinido).
- `price_per_session` en centavos, con CHECK `>= 0` (puede ser $0, migración 088: eventos gratis).
- `status`: `active`, `paused`, `canceled`. `payment_method`: `cash` (default) o `transfer`.
- `contact_phone` es nullable en la base. La UI de Turno fijo y `/abonados/nuevo` lo exigen; en modo mensual y en evento semanal es opcional.
- `billing_mode`: `per_session` (default), `monthly` o `pack`, más `agreed_amount` (>= 0).
- Una exclusion constraint impide dos abonados activos solapados en cancha, día y horario.
- Se puede crear sin jugador vinculado (solo nombre y teléfono). Vincular siempre es manual.
- Solo horas enteras (turno de 60 minutos): el alta y la importación lo exigen (src/modules/abonados/abonado-import.parse.ts).

### Alta (src/modules/abonados/abonado.service.ts)
- Genera 8 semanas de reservas `type='fixed'`, `status='confirmed'`, sin seña (`deposit_status='not_required'`), desde `starts_on`.
- Saltea `closed_dates` y devuelve las fechas con conflicto (`conflictDates`). Rechaza si hay otro abonado activo solapado.
- Si el complejo está dado de baja, recorta al fin del período pagado.
- La pantalla `/abonados/nuevo` muestra una vista previa de las 8 fechas (Libre / Ocupado). También se pueden importar fijos pegando una planilla (`/abonados/importar`) y crear Turno fijo o Evento desde la Grilla.
- Si una fecha choca con otra reserva (error 23P01), el lote reintenta fecha por fecha en vez de abortar; el constraint de base sigue impidiendo la doble reserva.

### Reposición diaria (src/shared/jobs/workers/generate-abonado-slots.worker.ts)
- Corre todos los días a las 06:00 UTC (03:00 ART). Por cada abonado activo con menos de 4 sesiones futuras agrega 4 semanas desde la última, respetando `closed_dates`, `ends_on` y conflictos (`ON CONFLICT DO NOTHING`; un conflicto no tumba el lote).
- No genera para complejos `suspended`, `blocked`, `churned`, `deleted`, `trial_expired`, `free` ni `draft`. Un complejo `canceled` sigue generando hasta el fin del período pagado.
- La grilla no es perpetua: se materializan reservas por adelantado (8 al alta, tope real alrededor de 8). El cupo del fijo es indefinido, pero la visibilidad pública depende de los días de anticipación del complejo.

### Editar, cancelar, reactivar
- Editar existe (src/modules/abonados/abonado.update.ts): cancha, día, horario, contacto y precio, aplicado a todas las fechas futuras. El precio no pisa una fecha a la que se le puso otro a mano ni una con más plata cobrada que el precio nuevo. También se edita el acuerdo (modo y monto).
- Cancelar (desde una fecha elegida) borra las sesiones futuras en `confirmed` / `pending_payment` con `starts_at >= ahora` y `date >= fecha` (el corte es el instante físico, no el día operativo). Conserva las que tienen plata cargada (`cash_flows` / `payments`) o un saldado (`settlement_id`) y las devuelve en `keptDates`. Las pasadas quedan en el historial.
- Un fijo cancelado no se reactiva. Reactivar solo aplica a las filas viejas en `paused` y regenera 8 semanas desde hoy.
- No existe "Pausar": saltear una fecha se resuelve cancelando ese turno desde la Grilla. El enum conserva `paused` solo para filas viejas (filtro `?status=paused` y "Todos").
- Audits: `abonado.created`, `abonado.updated`, `abonado.agreement_updated`, `abonado.reactivated`, `abonado.canceled`.
- No hay emails al contacto del abonado (ni al crear, ni al cancelar, ni al reactivar).
- No existen: varios horarios por abonado, portal del jugador para su abono, swap de turno, asistencia automática ni cobro automático por MercadoPago. El pago del abonado es manual: `abonados.payment_method` solo distingue efectivo y transferencia; el cobro de un mes o pack en Caja admite también los otros medios de Caja.
- Al escribir a mano un precio que supera 3 veces el de la cancha (alta, edición, acuerdo o importación) se pregunta antes de guardar; no bloquea (detalle en [reservas-y-grilla](reservas-y-grilla.md)).

### Acuerdos mensuales y packs (migración 121; src/modules/settlements/settlement.service.ts)
- Tabla `booking_settlements` (una fila por mes, pack o lote), `bookings.settlement_id` y `cash_flows.settlement_id`. Pensado para escuelitas y grupos que pagan por mes o pack.
- Un acuerdo cubre por cantidad de turnos (pack, default 4, editable) o "Todo el mes" (mes calendario, 4 o 5 semanas).
- Los turnos de un fijo mensual nacen con precio $0: se ven "Por mes" / "Mes sin saldar", nunca como deuda.
- En un pack, cancelar un turno devuelve el crédito (solo cuentan los turnos `confirmed` / `completed` / `no_show`); un `no_show` consume la fecha y no genera deuda.
- Hoy el crédito se devuelve en cualquier cancelación, también la tardía, y no se puede saldar con la prueba vencida.

### Etiquetas
- Etiquetas de cliente: enum cerrado de 5 (`gets_credit` "Se le fía", `no_credit`, `group_organizer`, `agreed_price`, `difficult`) en src/modules/relationships/player-tags.ts. Sin texto libre sobre personas (Ley 25.326): `abonados.notes` se eliminó en la migración 074 (estaba vacía en producción).

## Por qué
- 2026-07-10: se revirtió el saldo a favor del abonado (migración 042, que deshizo la 033) junto con `monthly_price`. Hoy no existen `credit_balance`, `credit_applied`, la categoría `abonado_payment` ni "Mantener saldo". El pago es manual.
- 2026-09-03 / 2026-09-15: se retiró "Pausar" (el corte de cancelación usa `starts_at`).
- 2026-09-15: migraciones 088 y 089: precio $0 y teléfono opcional para el evento semanal "Cada semana"; además se agregó editar una reserva (nombre, teléfono, precio, duración) con excepción del trigger (`app.booking_edit`) y cobro con monto editable y adelanto con varias líneas atómicas.
- 2026-11-27: escuelitas, packs y acuerdos mensuales (migración 121), por pedido del dueño. El veto vigente es "sin saldo a favor ni deuda": hay modo mensual y pack, no hay saldo ni `abonados.monthly_price`.
- 2026-10-22: el abonado no es un tipo de usuario, es un acuerdo del complejo.

## Lo que ya no es así
- Saldo a favor por abonado ("Mantener saldo", aviso "Sin saldo, se requiere nuevo pago", US-ABO-005) y crédito con vencimiento de 7 días: revertido el 2026-07-10; solo historia.
- "Pausar" con liberación de la grilla: retirado el 2026-09-15.
- Visión v2 de que Abonados deje de ser módulo y pase a ser una capa de la Grilla ("Hacer fijo" desde el slot): superada. `/abonados` sigue siendo módulo propio y además se crea Turno fijo o Evento desde la Grilla.
- Proyección perpetua de instancias y "nunca más de ~12 futuras": falso, ver reposición.
- Promesas de emails y del audit `abonado.instances_generated` en las user stories (US-ABO-001 a 004): no existen.

## No decidido
- Si la cancelación tardía de un turno de pack también devuelve el crédito, y si se puede saldar con la prueba vencida (marcado "Para revisar" el 2026-11-27; hoy devuelve siempre y no deja saldar).
- Idea sin código ni decisión: turno fijo a pedido (el jugador pide "todos los jueves a las 21", el dueño acepta en un toque y se crea el abonado; esos fijos se invitarían a fundar club en RIVAL) y revancha en un tap.
