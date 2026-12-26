import { sql } from 'drizzle-orm'
import { withPlayerContext, type DbTx } from '@/shared/db/client'
import { uuid } from '@/shared/validation/primitives'
import { isClubColor, isClubPattern, isClubShield, type ClubLook } from './club-visual'
import { isClubToken } from './club.service'
import { isMatchdayCode } from './matchday.schema'
import {
  intArray,
  isTenantVisible,
  readOwnBooking,
  readResultFrom,
  uuidArray,
} from './matchday.service'
import type { MatchdayRole } from './matchday.schema'
import { mapRivalDbError, RivalError } from './rival.errors'
import type { ClubRole } from './club.types'
import type {
  ClubBadge,
  ClubHistoryRow,
  ClubHomeRow,
  ClubMatchOfferStatus,
  ClubMatchPlayer,
  ClubMatchView,
  ClubResultInput,
  ClubSide,
} from './club-match.types'

/**
 * Partido de club y resultado oficial (migr. 140). Las tablas son deny-all para la app: todo pasa
 * por las funciones `rival_club_match_*` y `rival_club_result_*`, que deciden quién es capitán o
 * subcapitán de cada lado, el tope por club, el mínimo de cuentas y los 7 días. Quién puede ARMAR
 * (la lista de emails) lo decide quien llama; aceptar y anotarse no lo piden.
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

const toDate = (v: unknown): Date => new Date(String(v))
const numOrNull = (v: unknown): number | null => (v == null ? null : Number(v))
const sideOf = (v: unknown): ClubSide => (v === 'away' ? 'away' : 'home')
const roleOrNull = (v: unknown): ClubRole | null =>
  v === 'captain' || v === 'vice' || v === 'player' ? v : null

function lookOf(r: Row, prefix: string): ClubLook {
  const shield = r[`${prefix}shield`]
  const pattern = r[`${prefix}pattern`]
  const a = r[`${prefix}color_a`]
  const b = r[`${prefix}color_b`]
  return {
    initials: String(r[`${prefix}initials`] ?? ''),
    shield: isClubShield(shield) ? shield : 'swiss',
    pattern: isClubPattern(pattern) ? pattern : 'solid',
    colorA: isClubColor(a) ? a : 'blue',
    colorB: isClubColor(b) ? b : 'yellow',
  }
}

const badgeOf = (r: Row, prefix: string): ClubBadge => ({
  name: String(r[`${prefix}name`]),
  look: lookOf(r, prefix),
})

function requireCode(code: string): void {
  if (!isMatchdayCode(code)) throw new RivalError('rival_not_found')
}

export type CreateClubMatchInput = {
  tenantId: string
  bookingId: string | null
  /** Sin reserva: la hora elegida. Con reserva se ignora (sale del turno). */
  startsAt: Date | null
  format: number | null
  creatorRole: MatchdayRole | 'none'
}

/** Arma el partido de mi club. Devuelve el código del link. */
export async function createClubMatch(
  playerId: string,
  input: CreateClubMatchInput,
): Promise<{ code: string; created: boolean }> {
  if (input.bookingId !== null && !uuid.safeParse(input.bookingId).success) {
    throw new RivalError('rival_booking_mismatch')
  }
  return inPlayerContext(playerId, async (tx) => {
    // Con reserva, el complejo sale de ella (Armar desde Mis reservas no manda el complejo).
    let tenantId = input.tenantId
    if (input.bookingId) {
      const b = await readOwnBooking(tx, playerId, input.bookingId)
      if (!b) throw new RivalError('rival_booking_mismatch')
      tenantId = b.tenantId
    }
    if (!uuid.safeParse(tenantId).success || !(await isTenantVisible(tx, tenantId))) {
      throw new RivalError('rival_tenant_unavailable')
    }
    const [r] = await rowsOf(
      tx,
      sql`SELECT * FROM rival_club_match_create(${tenantId}::uuid, ${input.bookingId}::uuid,
        ${input.startsAt ? input.startsAt.toISOString() : null}::timestamptz,
        ${input.format}::int, ${input.creatorRole})`,
    )
    return { code: String(r?.invite_code), created: r?.created === true }
  })
}

/** El partido de club por su link, con sesión. `null` = no es un partido de club. */
export async function getClubMatchView(
  playerId: string,
  code: string,
): Promise<ClubMatchView | null> {
  if (!isMatchdayCode(code)) return null
  return inPlayerContext(playerId, async (tx) => {
    const [r] = await rowsOf(tx, sql`SELECT * FROM rival_club_match_view(${code})`)
    if (!r) return null
    const resultFrom = await readResultFrom(tx, code)
    return {
      home: { ...badgeOf(r, 'home_'), signed: Number(r.home_signed) },
      away: r.away_name == null ? null : { ...badgeOf(r, 'away_'), signed: Number(r.away_signed) },
      cap: Number(r.cap),
      minPlayers: Number(r.min_players),
      mySide: r.my_side == null ? null : sideOf(r.my_side),
      myClubRole: roleOrNull(r.my_role),
      myEntryId: r.my_entry_id == null ? null : String(r.my_entry_id),
      rivalToken: r.rival_token == null ? null : String(r.rival_token),
      result:
        r.result_status == null
          ? null
          : {
              status:
                r.result_status === 'confirmed' || r.result_status === 'no_agreement'
                  ? r.result_status
                  : 'pending',
              home: r.home_score == null ? null : Number(r.home_score),
              away: r.away_score == null ? null : Number(r.away_score),
              round: Number(r.result_round),
              proposedBy: sideOf(r.proposed_side),
              figuraEntryId: r.figura_entry_id == null ? null : String(r.figura_entry_id),
            },
      resultFrom,
      resultUntil: toDate(r.result_until),
      canPropose: r.can_propose === true,
      canConfirm: r.can_confirm === true,
      official: r.official === true,
    }
  })
}

/** Los anotados de los dos clubes, con sesión. */
export async function getClubMatchRoster(
  playerId: string,
  code: string,
): Promise<ClubMatchPlayer[]> {
  if (!isMatchdayCode(code)) return []
  return inPlayerContext(playerId, async (tx) =>
    (await rowsOf(tx, sql`SELECT * FROM rival_club_match_roster(${code})`)).map((r) => ({
      entryId: String(r.entry_id),
      side: sideOf(r.side),
      nickname: String(r.nickname),
      number: numOrNull(r.number),
      role: r.play_role === 'goalkeeper' ? 'goalkeeper' : 'field',
      clubRole: roleOrNull(r.club_role),
      goals: Number(r.goals),
      isMe: r.is_me === true,
    })),
  )
}

/** Lo que ve quien abre el link para el otro capitán. `null` = link que no anda. */
export async function getClubMatchOffer(
  playerId: string,
  code: string,
  token: string,
): Promise<{ status: ClubMatchOfferStatus; myClubName: string | null } | null> {
  if (!isMatchdayCode(code) || !isClubToken(token)) return null
  return inPlayerContext(playerId, async (tx) => {
    const [r] = await rowsOf(tx, sql`SELECT * FROM rival_club_match_offer(${code}, ${token})`)
    if (!r) return null
    const s = r.status
    const status: ClubMatchOfferStatus =
      s === 'own' ||
      s === 'taken' ||
      s === 'closed' ||
      s === 'no_club' ||
      s === 'not_captain' ||
      s === 'not_ready'
        ? s
        : 'ok'
    return { status, myClubName: r.my_club_name == null ? null : String(r.my_club_name) }
  })
}

export async function acceptClubMatch(playerId: string, code: string, token: string) {
  requireCode(code)
  if (!isClubToken(token)) throw new RivalError('rival_not_found')
  await inPlayerContext(playerId, (tx) =>
    tx.execute(sql`SELECT rival_club_match_accept(${code}, ${token})`),
  )
}

export async function joinClubMatch(
  playerId: string,
  code: string,
  role: MatchdayRole,
): Promise<{ joined: boolean }> {
  requireCode(code)
  return inPlayerContext(playerId, async (tx) => {
    const [r] = await rowsOf(tx, sql`SELECT * FROM rival_club_match_join(${code}, ${role})`)
    return { joined: r?.joined === true }
  })
}

/** "Me bajo" de un partido de club: es el mismo de siempre (`rival_md_leave`). */
export async function leaveClubMatch(playerId: string, code: string): Promise<void> {
  requireCode(code)
  await inPlayerContext(playerId, (tx) => tx.execute(sql`SELECT * FROM rival_md_leave(${code})`))
}

/** Cancelar: solo el dirigente local (lo decide la base). */
export async function cancelClubMatch(playerId: string, code: string): Promise<void> {
  requireCode(code)
  await inPlayerContext(playerId, (tx) => tx.execute(sql`SELECT rival_md_cancel(${code})`))
}

function goalArrays(goals: ClubResultInput['goals']) {
  return {
    entries: uuidArray(goals.map((g) => g.entryId)),
    counts: intArray(goals.map((g) => g.count)),
  }
}

function checkGoals(goals: ClubResultInput['goals']): void {
  for (const g of goals) {
    if (!uuid.safeParse(g.entryId).success) throw new RivalError('rival_invalid_input')
    if (!Number.isInteger(g.count) || g.count < 1 || g.count > 99) {
      throw new RivalError('rival_invalid_input')
    }
  }
}

/** Cargar o corregir. `saved` o `no_agreement` (la tercera corrección no coincide). */
export async function proposeClubResult(
  playerId: string,
  code: string,
  input: ClubResultInput,
): Promise<'saved' | 'no_agreement'> {
  requireCode(code)
  checkGoals(input.goals)
  if (input.figuraEntryId !== null && !uuid.safeParse(input.figuraEntryId).success) {
    throw new RivalError('rival_figura_invalid')
  }
  const g = goalArrays(input.goals)
  return inPlayerContext(playerId, async (tx) => {
    const [r] = await rowsOf(
      tx,
      sql`SELECT rival_club_result_propose(${code}, ${input.home}::int, ${input.away}::int,
        ${g.entries}, ${g.counts}, ${input.figuraEntryId}::uuid) AS outcome`,
    )
    return r?.outcome === 'no_agreement' ? 'no_agreement' : 'saved'
  })
}

/** Confirmar el marcador que se vio. `stale` = cambió mientras tanto (no confirma). */
export async function confirmClubResult(
  playerId: string,
  code: string,
  input: Omit<ClubResultInput, 'figuraEntryId'>,
): Promise<'confirmed' | 'stale'> {
  requireCode(code)
  checkGoals(input.goals)
  const g = goalArrays(input.goals)
  return inPlayerContext(playerId, async (tx) => {
    const [r] = await rowsOf(
      tx,
      sql`SELECT rival_club_result_confirm(${code}, ${input.home}::int, ${input.away}::int,
        ${g.entries}, ${g.counts}) AS outcome`,
    )
    return r?.outcome === 'confirmed' ? 'confirmed' : 'stale'
  })
}

/** El historial oficial de mi club (solo el plantel). */
export async function getClubHistory(playerId: string, clubId: string): Promise<ClubHistoryRow[]> {
  if (!uuid.safeParse(clubId).success) return []
  return inPlayerContext(playerId, async (tx) =>
    (await rowsOf(tx, sql`SELECT * FROM rival_club_history(${clubId}::uuid)`)).map((r) => ({
      code: String(r.invite_code),
      startsAt: toDate(r.starts_at),
      rival: badgeOf(r, 'rival_'),
      myScore: Number(r.my_score),
      rivalScore: Number(r.rival_score),
    })),
  )
}

/** Lo de club para Hoy. */
export async function getClubHome(playerId: string): Promise<ClubHomeRow[]> {
  return inPlayerContext(playerId, async (tx) =>
    (await rowsOf(tx, sql`SELECT * FROM rival_club_home()`)).map((r) => ({
      kind: r.kind === 'load' || r.kind === 'confirm' || r.kind === 'playing' ? r.kind : 'match',
      code: String(r.code),
      startsAt: toDate(r.starts_at),
      tenantName: String(r.tenant_name),
      home: badgeOf(r, 'home_'),
      away: r.away_name == null ? null : badgeOf(r, 'away_'),
      bookingState:
        r.booking_state === 'verified' || r.booking_state === 'lost' ? r.booking_state : 'unlinked',
    })),
  )
}
