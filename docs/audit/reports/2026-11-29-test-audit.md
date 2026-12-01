# Auditoría de tests — 2026-11-29

Generado por `pnpm test:audit:report` a partir del resultado del workflow `test-audit`. Protocolo: [`docs/testing/AUDITORIA_TESTS.md`](../../testing/AUDITORIA_TESTS.md).

## Resumen

- **19 archivos** auditados en 4 lotes. Auditor: `opus`. Verificador: `fable`.
- **20 hallazgos confirmados**: 0 🔴 altos, 7 🟡 medios, 13 🟢 bajos.
- 1 hallazgo(s) del auditor **refutados** por el verificador.
- 113 cambios no detectados se **descartaron** como no-problema; el verificador reabrió 0.

## Medición al momento del reporte

| Archivo | Puntaje | Cambios | Detectados | Sobreviven | Sin test unitario |
|---|---:|---:|---:|---:|---:|
| `src/modules/billing/cancelable-statuses.ts` | 0% | 4 | 0 | 0 | 4 |
| `src/modules/billing/pricing.ts` | 90.4% | 94 | 85 | 9 | 0 |
| `src/modules/bookings/booking.overlap.ts` | 0% | 12 | 0 | 0 | 12 |
| `src/modules/bookings/booking.state-machine.ts` | 96.4% | 55 | 53 | 1 | 1 |
| `src/modules/bookings/cancellation-preview.ts` | 90.3% | 31 | 28 | 3 | 0 |
| `src/modules/bookings/guest-late-cancel.ts` | 0% | 24 | 0 | 0 | 24 |
| `src/modules/bookings/late-cancel.ts` | 79.4% | 34 | 27 | 7 | 0 |
| `src/modules/bookings/paid-period.guard.ts` | 0% | 33 | 0 | 0 | 33 |
| `src/modules/bookings/refund-outcome.ts` | 93.3% | 89 | 83 | 6 | 0 |
| `src/modules/bookings/refund-policy.ts` | 100% | 18 | 18 | 0 | 0 |
| `src/modules/cashflow/street-money-window.ts` | 0% | 9 | 0 | 1 | 8 |
| `src/modules/cashflow/totals.ts` | 100% | 4 | 4 | 0 | 0 |
| `src/modules/payments/money.ts` | 90.9% | 11 | 10 | 1 | 0 |
| `src/modules/payments/mp-circuit-breaker.ts` | 92.3% | 78 | 72 | 6 | 0 |
| `src/modules/payments/webhook-auth.ts` | 79.6% | 98 | 78 | 19 | 1 |
| `src/shared/time/art-date.ts` | 100% | 17 | 17 | 0 | 0 |
| `src/shared/time/operating-day.ts` | 92.5% | 107 | 99 | 8 | 0 |
| `src/shared/time/physical-range.ts` | 84.6% | 13 | 11 | 2 | 0 |
| `src/shared/time/week-days.ts` | 81.1% | 74 | 60 | 14 | 0 |

Solo corren los tests unitarios `.test.ts`. Un archivo con todo en "sin test unitario" puede estar bien probado en `tests/integration`: los descartes de abajo dicen cuáles.

## Hallazgos confirmados

### 🟡 lote-1-H4 — `src/modules/bookings/cancellation-preview.ts:27`

**Cambio que ningún test detecta** · severidad media

Igual que en el diálogo del admin: el aviso de cancelación del jugador nunca se prueba con una seña 'pending' y monto > 0, ni con seña y cancelación tardía activada a la vez.

- **Qué podría pasar:** Si se afloja la condición, Mis reservas y el bot de WhatsApp le prometerían al jugador 'se te devuelve la seña' por una seña que nunca pagó. O le avisarían 'cuenta como tardía' en una reserva con seña, cuando el sistema solo cuenta las que nacieron sin seña (booking.cancellation.ts:367-368).
- **Evidencia:** cancellation-preview.ts:27 y :30. cancellation-preview.test.ts:128-148 solo usa 'not_required'/0 y 'paid'/0, sin lateCancelHours. late-cancel.test.ts:52-81 solo usa 'not_required'. Lo consumen mis-reservas/page.tsx:239-247 y whatsapp-bot.tools.ts:504-513.
- **Test que lo cierra:** getCancellationPreview({ depositStatus: 'pending', depositAmountCents: 450_000, bookingStartUtcMs: inicio, policyHours: 12, nowMs: inicio - 2h, lateCancelHours: 4, lateCancelCount: 1 }) → toEqual({ kind: 'no_deposit' }) (ni 'no_refund' ni lateCancel).
- **Verificador:** El hueco existe: el aviso que ve el jugador nunca se prueba con una seña que no esté 'paid' y tenga monto, ni con una reserva con seña y la cancelación tardía prendida a la vez. Revisé también el test del botón de cancelar, las stories y los e2e: usan 'paid' o 'sin seña', nada más. Misma corrección que en H1: el caso 'seña que nunca pagó' no llega a mostrarse (el jugador solo puede cancelar reservas confirmadas y el bot corta antes si está pendiente de pago). El caso real es la seña ya devuelta por el complejo desde su Mercado Pago, que queda en una reserva confirmada con el monto intacto: con la condición floja, Mis reservas y el bot dirían 'se te devuelve la seña' por plata que ya volvió. Es un mensaje equivocado al jugador, no un movimiento de plata: media está bien. Ojo: las líneas que citó del test no existen (el archivo tiene 58 líneas); los casos están en :13-33.
- Mutantes: 170, 180

### 🟡 lote-1-H2 — `src/modules/bookings/late-cancel.ts:17`

**Cambio que ningún test detecta** · severidad media

El test de 'con 0 horas la penalidad está apagada' usa un instante ANTERIOR al inicio del turno, donde la cuenta da 'no tardía' igual aunque se quite el chequeo de `hours > 0`; nunca se prueba cancelar con el turno ya empezado.

- **Qué podría pasar:** Si se rompe el `hours > 0`, en un complejo con la cancelación tardía apagada, el jugador que cancela con el partido ya empezado (cancelByPlayer lo deja hasta ends_at, booking.cancellation.ts:334-335) quedaría marcado como tardío y entraría en la escalera de bloqueos sin que el complejo lo haya activado.
- **Evidencia:** late-cancel.ts:17. late-cancel.test.ts:16-18 usa `nowMs: startsAtMs - 1, hours: 0`: ahí `nowMs >= startsAtMs - 0` ya da false, así que el chequeo de horas no se ejercita. El test de integración tampoco lo atrapa: tests/integration/late-cancel.test.ts:33 reserva unos 500 días adelante y :154-164 cancela antes del inicio.
- **Test que lo cierra:** isLateCancel({ startsAtMs, nowMs: startsAtMs + 30 * 60_000, hours: 0 }) → false (turno empezado hace media hora, setting apagado).
- **Verificador:** Es como dice. El único test de 'con 0 horas está apagada' cancela un milisegundo ANTES del inicio, y ahí la cuenta da 'no tardía' aunque se saque el chequeo de horas > 0. Busqué en integración algún caso que cancele con el turno ya empezado y la penalidad apagada: no hay (todos reservan unos 500 días adelante o varios días adelante). La consecuencia es real y deja rastro en datos, no solo en un cartel: el jugador puede cancelar hasta que termina el turno, y con el chequeo roto esa cancelación quedaría marcada como tardía y sumaría a la escalera de bloqueos en un complejo que nunca la activó. Lo mismo para el invitado del bot y para el encargado que cancela 'a pedido del jugador'.
- Mutantes: 226, 227

### 🟡 lote-1-H6 — `src/modules/bookings/paid-period.guard.ts:94`

**Cambio que ningún test detecta** · severidad media

El tope del período pago se prueba un día antes y un día después del corte, nunca EN el día del corte: si `date > cutoff` pasa a `date >= cutoff`, ningún test lo nota.

- **Qué podría pasar:** Un complejo dado de baja no podría cargar a mano, recibir online ni mover turnos a su último día pago, que le corresponde.
- **Evidencia:** paid-period.guard.ts:94. paid-period-guard.test.ts:50-52 define CUTOFF, INSIDE (corte - 1) y OUTSIDE (corte + 1); las reservas de :128 y :147 usan INSIDE y OUTSIDE. El caso del abonado (:255-280) sí cae en el corte, pero pasa por el filtro `d <= cutoff` de abonado.service.ts:286, no por esta función.
- **Test que lo cierra:** En paid-period-guard.test.ts: seedTenant('canceled') y createManualBooking con date: CUTOFF() → ok.id truthy (no lanza BookingDateOutOfRangeError).
- **Verificador:** Es como dice. Los tests de carga manual, reserva online, mover turno y horas de torneo usan siempre un día antes o un día después del corte, nunca el día del corte. El único caso que cae justo en el corte es el del turno fijo, y ese no pasa por esta función: usa su propio filtro. Leí ese camino entero para ver si de rebote la ejercitaba y no. Si alguien cambia el '>' por '>=', un complejo dado de baja pierde su último día pago (no puede cargar, mover ni recibir reservas online ese día) y la suite sigue en verde.
- Mutantes: 277

### 🟡 lote-1-H7 — `src/modules/bookings/paid-period.guard.ts:67`

**Regla sin test** · severidad media

Ningún test fija con un instante concreto que el corte se calcule en horario argentino: el fin de período usa NOW() + N días y se compara con funciones ART, así que pasar a fecha UTC solo fallaría si la suite corre entre las 21:00 y la medianoche.

- **Qué podría pasar:** Si alguien cambia artDateOf por la fecha UTC, un período que termina a las 23:00 ART quedaría con corte al día siguiente. El complejo podría tomar turnos (y cobrar señas) del día en que ya no tiene acceso, y esos turnos quedarían huérfanos.
- **Evidencia:** paid-period.guard.ts:66-67 (artDateOf). paid-period-guard.test.ts:93-94 arma current_period_end como `NOW() + INTERVAL 'N days'`, con hora variable, y :50 compara contra addDays(artTodayStr(), 10). No hay test unitario de paidPeriodCutoffFrom (búsqueda en tests/: solo aparece mockeado en nuevo-abonado-time-refine.test.ts:33 y preview-abonado-conflict.test.ts:29).
- **Test que lo cierra:** Unit: paidPeriodCutoffFrom('canceled', '2026-12-01T02:00:00Z') → '2026-11-30'; paidPeriodCutoffFrom('canceled', '2026-12-01T03:00:00Z') → '2026-12-01'; paidPeriodCutoffFrom('active', '2026-12-01T02:00:00Z') → null.
- **Verificador:** Cierto. La función que calcula el corte no tiene test propio (en los unitarios solo aparece reemplazada por un doble que devuelve 'sin tope'), y los tres tests de integración que la usan arman el fin de período como 'ahora + N días', con la hora que sea en el momento de correr. Si alguien pasa el cálculo a fecha UTC, esos tests solo fallarían si la suite corre entre las 21:00 y la medianoche argentina. El daño sería un día de más de reservas (y señas) para un complejo que ese día ya no tiene acceso, solo cuando el período vence a la noche. Es un caso que falta, no un cambio medido.

### 🟡 lote-1-H1 — `src/modules/bookings/refund-outcome.ts:56`

**Cambio que ningún test detecta** · severidad media

Ningún test prueba una reserva con seña 'pending' (todavía sin pagar) y monto mayor a cero: si alguien deja de chequear que la seña esté efectivamente pagada, o que la reserva haya nacido sin seña, la suite sigue en verde.

- **Qué podría pasar:** Al encargado que cancela un turno con seña pendiente (todavía sin cobrar) el diálogo le diría 'se devuelve $X' por plata que el complejo nunca recibió, y podría devolverla en efectivo. O le diría 'cuenta como cancelación tardía' cuando el sistema en realidad no la cuenta (booking.cancellation.ts:745 exige 'not_required').
- **Evidencia:** refund-outcome.ts:56 (`depositStatus === 'paid' && depositAmountCents > 0`) y :60 (`depositStatus === 'not_required'`). Los únicos casos sin seña pagada en los tests son 'not_required'/0 (refund-outcome.test.ts:195-205, late-cancel.test.ts:84-94) y 'paid'/0 (refund-outcome.test.ts:207-217): nunca combinan un estado que no sea 'paid' con monto > 0. La carga manual puede crear una reserva con seña 'pending' y monto (booking.service.ts:289-292 toma input.depositStatus e input.depositAmount tal cual).
- **Test que lo cierra:** getRefundOutcome con depositStatus 'pending', depositAmountCents 450_000, hasPlayer true, lateCancelHours 4, cancellationType 'jugador', nowMs = inicio - 2h → toEqual({ kind: 'no_deposit' }) (sin lateCancel). Y el mismo caso con cancellationType 'complejo' y nowMs = inicio - 13h → toEqual({ kind: 'no_deposit' }), no 'refund'.
- **Verificador:** El hueco existe: ningún test prueba el aviso del encargado con una seña que NO está en 'paid' y con monto mayor a cero. Revisé también los tests que la medición no corre (los .test.tsx del diálogo, las stories y los e2e) y ninguno lo cubre. Dos correcciones al auditor. Primera: el caso que él describe (seña 'pending' en una reserva confirmada) no se llega desde la pantalla, porque los formularios de carga solo mandan 'paid' y el botón de cancelar solo aparece en reservas confirmadas. El caso que sí pasa en la vida real es otro: cuando el complejo devuelve una seña directo desde su Mercado Pago, la reserva queda confirmada, con seña 'refunded' y el monto intacto. Ahí, si se rompe el chequeo, el diálogo diría 'la seña de $X queda para devolver' por plata que ya se devolvió. Segunda: bajo la severidad de alta a media porque lo que quedaría mal es el cartel, no el registro: al cancelar, el sistema solo anota una devolución si la seña está 'paid', así que en Caja no aparecería nada para devolver. Los números de línea que citó del test están corridos (los casos están en :22-44, no en :195-217), pero el contenido es el que dice.
- Mutantes: 293, 312

### 🟡 lote-3-H1 — `src/modules/payments/mp-circuit-breaker.ts:89`

**Cambio que ningún test detecta** · severidad media

Ningún test cuenta cuántas veces se ejecuta la llamada a MercadoPago cuando falla la 'llamada de prueba' después de la pausa, así que si alguien rompe el manejo de ese error la suite sigue en verde.

- **Qué podría pasar:** Si se vacía o se rompe el bloque que maneja el error de la llamada de prueba, el código sigue de largo hacia el camino normal y llama a MercadoPago una segunda vez. Si esa segunda llamada sale bien, el circuito queda en 'probando' con el lugar de prueba ocupado para siempre: todas las llamadas siguientes de ese complejo fallan con CircuitOpenError hasta que se reinicie el proceso. Ese complejo no puede cobrar señas ni consultar pagos, y nadie se entera por los tests.
- **Evidencia:** mp-circuit-breaker.ts:83-84 marca la prueba como en curso; mp-circuit-breaker.ts:89-92 es el catch que reabre y relanza el error. mp-circuit-breaker.test.ts:94-96 usa `boom` (una función común, no un espía) y solo mira que se rechace con 'boom' y que el estado termine 'open'. Con el bloque vacío pasa igual, porque el camino normal (líneas 96-105) vuelve a llamar, falla, suma failures (3→4 ≥ 3) y abre. Ningún test cubre que la prueba falle y la siguiente llamada salga bien. Tampoco tests/unit/mp-breaker.gateway.test.ts:200-225, que solo prueba que la prueba salga bien.
- **Test que lo cierra:** En el describe HALF_OPEN: `const op = vi.fn(boom); await expect(cb.execute(KEY, op)).rejects.toThrow('boom'); expect(op).toHaveBeenCalledTimes(1); expect(cb.stateOf(KEY)).toBe('open')`. Además, un caso con una operación que falla en la 1ra llamada y anda en la 2da: la llamada de prueba tiene que rechazarse, la operación tiene que ejecutarse una sola vez y el estado tiene que quedar 'open'.
- **Verificador:** No lo pude refutar. Si se vacía el bloque que maneja el error de la 'llamada de prueba', el código sigue de largo y llama a MercadoPago una segunda vez, y ningún test lo nota. El único test de ese caso usa una función común que siempre falla y solo mira el error y el estado final, que dan igual con o sin el bloque: la segunda llamada también falla, el contador pasa de 3 a 4 y el circuito se abre lo mismo. Busqué en las otras capas y no hay nada: el test del gateway solo cubre la prueba que sale bien, y el de integración nunca llega al estado 'probando' porque usa el reloj real. La consecuencia que describe el auditor es correcta: si la segunda llamada sale bien, el estado queda en 'probando' con el lugar ocupado y ningún camino lo libera, así que ese complejo recibe CircuitOpenError hasta reiniciar el proceso. Además se duplicaría una llamada a MP (por ejemplo, crear dos veces la preferencia de pago). Queda en media y no en alta porque hoy el código está bien: es una regresión futura la que pasaría sin aviso.
- Mutantes: 452

### 🟡 lote-2-H1 — `src/shared/time/operating-day.ts:159`

**Cambio que ningún test detecta** · severidad media

Nadie prueba el primer turno del día (el que arranca justo a la hora de apertura) en un complejo que cierra pasada la medianoche: si el `<` se cambia por `<=`, ese turno queda marcado como 'todavía no pasó' para siempre.

- **Qué podría pasar:** En un complejo con cierre de madrugada, a las 20:00 la grilla seguiría pintando el turno de las 08:00 como futuro, y el panel de reprogramar y el paso 'primera reserva' del onboarding lo ofrecerían como hueco libre. Al reprogramar, el servidor lo rechaza recién al final (booking.reschedule.ts:342), así que el encargado ve un horario que después le tira error.
- **Evidencia:** src/shared/time/operating-day.ts:159 `if (params.closesNextDay && params.timeStart < params.openHhmm) return false`. Los tests con closesNextDay usan solo 01:00 (madrugada) y 19:00 (después de apertura): tests/unit/operating-day.test.ts:215-242; ninguno usa timeStart igual a openHhmm. Consumidores: src/app/(admin)/reservas/actions.ts:680, src/hooks/use-grid-layout.ts:88, src/modules/onboarding/onboarding.service.ts:258.
- **Test que lo cierra:** slotHasPassed({ openHhmm: '08:00', closesNextDay: true, date: '2026-08-04', timeStart: '08:00', nowDate: '2026-08-04', nowTime: '20:00' }) debe dar true (el turno de apertura ya pasó, no es madrugada).
- **Verificador:** Es cierto: ningún test prueba el turno que arranca justo a la hora de apertura en un complejo que cierra de madrugada. Con el cambio, ese primer turno del día nunca se marca como pasado. Lo busqué en los tests unitarios, en los de pantalla, en integración, en e2e y en Storybook: los únicos casos con cierre de madrugada usan la 01:00 y las 19:00, y el test de la grilla solo corre con el cierre de madrugada apagado. El efecto se ve: la grilla deja clickeable esa celda ya pasada, la banda 'Sin actividad' de la mañana deja de plegarse (corta en el primer turno que no figura como pasado) y el panel de reprogramar y el paso 'primera reserva' del alta lo ofrecen como hueco. Al reprogramar, el servidor lo frena al final; la carga manual de un turno desde la grilla no tiene ese freno en el servidor. No mueve plata ni mezcla complejos, por eso queda en media.
- Mutantes: 688

### 🟢 lote-1-H10 — `src/modules/bookings/booking.overlap.ts:31`

**Cambio que ningún test detecta** · severidad baja

La salida temprana con lista vacía no la prueba nadie, aunque es alcanzable: un complejo dado de baja que da de alta un abono que arranca después de su corte llega con cero fechas.

- **Qué podría pasar:** Si se quita esa línea, la consulta queda como `VALUES ` vacío (error de SQL) y el alta del abono revienta, en vez de terminar con 0 turnos generados.
- **Evidencia:** booking.overlap.ts:31 y :43. abonado.service.ts:286 recorta `bookableDates` con el corte y :288-293 lo pasa igual a insertBookingsForSlots, que llama a findAbonadoBookingOverlaps (abonado.service.ts:142) aunque la lista esté vacía.
- **Test que lo cierra:** Integración en paid-period-guard.test.ts: seedTenant('canceled', 2) y createAbonado con startsOn = hoy + 7 → no lanza y slotsGenerated === 0.
- **Verificador:** Cierto. Ningún test da de alta un turno fijo que termine con cero fechas (busqué altas y reactivaciones: todas generan al menos una). El camino existe: en un complejo dado de baja el alta recorta las fechas con el corte y llama igual al chequeo de choques aunque la lista quede vacía. Sin la salida temprana, la consulta queda mal armada y el alta revienta con error en vez de terminar con 0 turnos. Caso de borde poco frecuente: baja.
- Mutantes: 100

### 🟢 lote-1-H3 — `src/modules/bookings/late-cancel.ts:39`

**Cambio que ningún test detecta** · severidad baja

El test del texto para el jugador usa un bloqueo de 7 días y solo chequea que el texto incluya '7 días', pero el texto de aviso TAMBIÉN dice '7 días'. Si se rompe la rama del bloqueo, o se borra el 'Faltan menos de N h.', sigue en verde.

- **Qué podría pasar:** Un jugador a punto de comerse 30 días de bloqueo vería 'Esta vez es solo un aviso' en el diálogo de Mis reservas, o un texto sin la cantidad de horas.
- **Evidencia:** late-cancel.ts:38-42. late-cancel.test.ts:37-38 compara con `toContain('7 días')` y `{ kind: 'ban', days: 7 }`. La rama de aviso (:42) arma su texto con LATE_CANCEL_BAN_DAYS[0], que vale 7 (src/shared/constants.ts:56), así que también contiene '7 días'.
- **Test que lo cierra:** lateCancelPlayerText({ kind: 'ban', days: 30 }, 4, 'Complejo Demo') → toBe('Faltan menos de 4 h. Si cancelás, no vas a poder reservar online en Complejo Demo por 30 días.'), y que no contenga 'solo un aviso'.
- **Verificador:** Confirmado solo a medias, y por eso lo bajo de media a baja. La parte grave del hallazgo (que un jugador a punto de ser bloqueado vea 'solo un aviso') SÍ está cubierta, pero en otro lado que el auditor no miró: hay una story del diálogo de Mis reservas que corre como test obligatorio en cada PR y busca el texto 'no vas a poder reservar online en Complejo Demo por 7 días'. Ese texto solo existe en la rama del bloqueo: el de aviso dice '...cancelar tarde en Complejo Demo, no vas a poder reservar online por 7 días', sin el 'en Complejo Demo' pegado ahí. Así que si se rompe la rama del bloqueo, esa story falla (cambios 249, 251 y 252 cubiertos). Lo que queda sin cubrir es solo el arranque 'Faltan menos de N h.': se puede borrar y nada se entera (cambio 247). Es un detalle de texto.
- Mutantes: 247, 249, 251, 252

### 🟢 lote-1-H8 — `src/modules/bookings/paid-period.guard.ts:66`

**Cambio que ningún test detecta** · severidad baja

No se prueba el caso del complejo dado de baja sin período legible (sin fila de suscripción o con current_period_end NULL), donde el corte tiene que ser 'hoy'.

- **Qué podría pasar:** Si se borra esa línea, new Date(null) da 1970 y ese complejo no podría cargar ni siquiera los turnos de hoy.
- **Evidencia:** paid-period.guard.ts:66. seedTenant en paid-period-guard.test.ts:86-96 siempre inserta current_period_end no nulo.
- **Test que lo cierra:** Unit con vi.setSystemTime(new Date('2026-11-29T15:00:00Z')): paidPeriodCutoffFrom('canceled', null) → '2026-11-29'.
- **Verificador:** Cierto. Todos los tests que ponen un complejo dado de baja y después cargan turnos le crean una suscripción con fecha de fin. El caso 'dado de baja sin período legible', donde el corte tiene que ser hoy, no lo prueba nadie. Si se borra esa línea, la fecha vacía se lee como 1969 y ese complejo no podría cargar ni los turnos de hoy. Es un estado raro; baja está bien.
- Mutantes: 265

### 🟢 lote-1-H9 — `src/modules/bookings/paid-period.guard.ts:103`

**Cambio que ningún test detecta** · severidad baja

paidPeriodErrorMessage, que reordena la fecha de corte a DD/MM/AAAA para el cartel del admin, no tiene ningún test.

- **Qué podría pasar:** Un cambio en el split o en el orden mostraría una fecha mal armada (o un cartel vacío) cuando el admin intenta cargar, mover o tomar horas de torneo después del corte.
- **Evidencia:** paid-period.guard.ts:103-108. Lo usan reservas/actions.ts:162, :769 y :1319, y torneos/actions.ts:180. Buscando 'paidPeriodErrorMessage' y 'ya pagaste' en tests/ no aparece nada.
- **Test que lo cierra:** paidPeriodErrorMessage('2026-12-05') contiene 'después del 05/12/2026'; paidPeriodErrorMessage(undefined) devuelve el texto genérico sin fecha.
- **Verificador:** Cierto: el cartel que ve el admin cuando intenta cargar, mover o tomar horas después del corte no tiene ningún test. Busqué el nombre de la función y frases del mensaje ('ya pagaste', 'dado de baja', 'reactivar la suscripción') en tests, stories y e2e: nada lo verifica. Los tests de integración llegan hasta el error con su motivo y su fecha, no hasta el texto. Es solo el armado de una fecha en un mensaje: baja.
- Mutantes: 281, 282, 283, 284, 285, 286, 287, 288

### 🟢 lote-1-H5 — `src/modules/bookings/refund-outcome.ts:63`

**Cambio que ningún test detecta** · severidad baja

No hay test de 'turno sin seña que ya terminó': se puede borrar la condición `nowMs < bookingEndUtcMs` (o cambiarla a <=) sin que falle nada.

- **Qué podría pasar:** El encargado que cancela un turno ya jugado vería 'Cuenta como cancelación tardía' aunque el backend no lo cuente (booking.cancellation.ts:746 sí exige que no haya terminado): el diálogo y lo que pasa de verdad no coinciden.
- **Evidencia:** refund-outcome.ts:63. En late-cancel.test.ts:83-115 siempre es nowMs = 1_000 y el inicio cae 2 h después: nunca se prueba nowMs >= bookingEndUtcMs con depósito 'not_required'.
- **Test que lo cierra:** Con el `base` de late-cancel.test.ts:84-94 y nowMs = bookingEndUtcMs (exactamente el fin), cancellationType 'jugador' → toEqual({ kind: 'no_deposit' }) sin lateCancel.
- **Verificador:** Es cierto que no hay ningún test de 'turno sin seña que ya terminó' para el aviso del encargado: en todos los casos sin seña el reloj está 2 horas antes del inicio. Lo bajo de media a baja por tres motivos: (1) lo único que se desalinea es un texto del diálogo, el registro real sí exige que el turno no haya terminado; (2) solo se vería en la ventana corta entre que termina el turno y el sistema lo pasa solo a 'jugado'; (3) de los dos cambios, el de '<' por '<=' solo difiere en el milisegundo exacto del fin, en la práctica no cambia nada.
- Mutantes: 321, 322

### 🟢 lote-4-H2 — `src/modules/cashflow/street-money-window.ts:53`

**Regla sin test** · severidad baja

La regla de que la ventana de 12 meses de 'Plata en la calle' se aplica a los TRES orígenes está probada solo para turnos y fiados de cantina; las inscripciones de torneo no tienen ningún caso.

- **Qué podría pasar:** Si alguien saca el filtro de fecha de la consulta de torneos (tournament-payment.service.ts:133/152), la pantalla diría 'últimos 12 meses' y seguiría sumando inscripciones adeudadas de hace dos años, sin que ningún test avise. Es baja porque torneos está apagado para todos (flag `tournaments` en false) y no mueve plata: solo muestra un total mal acotado.
- **Evidencia:** street-money-window.ts:53-57 dice que la ventana viaja a los tres orígenes; el encabezado del test (street-money-window.test.ts:8-9) dice lo mismo, pero sus 4 casos (líneas 130, 148, 159, 176) solo insertan turnos y fiados. street-money-consistency.test.ts sí incluye torneos (línea 96) pero nunca usa una ventana distinta de la de por defecto con deuda vieja. El filtro está en tournament-payment.service.ts:132-133 y se usa en la línea 152.
- **Test que lo cierra:** En street-money-window.test.ts: crear un torneo con un equipo que debe la inscripción, poner tournament_teams.created_at = NOW() - INTERVAL '20 months', y esperar que getStreetMoney con DEFAULT_STREET_MONEY_WINDOW no traiga ninguna fila de origen 'tournament' y que con 'all' traiga 1 fila con el monto de la inscripción.
- **Verificador:** Intenté encontrar un test que fallara si se saca el filtro de fecha de las inscripciones de torneo y no existe. El test de la ventana de 12 meses prueba turnos viejos y un fiado viejo, pero nunca una inscripción de torneo vieja. El otro test que sí arma una deuda de torneo la crea en el momento y consulta con la ventana por defecto, así que con o sin filtro da lo mismo. Ningún test llama directo a la consulta de torneos ni envejece un equipo. La severidad baja está bien puesta: torneos está apagado para todos los complejos y esto no mueve plata, solo haría que la pantalla diga 'últimos 12 meses' sumando una inscripción más vieja. Una corrección a la cita del auditor: el archivo street-money-window.ts tiene 51 líneas, así que 'líneas 53-57' no existe; la frase sobre los tres orígenes está en las líneas 21-25. El resto de las citas son exactas.

### 🟢 lote-3-H2 — `src/modules/payments/webhook-auth.ts:67`

**Cambio que ningún test detecta** · severidad baja

No hay test de una firma válida armada con el `ts` vacío, que es justo lo que frena la línea `if (!ts || !v1) return false`.

- **Qué podría pasar:** Si se borra o se debilita esa línea, un aviso firmado sin fecha (`ts=` vacío) se acepta. Encima se saltea la ventana de 6 horas, porque notTooOld('') convierte '' en 0 y por la regla de 'ante la duda, aceptar' devuelve true. Ese aviso se podría repetir para siempre, que es el agujero que la ventana vino a cerrar. Para explotarlo hace falta la clave, por eso es baja.
- **Evidencia:** webhook-auth.ts:67 es el control. webhook-auth.ts:104-105: Number('') = 0, y `raw <= 0` devuelve true. Los tests de formato inválido (mp-webhook-route.test.ts:54-57 'invalid-format' y webhook-auth.test.ts:219-224) nunca traen un v1 que coincida con un manifiesto de ts vacío, así que con o sin el control dan false.
- **Test que lo cierra:** En webhook-auth.test.ts: `expect(verifyWebhookSignature(sign(REAL_SECRET, DATA_ID, REQUEST_ID, ''), REQUEST_ID, DATA_ID)).toBe(false)`. sign() con ts '' genera `ts=,v1=<hmac válido sobre 'ts:;'>`, que hoy da false y con los cambios 540/541 da true.
- **Verificador:** El hueco existe: ningún test arma una firma válida sobre un `ts` vacío, que es el único caso donde esa línea cambia el resultado (cuando falta el v1, la comparación de largos lo rechaza igual). Pero el auditor exagera la consecuencia. No se reabre el agujero de 'repetir un aviso para siempre': un aviso real de MercadoPago siempre trae fecha, y quien lo capture no puede sacársela sin romper la firma. Solo alguien que ya tiene la clave puede fabricar un aviso sin fecha, y con la clave puede firmar cualquier cosa con fecha de hoy. El riesgo práctico es casi nulo; sirve como test barato que fija la validación.
- Mutantes: 540, 541

### 🟢 lote-3-H3 — `src/modules/payments/webhook-auth.ts:63`

**Cambio que ningún test detecta** · severidad baja

La lectura del header x-signature solo se prueba con el formato perfecto `ts=…,v1=…`. No hay casos con espacios, con un pedazo sin '=' ni con una clave extra.

- **Qué podría pasar:** Tres cosas pasarían sin que nadie avise. Si se saca el `.trim()`, un header con espacios alrededor de los valores dejaría de validar y daría 401 a avisos legítimos de pagos ya cobrados. Si se saca el `?.`, un pedazo sin '=' (por ejemplo `ts,v1=…`) tiraría una excepción y la ruta respondería 500 en vez de 401. Si se pierde la comparación `key === 'v1'`, cualquier clave extra que MP agregue después de v1 pisaría la firma y rechazaría avisos válidos.
- **Evidencia:** webhook-auth.ts:61-65: el parseo con split(',')/split('=') y `val?.trim()`. Todos los casos firmados de webhook-auth.test.ts:33-37 (sign) y de mp-webhook-route.test.ts:68 y :89 usan exactamente `ts=${ts},v1=${v1}`, sin espacios ni pedazos extra. El único formato raro probado es 'invalid-format' (mp-webhook-route.test.ts:56), que no tiene clave ts ni v1.
- **Test que lo cierra:** (a) `verifyWebhookSignature(`ts=${TS} ,v1=${hmac} `, …)` tiene que dar true. (b) `verifyWebhookSignature('ts,v1=abc', REQUEST_ID, DATA_ID)` tiene que devolver false sin tirar excepción. (c) Con la firma correcta seguida de `,v2=basura`, tiene que dar true.
- **Verificador:** No lo pude refutar. Revisé todos los tests que mandan el header x-signature (unitarios y de integración) y todos usan el formato exacto `ts=…,v1=…`. Ninguno prueba espacios, un pedazo sin '=' ni una clave extra. Las tres consecuencias son reales: sin el `.trim()` un valor con espacios deja de validar; sin el `?.` un header como `ts,v1=…` tira una excepción, y como la ruta llama a la validación sin try/catch respondería 500 en vez de 401; y si se pierde la comparación con 'v1', cualquier clave extra pisa la firma. Es baja porque MercadoPago hoy manda el formato limpio. Dato que el auditor no menciona: el `.trim()` solo limpia el valor, no el nombre de la clave, así que un header con espacio después de la coma (`ts=…, v1=…`) hoy se rechaza igual. Si se escriben tests de tolerancia, conviene decidir antes qué se quiere tolerar.
- Mutantes: 531, 532, 533, 537, 538

### 🟢 lote-3-H4 — `src/modules/payments/webhook-auth.ts:105`

**Cambio que ningún test detecta** · severidad baja

Los bordes de la ventana de antigüedad no están probados: ni un `ts` en 0 o negativo, que según el comentario tiene que aceptarse, ni un aviso de exactamente 6 horas.

- **Qué podría pasar:** Hay dos cambios que pasarían sin aviso. Si se borra `raw <= 0` (o se cambia por `raw < 0`), un ts '0' o negativo se tomaría como un aviso de 1970 y se rechazaría. Si el `<=` de la línea 109 pasa a `<`, se rechaza un aviso de exactamente 6 horas. Las dos cosas van contra la regla escrita de 'en la duda, aceptar' (líneas 94-97), que existe porque rechazar puede significar un pago cobrado y no registrado. En la práctica MP no manda esos valores, por eso es baja.
- **Evidencia:** webhook-auth.ts:94-97 (regla: ante la duda, aceptar), :105 (`raw <= 0`), :109 (`<=`). Los casos de webhook-auth.test.ts:170-224 prueban 0 h, 5 h, 7 h, ts en segundos, ts no numérico y ts futuro. Ninguno usa 0, un negativo ni exactamente 6 h, y todos dependen de Date.now() real, sin reloj controlado.
- **Test que lo cierra:** Con `vi.useFakeTimers(); vi.setSystemTime(...)`: (a) un ts '0' firmado válido da true; (b) un ts '-5' da true; (c) un ts = ahora − 6*3_600_000 exacto da true; (d) un ts = ahora − 6*3_600_000 − 1 da false.
- **Verificador:** Es cierto que no hay test con `ts` en '0' ni negativo, y que ninguno controla el reloj. Sin el `raw <= 0`, un `ts` '0' se tomaría como un aviso de 1970 y se rechazaría, contra la regla escrita de 'en la duda, aceptar'. Dos aclaraciones que le bajan el peso. La primera: MercadoPago no manda esos valores, así que solo aparecerían en un aviso firmado por alguien con la clave. La segunda: el borde de 'exactamente 6 horas' difiere por un milisegundo y no tiene valor práctico; es el mismo tipo de borde que el auditor descartó en el cambio 573. Lo único que vale la pena cubrir es el `ts` en 0 o negativo.
- Mutantes: 567, 568, 579

### 🟢 lote-3-H5 — `src/modules/payments/webhook-auth.ts:59`

**Test duplicado** · severidad baja

tests/unit/mp-webhook-route.test.ts no prueba la ruta del webhook, como sugiere su nombre: prueba otra vez verifyWebhookSignature, y sus casos de firma correcta e incorrecta repiten los de webhook-auth.test.ts.

- **Qué podría pasar:** No deja pasar un bug, pero confunde: alguien que busca los tests de la ruta encuentra este archivo y cree que la ruta está probada a nivel unitario. Además el mock de mock-mp (línea 6-8) fija un valor que ya era false sin el mock, como explica webhook-auth.test.ts:5-10.
- **Evidencia:** mp-webhook-route.test.ts:2 importa solo verifyWebhookSignature. :59-70 (firma correcta) y :72-76 (firma incorrecta) cubren lo mismo que webhook-auth.test.ts:55-61. La ruta real se prueba en tests/integration/mp-webhook-route.test.ts.
- **Test que lo cierra:** Pasar los casos que solo están acá (headers faltantes, 'invalid-format', data.id en mayúsculas, sin clave en producción) a webhook-auth.test.ts y borrar o renombrar este archivo. Hay que consultarlo con el dueño antes, porque implica borrar código.
- **Verificador:** Es cierto: el archivo se llama 'route' pero solo importa y prueba la función de validación de firma, y sus casos de firma correcta e incorrecta repiten los del otro archivo. También el caso 'sin clave configurada' está repetido. El mock del modo simulado no cambia nada en la corrida medida: la línea del atajo nunca se ejecutó en ninguno de los dos archivos. Dos correcciones al auditor. La ruta SÍ está probada a nivel unitario, en otros tres archivos, así que la confusión es solo de nombre. Y el archivo no es duplicado entero: tiene tres casos que no están en ningún otro lado (headers faltantes, formato inválido y el pasaje a minúsculas del id), así que no hay que borrarlo sino renombrarlo o unirlo con webhook-auth.test.ts.

### 🟢 lote-2-H2 — `src/shared/time/operating-day.ts:55`

**Cambio que ningún test detecta** · severidad baja

No hay ningún test con apertura igual al cierre (por ejemplo 08:00 a 08:00), que es justo el borde de las dos comparaciones que deciden si un día cruza la medianoche y si un día genera turnos.

- **Qué podría pasar:** Si alguien cambia `close <= open` por `close < open`, un complejo abierto las 24 horas (08:00 a 08:00) dejaría de poder guardar su horario (el schema lo rechaza con 'el cierre debe ser posterior', opening-hours.schema.ts:139 vía isValidDayRange) y no generaría ni un turno. Y si se cambia el `>` de hasOperableDay por `>=`, la checklist del dashboard daría por 'operable' un día que no genera turnos.
- **Evidencia:** src/shared/time/operating-day.ts:55 `if (closesNextDay && close <= open) return close + END_OF_DAY_MINS` (el comentario de :41 dice explícitamente 'close ≤ open'); src/shared/time/operating-day.ts:125 `> openMins`. src/modules/tenants/opening-hours.schema.ts:47 usa effectiveCloseMins para validar el horario. Los tests de effectiveCloseMins y hasOperableDay (tests/unit/operating-day.test.ts:25-45 y 245-283) solo usan cierres distintos de la apertura.
- **Test que lo cierra:** Con mon: { open: '08:00', close: '08:00' }: hasOperableDay(semana, false) debe dar false y hasOperableDay(semana, true) debe dar true; y effectiveCloseMins('08:00', '08:00', true) debe dar 1920 (08:00 del día siguiente).
- **Verificador:** Confirmado, con dos correcciones. Primera: sí existen dos tests con apertura igual al cierre, pero ninguno atrapa estos cambios. Uno prueba 10:00 a 10:00 con el cierre de madrugada apagado, que no pasa por la comparación cambiada. El otro (integración, 23:59 a 23:59 con madrugada prendida) solo verifica que la reserva se crea, y crear una reserva online no mira la hora de cierre. Segunda: la mitad del hallazgo sobre la checklist del panel no puede pasar hoy por las pantallas. Las dos únicas puertas que guardan horarios prenden solas el cierre de madrugada cuando un día abierto tiene cierre igual o anterior a la apertura, y con eso prendido el día sí genera turnos. Solo pasaría con datos cargados a mano en la base. La otra mitad es real: hoy un complejo 08:00 a 08:00 se guarda como abierto 24 horas, y con el cambio el formulario lo rechazaría y no generaría turnos. Es un caso raro para canchas de fútbol, así que queda en baja.
- Mutantes: 638, 667

### 🟢 lote-2-H3 — `src/shared/time/week-days.ts:38`

**Cambio que ningún test detecta** · severidad baja

formatDayList ordena los días antes de agruparlos, pero ningún test le pasa una lista desordenada que no sean los 7 días: el test que dice 'el orden de entrada no importa' usa justo el caso de los 7, que corta antes de ordenar.

- **Qué podría pasar:** Si se rompe el ordenamiento, una regla de precio con días cargados como ['wed','mon','tue'] se mostraría 'Mié, Lun y Mar' en vez de 'Lun a Mié', en el resumen de precios del panel y en el texto que lee el bot de WhatsApp.
- **Evidencia:** src/shared/time/week-days.ts:35-38 (Set → indexOf → filter → sort). tests/unit/pricing-grid.test.ts:451-452: el título dice 'el orden de entrada no importa' pero solo prueba los 7 días, que salen por src/shared/time/week-days.ts:41 sin pasar por el agrupado. Consumidores: src/modules/courts/pricing-grid.ts:326, src/modules/whatsapp-bot/whatsapp-bot.prompt.ts:154.
- **Test que lo cierra:** formatDayList(['wed','mon','tue']) debe dar 'Lun a Mié' y formatDayList(['sat','fri']) debe dar 'Vie y Sáb'.
- **Verificador:** Es cierto: el único test con días desordenados usa los 7 días, y ese caso devuelve 'Todos los días' antes de llegar al agrupado, así que el ordenamiento se puede romper sin que nada falle. Revisé todos los arreglos de días escritos en los tests y los únicos desordenados son juegos de 7. Corrijo el alcance de la consecuencia: hoy las pantallas siempre guardan los días ya ordenados (la grilla de precios y el armado simple los ordenan antes de guardar), así que el texto 'Mié, Lun y Mar' solo aparecería con una regla cargada por fuera del panel (a mano en la base, un seed, una importación). La validación del servidor acepta cualquier orden, por eso el ordenamiento es una red de seguridad que hoy nadie vigila. Además el título del test promete algo que no prueba.
- Mutantes: 752, 760, 761

### 🟢 lote-2-H4 — `src/shared/time/week-days.ts:19`

**Cambio que ningún test detecta** · severidad baja

Ningún test fija los nombres largos de los días salvo 'Sábado': si 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes' o 'Domingo' quedan vacíos o mal escritos, todo sigue en verde.

- **Qué podría pasar:** La ficha pública del complejo (OpeningHoursList) y el formulario de horarios (ScheduleFields) mostrarían un día sin nombre o con un error de tipeo, sin que la suite avise.
- **Evidencia:** src/shared/time/week-days.ts:19-25. El único test que lee la tabla, tests/unit/profile-sections.test.tsx:82, compara contra la misma constante (`toContain(DAY_LABELS_LONG[todayKey])`), así que si el nombre es '' la aserción pasa igual. Solo 'Sábado' está fijado como texto literal (tests/unit/schedule-fields-serialization.test.tsx:60). Consumidores: src/app/(public)/[slug]/components/OpeningHoursList.tsx:40, src/components/schedule/ScheduleFields.tsx:44 y :205.
- **Test que lo cierra:** expect(DAY_LABELS_LONG).toEqual({ mon: 'Lunes', tue: 'Martes', wed: 'Miércoles', thu: 'Jueves', fri: 'Viernes', sat: 'Sábado', sun: 'Domingo' }).
- **Verificador:** Confirmado solo en parte: el auditor exageró. 'Domingo' y 'Lunes' sí están fijados, y no los vio porque la medición no corrió los tests de pantalla ni los de Storybook. 'Domingo' lo fija un test unitario del formulario de horarios que busca el texto 'Falta el precio del sábado y del domingo.' (lo corrí: 9 de 9 en verde); si el nombre queda vacío o mal escrito, falla. 'Lunes' y 'Domingo' también los fijan historias de Storybook que corren en CI y buscan 'Lunes abierto' y 'Domingo abierto'. Lo que sigue sin vigilar son 'Martes', 'Miércoles', 'Jueves' y 'Viernes' (cambios 745 a 748): si alguno queda vacío o mal escrito, la ficha pública y el formulario de horarios lo muestran así y ningún test avisa. Los textos 'Martes' y 'Viernes' que aparecen en otros tests salen de otras listas (el bot y la validación de horarios tienen las suyas), no de esta. Es un error de texto visible pero sin efecto en reservas ni plata: baja.
- Mutantes: 744, 745, 746, 747, 748, 750

## Refutados por el verificador

- **lote-4-H1** — `src/modules/billing/pricing.ts`: Ningún test comprueba que la cotización del Plus en un plan anual (plusProrateQuote) rechace un precio de Plus por cancha negativo o con decimales: si se borra ese control, la suite sigue en verde.
  - Por qué no va: Lo que dice el auditor es cierto en lo chico (ningún test le pasa un precio de Plus inválido a la cotización del anual, y si se borra ese control la suite sigue en verde), pero la consecuencia que describe no puede pasar. Ese control es el tercer candado sobre lo mismo. Hoy el único que llama a la función llega con el precio ya validado dos veces. Y aunque mañana alguien la llamara sin validar, una cotización negativa no se puede guardar: la base de datos tiene una regla que exige que ese monto sea mayor a cero y rechaza la escritura. Con decimales tampoco queda nada raro guardado, porque el cálculo redondea a centavos enteros antes de devolver. O sea: no hay camino por el que plata mal calculada quede registrada. Agregar el test sería prolijidad, no tapar un agujero.
  - Evidencia: Único llamador: src/modules/billing/plus.service.ts:230 (grep de plusProrateQuote en src/: no hay otro). Antes de llegar ahí el precio pasa por assertPlusSpecialPrice (plus.service.ts:203) y por effectivePlusPerCourtCents (plus.service.ts:212), que vuelve a validar y solo devuelve el especial (> 0) o la lista fija (src/modules/billing/pricing.ts:103-105). El valor se guarda en plus.service.ts:246, y la columna tiene CHECK (plus_prorate_cents IS NULL OR plus_prorate_cents > 0) en src/shared/db/migrations/102_plus_billing.sql:56-57 (mismo texto en supabase/migrations/20260424000102_plus_billing.sql:56-57; ninguna migración posterior lo toca). El redondeo a enteros está en pricing.ts:124-126 y :253-257. El camino real con precio inválido sí está probado de punta a punta: tests/integration/billing-plus.test.ts:348-356 (0, -5 y 1.5 => InvalidPlusPriceError y no escribe nada). Lo que sí es verdad del hallazgo: tests/unit/pricing-plus.test.ts:168-220 no tiene ningún caso con plusPerCourtCents inválido para plusProrateQuote.

## Cambios no detectados que NO son un problema

| Archivo | Motivo | Cambios | Por qué |
|---|---|---:|---|
| `src/modules/billing/cancelable-statuses.ts` | cubierto en otra capa | 4 | La medición no corrió los tests .tsx, y ahí está probada la lista entera con el Set real (ninguno de esos tests mockea cancelable-statuses). Vaciar el Set o borrar cualquiera de los tres estados hace que desaparezca el botón 'Dar de baja' para ese estado, y el test falla. |
| `src/modules/billing/pricing.ts` | ruido | 6 | Son el `code`, el `name` y el mensaje de los dos errores de precio. Nadie los compara: todos los que los atrapan preguntan por la clase (instanceof), y la acción de super-admin devuelve su propio texto en vez del mensaje del error. El único lector genérico de `code` (pg-errors.ts) solo lo compara contra códigos de Postgres de 5 caracteres, así que 'INVALID_PLUS_PRICE' o '' dan lo mismo. |
| `src/modules/billing/pricing.ts` | equivalente | 1 | Cambiar la condición del ahorro anual por 'siempre' no cambia nada: en el ciclo mensual la cuota efectiva es igual a la de lista, así que (lista − efectiva) × 12 da 0 igual. |
| `src/modules/billing/pricing.ts` | equivalente | 1 | Pasar de '>' a '>=' solo cambia algo si la cotización da exactamente 2.147.483.647 centavos. Ese número es primo y los meses van de 0 a 12, así que habría que tener 1 mes con un Plus de unos $23,8 millones por cancha. Es un precio absurdo, y rechazarlo como 'precio inválido' sería igual de razonable. Fuera de ese único valor imposible, las dos versiones se comportan igual. |
| `src/modules/bookings/booking.overlap.ts` | cubierto en otra capa | 9 | El alta de abono pasa por findAbonadoBookingOverlaps con 8 fechas. Un SQL roto (fragmentos vacíos o sin separador), devolver nada o ignorar todo hace fallar el caso en que la confirmada le gana al fijo, o el del hold vencido. |
| `src/modules/bookings/booking.overlap.ts` | cubierto en otra capa | 2 | La toma de horas de torneo usa findActiveBookingOverlaps. Si la función devuelve undefined o el predicado queda vacío (SQL inválido), falla el caso de saltear la hora ocupada. |
| `src/modules/bookings/booking.state-machine.ts` | equivalente | 2 | Las 8 transiciones válidas de TRANSITIONS tienen su regla de actor en ACTOR_RULES, y las inválidas se cortan antes en la línea 56. Por eso `actors` nunca es undefined y la línea 59 no se ejecuta con ningún dato real: cambiar su resultado no altera nada. |
| `src/modules/bookings/cancellation-preview.ts + refund-outcome.ts` | equivalente | 3 | decideAdminRefund solo compara cancellationType contra 'complejo': cualquier otro valor ('jugador' o '') sigue la política normal. Además el preview solo lee inPolicy, que no depende del tipo. |
| `src/modules/bookings/guest-late-cancel.ts` | equivalente | 8 | COUNT(*) sin GROUP BY siempre devuelve exactamente una fila, y como el filtro `canceled_at >= ...` descarta los NULL, count = 0 si y solo si last_at es NULL: cualquier mitad de la condición alcanza. Con count = 1 (aviso), days es undefined, la fecha da inválida y la comparación da null igual (210). Y >= contra Date.now() solo cambia algo en el mismo milisegundo exacto (219). |
| `src/modules/bookings/guest-late-cancel.ts` | cubierto en otra capa | 16 | El test de integración contra Postgres cubre cero, una, dos recientes (bloqueo de 7 días desde la última) y un bloqueo ya cumplido con toEqual exacto: devolver vacío, cero siempre, nunca o siempre bloqueado, o una fecha restada, rompe alguno de esos casos. |
| `src/modules/bookings/late-cancel.ts` | cubierto en otra capa | 1 | El motivo del softban no es un texto suelto: se graba en tenant_player_bans y ban.service lo compara. El test de integración lo fija literal. |
| `src/modules/bookings/paid-period.guard.ts` | equivalente | 3 | 258: que no exista la fila del complejo es inalcanzable, porque todos los que llaman pasan el tenant del contexto autenticado. 269: con lista vacía se hace una consulta de más pero el loop no lanza nada, mismo resultado. 272: en JavaScript `'2026-11-29' > null` da false, así que con corte null tampoco lanza. |
| `src/modules/bookings/paid-period.guard.ts` | cubierto en otra capa | 20 | El test de integración exige que la fecha de adentro entre, que la de afuera se rechace con reason y cutoff exactos, y que un complejo activo no tenga tope. Romper la consulta, la regla de estado, el corte o la comparación hace fallar alguno de esos casos. |
| `src/modules/cashflow/street-money-window.ts` | cubierto en otra capa | 4 | Los cuatro hacen explotar la consulta, y el test de integración la ejecuta. 396: la ventana por defecto queda sin meses → fecha inválida → toISOString tira error. 399/401: 'all' pasa de largo → 'all'.sinceMonths no existe → mismo error. 403: el año queda negativo → '-000002-11' → Postgres lo rechaza (lo verifiqué contra la base local: invalid input syntax for type date). |
| `src/modules/cashflow/street-money-window.ts` | cubierto en otra capa | 3 | Los tres hacen que la ventana por defecto no ponga fecha de corte (devuelve undefined o null), y entonces aparece la deuda de hace 18 meses que tendría que quedar afuera. |
| `src/modules/cashflow/street-money-window.ts` | cubierto en otra capa | 1 | Sumar los meses en vez de restarlos pone el corte 12 meses en el futuro, y la deuda de hace 3 meses deja de aparecer. |
| `src/modules/cashflow/street-money-window.ts` | equivalente | 1 | Devolver la fecha y hora completa en vez de solo 'AAAA-MM-DD' no cambia nada, porque los cuatro consumidores la convierten a fecha en SQL (::date), y Postgres descarta la hora. Lo verifiqué en la base local: '2025-11-29T02:00:00.000Z'::date da 2025-11-29, la misma fecha que con el texto recortado. |
| `src/modules/payments/money.ts` | equivalente | 1 | El cambio reemplaza solo `typeof amount !== 'number'` por false (columnas 7-33 de la línea 11, según reports/mutation/mutation.json). Esa parte sobra: Number.isFinite no convierte tipos y devuelve false para null, undefined y el string '100', así que el `!Number.isFinite(amount)` que queda ya devuelve 0 en esos casos. El resultado es idéntico para cualquier entrada. |
| `src/modules/payments/mp-circuit-breaker.ts` | equivalente | 2 | `trialInFlight` solo se lee cuando el circuito está 'probando' (línea 79), y a ese estado solo se llega pasando por open(), que siempre lo pone en false (línea 137). Arrancarlo en true en una entrada nueva (línea 128) o dejarlo en true al cerrar (línea 143) no cambia nada que se pueda observar. |
| `src/modules/payments/mp-circuit-breaker.ts` | equivalente | 1 | Con el cambio, reset('a') borraría todos los circuitos en vez de uno solo. Pero en producción nadie llama a reset(): el disyuntor compartido se crea en mp-breaker.gateway.ts:23 y ese archivo solo usa execute(). El cambio solo se notaría desde un test. |
| `src/modules/payments/mp-circuit-breaker.ts` | ruido | 2 | Son el texto del mensaje y el `name` de CircuitOpenError. Fuera de los tests, nadie en src compara ese mensaje ni ese nombre: el código distingue el error con instanceof (y los tests también). Solo cambiaría cómo se ve en un log o en Sentry. |
| `src/modules/payments/webhook-auth.ts` | cubierto en otra capa | 2 | Si se apaga el atajo del modo simulado de MP, el checkout simulado deja de confirmar reservas: mockPay manda el aviso sin x-signature y las pruebas de punta a punta (e2e) tienen MP_WEBHOOK_SECRET cargado, así que solo pasa por ese atajo. Lo atrapa el e2e. Salvedad: según CLAUDE.md los e2e no corren en los PRs, solo al pushear a main. |
| `src/modules/payments/webhook-auth.ts` | equivalente | 2 | Cambian el valor inicial de ts o v1 por 'Stryker was here!'. Si el header trae la clave, ese valor se pisa al leerla. Si no la trae, igual se rechaza: un v1 de 17 caracteres no tiene el largo de un HMAC (matchesHmac, línea 145), y un manifiesto con ts 'Stryker was here!' solo coincidiría si alguien firmara ese texto literal con la clave real. |
| `src/modules/payments/webhook-auth.ts` | equivalente | 1 | `raw < 1e12` contra `raw <= 1e12` solo difiere si el ts es exactamente 1000000000000, un instante de 2001 que MercadoPago no puede mandar. En la práctica no cambia nada; un test de ese valor exacto no aporta. |
| `src/modules/payments/webhook-auth.ts` | ruido | 5 | Son el texto y los campos del logger.error que avisa que se tiró un aviso por viejo. El cambio no toca ni la llamada ni el nivel 'error', solo el contenido. Nadie lo compara: el logger no trata `module` de forma especial y ningún test ni código busca ese mensaje o esos campos. |
| `src/shared/time/operating-day.ts` | equivalente | 1 | Sacarle el `.slice(0, 5)` no cambia nada: con 'HH:MM' no recorta nada, y con 'HH:MM:SS' el split da tres pedazos pero la línea solo usa los dos primeros (horas y minutos). |
| `src/shared/time/operating-day.ts` | equivalente | 1 | Sacar el corte 'sin reloj, nada pasó' no cambia el resultado: con nowDate vacío, cualquier fecha no vacía es 'mayor' que '' y la línea 158 devuelve false igual. Si la fecha también viniera vacía, la última comparación contra un nowTime vacío también da false. |
| `src/shared/time/operating-day.ts` | equivalente | 1 | Cambiar `>` por `>=` al buscar el máximo solo hace que, ante un empate, se reasigne el mismo valor. El máximo final es el mismo. |
| `src/shared/time/operating-day.ts` | equivalente | 2 | Son atajos de velocidad para cutoff 0. Sin el atajo, la cuenta resta o suma 0 minutos y da exactamente la misma fecha o el mismo rango. Ningún consumidor compara si el objeto es el mismo. |
| `src/shared/time/physical-range.ts` | equivalente | 1 | Mismo caso que en operating-day: sin el slice, '20:00:00' se parte en tres pedazos y se usan solo los dos primeros. El resultado es idéntico. |
| `src/shared/time/physical-range.ts` | cubierto en otra capa | 1 | El cambio pierde los minutos: un turno de 20:30 a 21:30 quedaría guardado físicamente como 20:00 a 21:00. Los tests unitarios solo usan horas en punto, pero los tests de carrera contra Postgres real reservan 20:30–21:30 contra 21:00–22:00 y esperan que gane uno solo. El chequeo de choque y la restricción EXCLUDE comparan starts_at/ends_at (booking.service.ts:279-286, migración 041:13-15), así que con el cambio ya no chocarían, ganarían los dos y el test fallaría. |
| `src/shared/time/week-days.ts` | cubierto en otra capa | 2 | Vaciar la tabla entera o el nombre 'Sábado' rompe un test de componente (.tsx) que la medición no corrió: busca el texto literal 'Sábado' en el formulario de horarios, que sale de DAY_LABELS_LONG (ScheduleFields.tsx:205). |
| `src/shared/time/week-days.ts` | equivalente | 3 | Los tres tocan solo el control de 'no pasarse del final de la lista'. Si se pasa, indices[j + 1] es undefined, la segunda mitad de la condición da false y el bucle corta igual. El agrupado queda idéntico. |

## Qué conviene empezar a medir

Se pueden sumar a `stryker.config.mjs` (se prueban con tests unitarios):

- 🔴 `src/modules/billing/subscription-reconcile.service.ts` — Decide si a un complejo se le activa la suscripción a partir de lo que dice MercadoPago (src/modules/billing/subscription-reconcile.service.ts:114-177), frena que la plata de un complejo se le acredite a otro (líneas 123-128) y arma la clave que evita cobrar dos veces el mismo pago (línea 47-49). No toca la base: lo dice el propio archivo en las líneas 7-9, y solo importa tipos (líneas 1-2). Ya tiene su test unitario (tests/unit/subscription-reconcile-decision.test.ts). Es el primero que hay que sumar.
- 🔴 `src/modules/bookings/booking.charges.ts` — Calcula cuánto pagó un turno y cuánto le falta (src/modules/bookings/booking.charges.ts:11-24): la seña cuenta solo si está 'paid' o 'captured' (línea 20), y lo pendiente nunca baja de cero y queda en $0 si el turno entró en un acuerdo (línea 22). De este número sale la plata en la calle (booking.debts.ts:8 lo importa). Es puro, sin base, y tiene test propio (tests/unit/booking-charges.test.ts).
- 🔴 `src/lib/booking/pricing.ts` — No está en la lista de vecinos, pero es el agujero más grande. La medición ya incluye src/modules/bookings/deposit.ts (stryker.config.mjs:23), aunque ese archivo solo pasa la función de otro lado (src/modules/bookings/deposit.ts:65). La cuenta real de la seña vive en src/lib/booking/pricing.ts:120-122, junto con el precio de cada turno (priceForSlot / priceForRange, líneas 41-88), y hoy nadie la mide. Tiene tests unitarios (tests/unit/booking-pricing.test.ts, tests/unit/pricing-grid.test.ts).
- 🔴 `src/modules/payments/mp-token-refresh.ts` — Decide cuándo un error de MercadoPago justifica renovar el permiso del complejo y reintentar una sola vez (src/modules/payments/mp-token-refresh.ts:48-80 y 139-150). También reconoce el error de una suscripción ya cancelada en MP, sin el cual el dueño queda trabado al reactivar (líneas 124-133), y dunning.service.ts:6 lo usa para eso. No toca la base (único import: mercadopago, línea 8) y tiene test propio (tests/unit/mp-token-refresh.test.ts).
- 🟡 `src/modules/payments/mp-gateway.implementation.ts` — Es el traductor de MercadoPago. Cualquier estado de pago desconocido lo convierte en 'pending' (src/modules/payments/mp-gateway.implementation.ts:31-36), descarta las fechas ilegibles para que no se grabe un vencimiento imposible (líneas 46-50) y limpia el link de pago de la suscripción, sin lo cual ningún dueño podría pagar el plan (líneas 69-73). Tiene 9 tests unitarios. Es grande (710 líneas) y buena parte solo arma pedidos a MP, así que conviene sumarlo después de los de arriba.
- 🟢 `src/modules/payments/mp-breaker.gateway.ts` — Solo envuelve cada llamada a MP con el corte automático cuando MP falla (src/modules/payments/mp-breaker.gateway.ts:39-64). La lógica del corte ya está medida (mp-circuit-breaker.ts). Tiene test propio (tests/unit/mp-breaker.gateway.test.ts), pero aporta poco.

NO se suman a esta medición (su lógica solo se ejercita contra Postgres; darían huecos falsos):

- 🔴 `src/modules/billing/billing.service.ts` — Decide el monto que se le debita al complejo (subscriptionAmount, src/modules/billing/billing.service.ts:163-177), el texto que ve el pagador en MP y que sirve para reusar checkouts (billingReason, líneas 616-626), y el alta y la reactivación del plan. Pero son 1507 líneas mezcladas con consultas a la base (por ejemplo, línea 212). Sus tests unitarios simulan la base con respuestas armadas a mano (tests/unit/billing-checkout-reuse.test.ts, tests/unit/billing-subscribe-first-charge-date.test.ts:81-91). Medido entero daría muchos huecos falsos. Va en una medición aparte, o se suma solo si antes se separan sus funciones puras.
- 🔴 `src/modules/payments/payment.service.ts` — Es el corazón de las señas y las devoluciones: 1316 líneas con 37 puntos que tocan la base. Se ejercita de verdad solo contra Postgres (10 tests de integración). Va aparte.
- 🔴 `src/modules/bookings/booking.cancellation.ts` — Cancela reservas y decide qué pasa con la seña: 1010 líneas con 14 puntos que tocan la base y casi sin funciones puras exportadas (la única suelta es lateCancelAudit, línea 300). Lo prueban 13 tests de integración y 1 unitario. Va aparte.
- 🔴 `src/modules/billing/dunning.service.ts` — Mueve la suscripción entre activa y con pago atrasado según MP apruebe o rechace el cobro (onPaymentRejected / onPaymentApproved, src/modules/billing/dunning.service.ts:172 y 272). También evita que un pago viejo deshaga una baja (preapprovalIdMatches, líneas 160-166). Sus reglas puras son internas y solo se alcanzan pasando por consultas a la base. Va aparte.
- 🔴 `src/modules/billing/plus.service.ts` — Alta, baja y cobro del extra Plus (WhatsApp): 771 líneas con 26 puntos que tocan la base. Sus reglas puras (debitFor, línea 170; paymentPredatesQuote, línea 529) no se exportan. Ningún test unitario lo importa de verdad (0 en el reporte) y solo lo cubren 3 de integración. Va aparte.
- 🔴 `src/modules/billing/lifecycle.service.ts` — Cambios de estado del complejo y plazos de borrado (src/modules/billing/lifecycle.service.ts:37-40). Tiene 19 puntos que tocan la base. Va aparte.
- 🔴 `src/modules/payments/mp-webhook.handler.ts` — Procesa cada aviso de pago de MP dentro de transacciones contra la base (src/modules/payments/mp-webhook.handler.ts:3, 72, 110, 238). Sus 6 tests unitarios lo prueban con todo simulado. Va aparte.
- 🟡 `src/modules/payments/reconciliation.service.ts` — Cruza las cuentas de plata. Cada función recibe una conexión a Postgres (src/modules/payments/reconciliation.service.ts:1, 404, 470), así que sin base no se puede ejercitar.
- 🟡 `src/modules/cashflow/street-money.service.ts` — getStreetMoney junta tres consultas a la base (src/modules/cashflow/street-money.service.ts:92-139). La única parte pura es una suma de una línea (sumStreetMoney, líneas 142-144): no justifica meter el archivo entero en la medición.
- 🟡 `src/modules/cashflow/cashflow.service.ts` — Movimientos de caja con 9 puntos que tocan la base. Lo puro es poco: validateCashFlowCombo (src/modules/cashflow/cashflow.service.ts:39) y los mensajes de cobro repetido (líneas 347-358). Va aparte.
- 🔴 `src/modules/bookings/booking.service.ts` — Estados de la reserva y generación de turnos libres. Tiene funciones puras (assertSlotDuration, assertWholeHours y generateSlots en src/modules/bookings/booking.service.ts:107, 125 y 1261), pero en 1379 líneas con 29 puntos que tocan la base. Medirlo entero daría huecos falsos. Esas funciones se pueden sumar solo si antes se separan.

Orden para sumar a la medición: 1) subscription-reconcile.service.ts, 2) booking.charges.ts, 3) src/lib/booking/pricing.ts, 4) mp-token-refresh.ts, 5) mp-gateway.implementation.ts, 6) mp-breaker.gateway.ts. Los marcados measurableWithUnitTests=false NO se suman: van a una medición aparte contra Postgres.

Hueco que encontré: la medición ya incluye src/modules/bookings/deposit.ts (stryker.config.mjs:23), pero ese archivo solo pasa la función de otro lado (src/modules/bookings/deposit.ts:65). La cuenta real de la seña está en src/lib/booking/pricing.ts:120-122 y hoy nadie la mide. Además, el reporte fuera-de-alcance.json lista deposit.ts como afuera (líneas 135-139), cuando en realidad está adentro. Hay que corregir esa discrepancia.

Archivos de plata que casi ningún test usa de verdad (los demás tests lo reemplazan con un simulacro):
- src/modules/payments/payment.service.ts (señas y devoluciones): solo 2 tests unitarios lo usan de verdad (payment-service-deposit-cashflow, payment-service-external-refund) y 15 lo simulan (fuera-de-alcance.json:236-241). La mayoría de los tests de Server Actions que lo importan lo reemplazan con un simulacro.
- src/modules/billing/plus.service.ts (cobro del extra Plus): 0 tests unitarios y 3 que lo simulan (fuera-de-alcance.json:39-43). Solo lo prueban 3 tests de integración.
- src/modules/payments/mp-oauth.ts (conexión del complejo con MP): 1 test unitario contra 23 que lo simulan (fuera-de-alcance.json:200-205).
- src/modules/billing/billing.gateway.ts: 22 tests lo simulan (fuera-de-alcance.json:9-13), pero son 24 líneas que solo eligen qué conexión con MP usar (billing.gateway.ts:18-24). No es preocupante.

Los de schema/errors/mappers y mp-gateway.mock.ts (que es un simulacro para tests) no los recomiendo: no deciden nada o no son código de producción. mock-mp.ts, mp-connection.service.ts y mp-reconcile.service.ts no los leí en detalle, así que no opino sobre ellos. No corrí ningún test: todo sale de leer el código.
