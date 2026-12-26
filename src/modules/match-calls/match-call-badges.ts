import { sql } from 'drizzle-orm'
import type { DbTx } from '@/shared/db/client'
import type { MatchCallBadge, MatchCallKind } from './match-call.types'

/**
 * Los avisos abiertos de estos turnos, para marcarlos en la Grilla. Aparte del servicio: esto lo
 * importan las consultas de turnos, que otras vistas y stories arrastran, así que acá no se importa
 * nada de servidor como valor (el servicio trae `node:crypto`; el flag, el cliente de la base).
 *
 * El flag se lee primero y con la misma conexión: es lo que sostiene a la Grilla y a Hoy si el
 * código sale antes que la migración 150. Sin su fila no se tocan las tablas nuevas.
 */
export async function openMatchCallsByBooking(
  tenantId: string,
  bookingIds: string[],
  tx: DbTx,
): Promise<Map<string, MatchCallBadge>> {
  if (bookingIds.length === 0) return new Map()
  const flag = (await tx.execute(sql`
    SELECT 1 FROM feature_flags WHERE key = 'match_calls' AND tenant_id IS NULL AND value
  `)) as unknown as unknown[]
  if (flag.length === 0) return new Map()
  const ids = sql.join(
    bookingIds.map((id) => sql`${id}::uuid`),
    sql`, `,
  )
  const rows = (await tx.execute(sql`
    SELECT c.id, c.booking_id, c.kind, c.players_wanted
    FROM match_calls c
    WHERE c.tenant_id = ${tenantId} AND c.closed_at IS NULL
      AND c.booking_id IN (${ids}) AND match_call_is_open(c.id)
  `)) as unknown as Array<{
    id: string
    booking_id: string
    kind: MatchCallKind
    players_wanted: number | null
  }>
  return new Map(
    rows.map((r) => [r.booking_id, { id: r.id, kind: r.kind, playersWanted: r.players_wanted }]),
  )
}
