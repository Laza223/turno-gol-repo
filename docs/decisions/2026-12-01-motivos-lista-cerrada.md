# Sin texto libre sobre personas al bloquear, dar por jugado y cargar un turno

**Fecha:** 2026-12-01 · **Decide:** el dueño.

## Contexto

Una auditoría del panel encontró texto libre sobre personas, vetado por la Ley 25.326 (ver "Vetos de producto" en `CLAUDE.md`):

| Campo | Dónde se guardaba | Quién lo leía |
|---|---|---|
| "Motivo" de "Bloquear jugador" | `tenant_player_bans.reason` y copia en `audit_logs.metadata.reason` | Ficha del panel, **la persona bloqueada** en el checkout y su descarga de datos |
| "Nota interna" de "Dar por jugado" | `bookings.notes_internal`, línea `[Deuda] …` | Ninguna pantalla |
| "Nota" al cargar un turno | `bookings.notes_internal` | Ninguna pantalla |

## Decisión

1. El motivo del bloqueo manual es una lista cerrada (enum `ban_reason`, migración 123): Faltó sin avisar · Canceló a último momento · Quedó sin pagar · Problemas de conducta · Rompió algo del complejo · Otro motivo. Sin campo para detallar. Fuente: `src/shared/ban-reasons.ts`.
2. La persona bloqueada ve el motivo; con "Otro motivo" ve el bloqueo sin motivo.
3. Las dos notas se sacan, sin reemplazo.
4. Los textos ya guardados **no se borran en este cambio**: se limpian en el paso de contract.

## Paso de contract (pendiente)

Va en otro PR, con esta versión ya en producción:

- `tenant_player_bans`: los bloqueos manuales con `reason_code` NULL (`banned_by IS NOT NULL`) pasan a `reason_code = 'other'` y `reason = 'Otro motivo'`. Los automáticos tienen `banned_by` NULL y texto fijo del sistema: no se tocan.
- `audit_logs`: sacar `metadata.reason` de las filas `player.banned`. Las nuevas guardan `reasonCode`.
- `bookings.notes_internal`: vaciar y recién después dropear la columna, junto con su lectura (`booking.mappers.ts`, `reservas/queries.ts`, `booking.debts.ts`, `api/bookings`). El trigger `enforce_booking_invariants_fn` bloquea cualquier UPDATE sobre turnos terminales: la limpieza necesita una excepción en el trigger, o dropear la columna directamente.
- `tenant_player_bans.reason` se sigue usando: guarda el texto fijo que leen la ficha y el checkout.

## Fuera de alcance

Quedan otros campos de texto libre que pueden nombrar personas: motivo al anular un fiado, "¿A nombre de quién?" del fiado, descripción de un movimiento de caja, motivo "Otro" al bloquear una cancha, notas de stock y notas de equipo en torneos.
