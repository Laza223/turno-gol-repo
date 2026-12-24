import { sql } from 'drizzle-orm'
import { insertAuditLog } from '@/shared/db/audit'
import { withDisposableWorkerDb, type DbTx } from '@/shared/db/client'
import type { SuspensionDays, SuspensionReason } from '@/modules/rival/suspension.types'

/**
 * Lo que TurnoGol puede hacer en RIVAL sin que haya una denuncia (migr. 146): soltar un turno que
 * alguien vinculó sin ser suyo, suspender a quien lo hizo y levantar una suspensión. Las escrituras
 * van por las funciones `rival_mod_*` (solo el worker) y cada una deja su fila en `audit_logs` en
 * la misma transacción. Ninguna toca la reserva, la grilla ni los pagos.
 */

const TIMEOUT_MS = 10_000
const MAX_LINKED = 40
const MAX_SUSPENSIONS = 100

type Row = Record<string, unknown>

/** `stale` = ya no era como lo mostraba la pantalla: no se hizo nada. */
export type EnforcementOutcome = 'done' | 'stale'

/** Un turno que cargó el encargado y que hoy está vinculado a un partido de RIVAL. */
export type LinkedBooking = {
  matchdayId: string
  bookingId: string
  tenantName: string
  courtName: string
  startsAt: Date
  /** El nombre que anotó el encargado. */
  bookedAs: string
  creatorId: string
  creatorNickname: string
  creatorName: string
  creatorSuspended: boolean
}

export type CurrentSuspension = {
  id: string
  nickname: string
  accountName: string
  reason: SuspensionReason
  since: Date
  endsAt: Date | null
}

async function rowsOf(
  tx: Pick<DbTx, 'execute'>,
  query: Parameters<DbTx['execute']>[0],
): Promise<Row[]> {
  return (await tx.execute(query)) as unknown as Row[]
}

/** `%` y `_` escritos en la búsqueda son texto, no comodines. */
const likeOf = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`

/**
 * Los turnos tomados por nombre (o por la cadena de un Fijo), de hace 7 días en adelante. Los que la
 * persona reservó con su cuenta no salen: son suyos. Tampoco un partido de club con resultado.
 */
export async function listLinkedBookings(q: string | null): Promise<LinkedBooking[]> {
  return withDisposableWorkerDb(TIMEOUT_MS, async (db) => {
    const rows = await rowsOf(
      db,
      sql`
        SELECT m.id, b.id AS booking_id, t.name AS tenant_name, c.name AS court_name, b.starts_at,
               COALESCE(NULLIF(btrim(b.guest_name), ''), 'Sin nombre') AS booked_as,
               p.id AS creator_id, COALESCE(pc.nickname, 'Jugador') AS nickname,
               btrim(p.first_name || ' ' || COALESCE(p.last_name, '')) AS account_name,
               EXISTS (
                 SELECT 1 FROM rival_suspensions s
                 WHERE s.player_id = p.id AND s.lifted_at IS NULL
                   AND (s.ends_at IS NULL OR s.ends_at > now())
               ) AS suspended
        FROM rival_matchdays m
        JOIN bookings b ON b.id = m.booking_id
        JOIN courts c ON c.id = b.court_id
        JOIN tenants t ON t.id = m.tenant_id
        JOIN players p ON p.id = m.creator_player_id
        LEFT JOIN rival_player_cards pc ON pc.player_id = p.id
        WHERE m.status = 'open'
          AND m.booking_link_source IN ('grid', 'fijo')
          AND b.starts_at > now() - interval '7 days'
          AND NOT EXISTS (SELECT 1 FROM rival_club_results r WHERE r.matchday_id = m.id)
          AND (${q}::text IS NULL OR t.name ILIKE ${q === null ? null : likeOf(q)}::text
               OR b.guest_name ILIKE ${q === null ? null : likeOf(q)}::text)
        -- Primero los que vienen, que son los que hay que soltar a tiempo.
        ORDER BY b.starts_at <= now(), abs(extract(epoch FROM b.starts_at - now())), m.id
        LIMIT ${MAX_LINKED}
      `,
    )
    return rows.map((r) => ({
      matchdayId: String(r.id),
      bookingId: String(r.booking_id),
      tenantName: String(r.tenant_name),
      courtName: String(r.court_name),
      startsAt: new Date(String(r.starts_at)),
      bookedAs: String(r.booked_as),
      creatorId: String(r.creator_id),
      creatorNickname: String(r.nickname),
      creatorName: String(r.account_name),
      creatorSuspended: r.suspended === true,
    }))
  })
}

/** Las suspensiones vigentes, primero la más nueva. */
export async function listSuspensions(): Promise<CurrentSuspension[]> {
  return withDisposableWorkerDb(TIMEOUT_MS, async (db) => {
    const rows = await rowsOf(
      db,
      sql`
        SELECT s.id, s.reason, s.created_at, s.ends_at,
               COALESCE(pc.nickname, 'Jugador') AS nickname,
               btrim(p.first_name || ' ' || COALESCE(p.last_name, '')) AS account_name
        FROM rival_suspensions s
        JOIN players p ON p.id = s.player_id
        LEFT JOIN rival_player_cards pc ON pc.player_id = s.player_id
        WHERE s.lifted_at IS NULL AND (s.ends_at IS NULL OR s.ends_at > now())
        ORDER BY s.created_at DESC
        LIMIT ${MAX_SUSPENSIONS}
      `,
    )
    return rows.map((r) => ({
      id: String(r.id),
      nickname: String(r.nickname),
      accountName: String(r.account_name),
      reason: r.reason as SuspensionReason,
      since: new Date(String(r.created_at)),
      endsAt: r.ends_at == null ? null : new Date(String(r.ends_at)),
    }))
  })
}

async function write(fn: (tx: DbTx) => Promise<EnforcementOutcome>): Promise<EnforcementOutcome> {
  return withDisposableWorkerDb(TIMEOUT_MS, (db) => db.transaction(fn))
}

/** Suelta el turno: el partido sigue, sin turno, y quien lo tenía no lo puede volver a tomar. */
export async function releaseBooking(
  matchdayId: string,
  bookingId: string,
  adminId: string,
): Promise<EnforcementOutcome> {
  return write(async (tx) => {
    const [r] = await rowsOf(
      tx,
      sql`SELECT rival_mod_unlink(${matchdayId}::uuid, ${bookingId}::uuid) AS ok`,
    )
    if (r?.ok !== true) return 'stale'
    const [m] = await rowsOf(
      tx,
      sql`SELECT tenant_id FROM rival_matchdays WHERE id = ${matchdayId}::uuid`,
    )
    await insertAuditLog(tx, {
      tenantId: String(m!.tenant_id),
      actorId: adminId,
      actorType: 'system',
      action: 'rival.booking_released',
      resourceType: 'rival_matchday',
      resourceId: matchdayId,
      metadata: { booking_id: bookingId },
    })
    return 'done'
  })
}

/** Dentro de la transacción de quien llama. `false` = la cuenta ya no está activa. */
export async function suspendInTx(
  tx: DbTx,
  playerId: string,
  days: SuspensionDays,
  reason: SuspensionReason,
  adminId: string,
  tenantId: string | null,
): Promise<boolean> {
  const [r] = await rowsOf(
    tx,
    sql`SELECT rival_mod_suspend(${playerId}::uuid, ${days}::int, ${reason}) AS ok`,
  )
  if (r?.ok !== true) return false
  await insertAuditLog(tx, {
    tenantId,
    actorId: adminId,
    actorType: 'system',
    action: 'rival.suspended',
    resourceType: 'player',
    resourceId: playerId,
    metadata: { days, reason },
  })
  return true
}

export async function suspendPlayer(
  playerId: string,
  days: SuspensionDays,
  reason: SuspensionReason,
  adminId: string,
): Promise<EnforcementOutcome> {
  return write(async (tx) =>
    (await suspendInTx(tx, playerId, days, reason, adminId, null)) ? 'done' : 'stale',
  )
}

export async function liftSuspension(
  suspensionId: string,
  adminId: string,
): Promise<EnforcementOutcome> {
  return write(async (tx) => {
    const [r] = await rowsOf(tx, sql`SELECT rival_mod_lift(${suspensionId}::uuid) AS ok`)
    if (r?.ok !== true) return 'stale'
    const [s] = await rowsOf(
      tx,
      sql`SELECT player_id FROM rival_suspensions WHERE id = ${suspensionId}::uuid`,
    )
    await insertAuditLog(tx, {
      tenantId: null,
      actorId: adminId,
      actorType: 'system',
      action: 'rival.suspension_lifted',
      resourceType: 'player',
      resourceId: String(s!.player_id),
    })
    return 'done'
  })
}
