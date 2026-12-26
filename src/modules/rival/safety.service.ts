import { sql } from 'drizzle-orm'
import { captureException } from '@/lib/sentry'
import { withPlayerContext, type DbTx } from '@/shared/db/client'
import { uuid } from '@/shared/validation/primitives'
import { isMatchdayCode } from './matchday.schema'
import { mapRivalDbError, RivalError } from './rival.errors'
import type {
  AcceptedApplicant,
  BlockedPerson,
  NameRef,
  PersonInfo,
  PersonRef,
  PersonReportReason,
  PlayedMatch,
} from './safety.types'

/**
 * Bloquear y denunciar (migr. 145). Las tablas son deny-all para la app: todo pasa por funciones
 * que resuelven quién es la persona a partir del lugar donde se la ve, solo si quien pide la puede
 * ver. Ninguna devuelve `player_id`, y ninguna denuncia tiene efecto por sí sola.
 */

type Row = Record<string, unknown>

async function inPlayerContext<T>(playerId: string, fn: (tx: DbTx) => Promise<T>): Promise<T> {
  try {
    return await withPlayerContext(playerId, fn)
  } catch (err) {
    throw mapRivalDbError(err) ?? err
  }
}

async function rowsOf(tx: Pick<DbTx, 'execute'>, query: ReturnType<typeof sql>): Promise<Row[]> {
  return (await tx.execute(query)) as unknown as Row[]
}

export async function blockPerson(playerId: string, person: PersonRef): Promise<void> {
  await inPlayerContext(playerId, async (tx) => {
    await rowsOf(tx, sql`SELECT rival_block(${person.kind}, ${person.ref}::uuid, ${person.code})`)
  })
}

export async function unblockPerson(playerId: string, blockId: string): Promise<void> {
  if (!uuid.safeParse(blockId).success) throw new RivalError('rival_not_found')
  await inPlayerContext(playerId, async (tx) => {
    await rowsOf(tx, sql`SELECT rival_unblock(${blockId}::uuid)`)
  })
}

/**
 * A quién bloqueé. Si falla la lectura devuelve vacío: las pantallas que la muestran son de otra
 * cosa (y el código puede llegar antes que la migración).
 */
export async function listBlocked(playerId: string): Promise<BlockedPerson[]> {
  try {
    return await inPlayerContext(playerId, async (tx) =>
      (await rowsOf(tx, sql`SELECT * FROM rival_blocks_mine()`)).map((r) => ({
        blockId: String(r.block_id),
        nickname: String(r.nickname),
      })),
    )
  } catch (err) {
    captureException(err, { tags: { module: 'rival-safety', step: 'blocks' } })
    return []
  }
}

/** Mis últimos partidos jugados (migr. 151): desde ahí se bloquea o denuncia a alguien. */
export async function listPlayed(playerId: string): Promise<PlayedMatch[]> {
  try {
    return await inPlayerContext(playerId, async (tx) =>
      (await rowsOf(tx, sql`SELECT * FROM rival_md_played()`)).map((r) => ({
        code: String(r.code),
        startsAt: new Date(String(r.starts_at)),
        tenantName: String(r.tenant_name),
      })),
    )
  } catch (err) {
    captureException(err, { tags: { module: 'rival-safety', step: 'played' } })
    return []
  }
}

/** `null` = no la puedo ver (o ya no está). */
export async function getPersonInfo(
  playerId: string,
  person: PersonRef,
): Promise<PersonInfo | null> {
  return inPlayerContext(playerId, async (tx) => {
    const [r] = await rowsOf(
      tx,
      sql`SELECT * FROM rival_person_info(${person.kind}, ${person.ref}::uuid, ${person.code})`,
    )
    if (!r) return null
    return {
      nickname: String(r.nickname),
      blockId: r.block_id == null ? null : String(r.block_id),
      canReportNoShow: r.can_report_no_show === true,
    }
  })
}

export async function reportPerson(
  playerId: string,
  target: PersonRef | NameRef,
  reason: PersonReportReason,
): Promise<string> {
  return inPlayerContext(playerId, async (tx) => {
    const [r] = await rowsOf(
      tx,
      sql`SELECT rival_person_report(${target.kind}, ${target.ref}::uuid, ${target.code},
        ${reason}) AS id`,
    )
    return String(r!.id)
  })
}

/** Quienes entraron por un aviso a un partido que ya pasó, para quien lo maneja. */
export async function listAcceptedApplicants(
  playerId: string,
  code: string,
): Promise<AcceptedApplicant[]> {
  if (!isMatchdayCode(code)) return []
  try {
    return await inPlayerContext(playerId, async (tx) =>
      (await rowsOf(tx, sql`SELECT * FROM rival_search_accepted(${code})`)).map((r) => ({
        applicationId: String(r.application_id),
        nickname: String(r.nickname),
      })),
    )
  } catch (err) {
    captureException(err, { tags: { module: 'rival-safety', step: 'accepted' } })
    return []
  }
}

/** ¿TurnoGol me sacó el apodo y todavía no elegí otro? */
export async function wasNicknameRemoved(playerId: string): Promise<boolean> {
  try {
    return await inPlayerContext(playerId, async (tx) => {
      const [r] = await rowsOf(tx, sql`SELECT rival_card_nickname_removed() AS removed`)
      return r?.removed === true
    })
  } catch (err) {
    captureException(err, { tags: { module: 'rival-safety', step: 'nickname' } })
    return false
  }
}

/**
 * De esos partidos de v1, los que organiza alguien con quien hay un bloqueo. Va en su propia
 * transacción y ante un error devuelve vacío: v1 sigue como antes.
 */
export async function blockedBoardMatches(
  playerId: string,
  matchIds: readonly string[],
): Promise<Set<string>> {
  const ids = matchIds.filter((id) => uuid.safeParse(id).success)
  if (ids.length === 0) return new Set()
  const list = sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `,
  )
  try {
    return await inPlayerContext(playerId, async (tx) => {
      const rows = await rowsOf(tx, sql`SELECT rival_block_v1_hidden(ARRAY[${list}]) AS id`)
      return new Set(rows.map((r) => String(r.id)))
    })
  } catch (err) {
    captureException(err, { tags: { module: 'rival-safety', step: 'board' } })
    return new Set()
  }
}

/**
 * De un partido de v1 que organizo, los pedidos pendientes de gente con la que hay un bloqueo.
 * Igual que arriba: ante un error devuelve vacío y v1 sigue como antes.
 */
export async function blockedBoardRequests(
  playerId: string,
  matchId: string,
): Promise<Set<string>> {
  if (!uuid.safeParse(matchId).success) return new Set()
  try {
    return await inPlayerContext(playerId, async (tx) => {
      const rows = await rowsOf(tx, sql`SELECT rival_block_v1_requests(${matchId}::uuid) AS id`)
      return new Set(rows.map((r) => String(r.id)))
    })
  } catch (err) {
    captureException(err, { tags: { module: 'rival-safety', step: 'requests' } })
    return new Set()
  }
}
