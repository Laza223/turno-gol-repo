import { sql } from 'drizzle-orm'
import { withPlayerContext, type DbTx } from '@/shared/db/client'
import { uuid } from '@/shared/validation/primitives'
import { isMatchdayCode } from './matchday.schema'
import { scheduleRivalMail } from './rival-mail.service'
import { mapRivalDbError, RivalError } from './rival.errors'
import type {
  FijoHistoryRow,
  FijoListItem,
  FijoMember,
  FijoPage,
  FijoSummary,
  FijoTableRow,
} from './fijo.types'

/**
 * Mis Fijos (migr. 136). Las tablas son deny-all para la app: todo pasa por las funciones
 * `rival_fijo_*`, que solo responden a un miembro activo (`rival_not_found` para el resto, igual
 * que si el grupo no existiera). Quién está habilitado a ver RIVAL lo decide quien llama.
 */

type Row = Record<string, unknown>

/** De a cuántas fechas pagina el historial. */
const FIJO_HISTORY_PAGE = 20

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

// `tx.execute` devuelve timestamptz como string (ver client.ts).
const toDate = (v: unknown): Date => new Date(String(v))
const strOrNull = (v: unknown): string | null => (v == null ? null : String(v))
const hhmm = (v: unknown): string => String(v).slice(0, 5)

function requireId(id: string): void {
  if (!uuid.safeParse(id).success) throw new RivalError('rival_not_found')
}

/** El apodo y la versión de las reglas que aceptó; `null` = nunca entró a RIVAL. */
export async function getRivalCard(
  playerId: string,
): Promise<{ nickname: string; termsVersion: string } | null> {
  return inPlayerContext(playerId, async (tx) => {
    const [r] = await rowsOf(tx, sql`SELECT * FROM rival_card_mine()`)
    return r ? { nickname: String(r.nickname), termsVersion: String(r.terms_version) } : null
  })
}

/** Mis Fijos, con la próxima fecha armada. */
export async function listFijos(playerId: string): Promise<FijoListItem[]> {
  return inPlayerContext(playerId, async (tx) =>
    (await rowsOf(tx, sql`SELECT * FROM rival_fijo_list()`)).map((r) => ({
      id: String(r.fijo_id),
      name: String(r.name),
      nameIsCustom: r.name_is_custom === true,
      weekday: Number(r.weekday),
      localTime: hhmm(r.local_time),
      tenantName: String(r.tenant_name),
      nextStartsAt: r.next_starts_at == null ? null : toDate(r.next_starts_at),
      myStatus: r.my_status === 'starter' || r.my_status === 'bench' ? r.my_status : null,
    })),
  )
}

/** La pantalla del grupo. `null` = no existe o no soy miembro (no se distingue). */
export async function getFijoPage(playerId: string, fijoId: string): Promise<FijoPage | null> {
  if (!uuid.safeParse(fijoId).success) return null
  try {
    return await inPlayerContext(playerId, async (tx) => {
      const [s] = await rowsOf(tx, sql`SELECT * FROM rival_fijo_summary(${fijoId}::uuid)`)
      if (!s) return null
      const summary = toSummary(fijoId, s)
      const table = (await rowsOf(tx, sql`SELECT * FROM rival_fijo_table(${fijoId}::uuid)`)).map(
        toTableRow,
      )
      const history = await readHistory(tx, fijoId, null)
      const roster = (await rowsOf(tx, sql`SELECT * FROM rival_fijo_roster(${fijoId}::uuid)`)).map(
        toMember,
      )
      return { summary, table, history, roster }
    })
  } catch (err) {
    if (err instanceof RivalError && err.code === 'rival_not_found') return null
    throw err
  }
}

/** Las fechas anteriores a `before`. */
export async function getFijoHistory(
  playerId: string,
  fijoId: string,
  before: Date,
): Promise<FijoHistoryRow[]> {
  requireId(fijoId)
  return inPlayerContext(playerId, (tx) => readHistory(tx, fijoId, before))
}

async function readHistory(
  tx: DbTx,
  fijoId: string,
  before: Date | null,
): Promise<FijoHistoryRow[]> {
  const rows = await rowsOf(
    tx,
    sql`SELECT * FROM rival_fijo_history(${fijoId}::uuid,
      ${before ? before.toISOString() : null}::timestamptz, ${FIJO_HISTORY_PAGE}::int)`,
  )
  return rows.map((r) => ({
    code: String(r.invite_code),
    startsAt: toDate(r.starts_at),
    bookingState:
      r.booking_state === 'verified' || r.booking_state === 'lost' ? r.booking_state : 'unlinked',
    score:
      r.white_score == null ? null : { white: Number(r.white_score), bib: Number(r.bib_score) },
    figura: strOrNull(r.figura),
    canLoad: r.can_load === true,
  }))
}

function toSummary(id: string, r: Row): FijoSummary {
  return {
    id,
    name: String(r.name),
    nameIsCustom: r.name_is_custom === true,
    weekday: Number(r.weekday),
    localTime: hhmm(r.local_time),
    tenantName: String(r.tenant_name),
    isAdmin: r.my_role === 'admin',
    otherAdmin: strOrNull(r.other_admin),
    heir: strOrNull(r.heir),
    countedDates: Number(r.counted),
    nextCode: strOrNull(r.next_code),
    pending:
      r.pending_code == null
        ? null
        : { code: String(r.pending_code), startsAt: toDate(r.pending_starts_at) },
  }
}

function toTableRow(r: Row): FijoTableRow {
  return {
    nickname: String(r.nickname),
    points: Number(r.points),
    played: Number(r.played),
    wins: Number(r.wins),
    streak: Number(r.streak),
    goals: Number(r.goals),
    isMe: r.is_me === true,
  }
}

function toMember(r: Row): FijoMember {
  return {
    memberId: String(r.member_id),
    nickname: String(r.nickname),
    avatarUrl: strOrNull(r.avatar_url),
    isAdmin: r.role === 'admin',
    isMe: r.is_me === true,
  }
}

/** Lo que La cancha muestra del Fijo a quien tiene cuenta; el id solo si es miembro. */
export async function getMatchdayFijo(
  playerId: string,
  code: string,
): Promise<{ fijoId: string | null; customName: string | null } | null> {
  if (!isMatchdayCode(code)) return null
  return inPlayerContext(playerId, async (tx) => {
    const [r] = await rowsOf(tx, sql`SELECT * FROM rival_md_fijo(${code})`)
    return r ? { fijoId: strOrNull(r.fijo_id), customName: strOrNull(r.custom_name) } : null
  })
}

/** `null` o vacío = vuelve al nombre automático. El filtro de palabras lo aplica quien llama. */
export async function renameFijo(
  playerId: string,
  fijoId: string,
  name: string | null,
): Promise<void> {
  requireId(fijoId)
  await inPlayerContext(playerId, (tx) =>
    tx.execute(sql`SELECT rival_fijo_rename(${fijoId}::uuid, ${name}::text)`),
  )
}

export async function setFijoSlot(
  playerId: string,
  fijoId: string,
  weekday: number,
  localTime: string,
): Promise<'saved' | 'slot_taken'> {
  requireId(fijoId)
  return inPlayerContext(playerId, async (tx) => {
    const [r] = await rowsOf(
      tx,
      sql`SELECT rival_fijo_set_slot(${fijoId}::uuid, ${weekday}::int, ${localTime}::time) AS o`,
    )
    return r?.o === 'slot_taken' ? 'slot_taken' : 'saved'
  })
}

export async function setFijoAdmin(
  playerId: string,
  fijoId: string,
  memberId: string,
  isAdmin: boolean,
): Promise<void> {
  requireId(fijoId)
  requireId(memberId)
  const role = isAdmin ? 'admin' : 'member'
  await inPlayerContext(playerId, (tx) =>
    tx.execute(sql`SELECT rival_fijo_set_role(${fijoId}::uuid, ${memberId}::uuid, ${role})`),
  )
}

export async function removeFijoMember(
  playerId: string,
  fijoId: string,
  memberId: string,
): Promise<void> {
  requireId(fijoId)
  requireId(memberId)
  // También lo baja de las fechas del Fijo que no empezaron (decisión 2026-12-19). Ya commiteado,
  // a quien subió del banco le llega el mail de siempre (`scheduleRivalMail` nunca lanza).
  const promoted = await inPlayerContext(playerId, async (tx) =>
    (
      (await tx.execute(
        sql`SELECT * FROM rival_fijo_remove(${fijoId}::uuid, ${memberId}::uuid)`,
      )) as unknown as Record<string, unknown>[]
    ).filter((r) => r.player_id != null),
  )
  await Promise.all(
    promoted.map((r) =>
      scheduleRivalMail({
        type: 'md_promoted',
        matchdayId: String(r.matchday_id),
        entryId: String(r.entry_id),
      }),
    ),
  )
}

export async function leaveFijo(playerId: string, fijoId: string): Promise<void> {
  requireId(fijoId)
  await inPlayerContext(playerId, (tx) => tx.execute(sql`SELECT rival_fijo_leave(${fijoId}::uuid)`))
}
