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

Con esta versión ya en producción. Antes de escribirlo, contar en producción qué hay (con OK del dueño).

### Bloqueos y auditoría

- `tenant_player_bans`: los bloqueos manuales con texto libre pasan a `reason_code = 'other'` y `reason = 'Otro motivo'`. Filtro: `banned_by IS NOT NULL AND reason NOT IN` (los 6 textos de `BAN_REASON_LABELS`). No alcanza con `reason_code IS NULL`: si corre código viejo después de este (rollback), pisa `reason` con texto libre y deja el código anterior.
- Revisar antes los textos automáticos viejos: las primeras versiones del bloqueo por ausencias guardaban otro texto y completaban `banned_by` con el staff, así que ese filtro los tomaría como manuales.
- `audit_logs`: sacar `metadata.reason` de las filas `player.banned`. Las nuevas guardan `reasonCode`.
- `tenant_player_bans.reason` se sigue usando: guarda el texto fijo que leen la ficha y el checkout.

### `bookings.notes_internal`: dos releases, nunca uno

Drizzle nombra todas las columnas declaradas en el schema en cada `select()`, `insert` y `returning()`, aunque el código no las use. Si el `DROP COLUMN` sale junto con el cambio de código, la versión que todavía corre se queda sin poder leer ni cargar reservas.

1. **Primer release:** sacar la columna de `src/shared/db/schema/bookings.ts` y todas sus lecturas (`booking.mappers.ts`, `booking.types.ts`, `bookingResponseSchema` en `booking.schema.ts`, `reservas/queries.ts`, `booking.debts.ts`, `api/bookings`), más `scripts/audit/seed-audit-extras.ts` y los tests de integración que la usan para probar los triggers. La columna queda en la base.
2. **Segundo release, con el primero en producción:** `DROP COLUMN`. Postgres la oculta sin reescribir la tabla, así que el texto no se borra físicamente en ese momento.

Si antes del `DROP` se quiere vaciar la columna, la limpieza tiene que superar `enforce_booking_invariants_fn` (bloquea todo UPDATE de un turno terminal) **y conservar `updated_at`**, que el trigger `set_updated_at` pisa con `NOW()`. Si no, los turnos `completed` o `no_show` viejos reabren la ventana de 24 h para corregirlos, y `revertNoShowStrike`, que usa `MAX(updated_at)` para fechar la última ausencia, puede contar como reciente una falta vieja y disparar un bloqueo que no corresponde.

## Fuera de alcance

Quedan otros campos de texto libre que pueden nombrar personas:

- En pantalla: motivo al anular un fiado, "¿A nombre de quién?" del fiado, descripción de un movimiento de caja, motivo "Otro" al bloquear una cancha, notas de stock y notas de equipo en torneos.
- Sin pantalla que los mande, pero que el servidor todavía acepta: `notesPlayer` en la carga manual de un turno (se muestra en el detalle) y `note` en el cobro de un turno (queda como descripción del movimiento de caja).
