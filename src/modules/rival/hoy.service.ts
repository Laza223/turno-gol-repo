import { sql } from 'drizzle-orm'
import { withPlayerContext, type DbTx } from '@/shared/db/client'
import { uuid } from '@/shared/validation/primitives'
import type { Home, HomeFijo, HomeMatch, TurnChange, VenueRequestInput } from './hoy.types'
import { isMatchdayCode } from './matchday.schema'
import { readRotating } from './matchday.service'
import { mapRivalDbError, RivalError } from './rival.errors'

/**
 * Hoy (migr. 137 y 151), el cambio de turno y "Pedí tu cancha" (migr. 137). Las tablas son deny-all para la app:
 * todo pasa por las funciones de la migración. Quién está habilitado lo decide quien llama.
 */

type Row = Record<string, unknown>

async function inPlayerContext<T>(playerId: string, fn: (tx: DbTx) => Promise<T>): Promise<T> {
  try {
    return await withPlayerContext(playerId, fn)
  } catch (err) {
    throw mapRivalDbError(err) ?? err
  }
}

async function rowsOf(tx: DbTx, query: ReturnType<typeof sql>): Promise<Row[]> {
  return (await tx.execute(query)) as unknown as Row[]
}

// `tx.execute` devuelve timestamptz como string (ver client.ts).
const toDate = (v: unknown): Date => new Date(String(v))
const strOrNull = (v: unknown): string | null => (v == null ? null : String(v))

function toMatch(r: Row): HomeMatch {
  return {
    code: String(r.code),
    fijoId: strOrNull(r.fijo_id),
    fijoName: strOrNull(r.fijo_name),
    nameIsCustom: r.name_is_custom === true,
    tenantName: String(r.tenant_name),
    courtName: strOrNull(r.court_name),
    format: Number(r.format),
    startsAt: toDate(r.starts_at),
    maxStarters: Number(r.max_starters),
    startersCount: Number(r.starters_count),
    goalkeepersCount: Number(r.goalkeepers_count),
    myStatus: r.my_status === 'starter' || r.my_status === 'bench' ? r.my_status : null,
    myTeam: r.my_team === 'white' || r.my_team === 'bib' ? r.my_team : null,
    bookingState:
      r.booking_state === 'verified' || r.booking_state === 'lost' ? r.booking_state : 'unlinked',
    moved: r.moved === true,
  }
}

function toFijo(r: Row): HomeFijo {
  return {
    id: String(r.fijo_id),
    name: String(r.fijo_name),
    nameIsCustom: r.name_is_custom === true,
    weekday: Number(r.weekday),
    localTime: String(r.local_time).slice(0, 5),
    tenantName: String(r.tenant_name),
    unarmedAt: r.starts_at == null ? null : toDate(r.starts_at),
    rank: r.table_rank == null ? null : Number(r.table_rank),
    points: r.table_points == null ? 0 : Number(r.table_points),
    dates: Number(r.table_dates),
  }
}

/** Todo lo de la pantalla Hoy (menos los partidos del tablón, que salen de v1). */
export async function getHome(playerId: string): Promise<Home> {
  const { rows, rotating } = await inPlayerContext(playerId, async (tx) => {
    const found = await rowsOf(tx, sql`SELECT * FROM rival_home()`)
    const codes = found
      .filter((r) => r.kind === 'match' || r.kind === 'playing')
      .map((r) => String(r.code))
    return { rows: found, rotating: await readRotating(tx, codes) }
  })
  const home: Home = { matches: [], canceled: [], pendingResult: null, booking: null, fijos: [] }
  for (const r of rows) {
    if (r.kind === 'match' || r.kind === 'playing') {
      home.matches.push({
        ...toMatch(r),
        rotatingGoal: rotating.has(String(r.code)),
        playing: r.kind === 'playing',
      })
    } else if (r.kind === 'canceled') home.canceled.push(toMatch(r))
    else if (r.kind === 'fijo') home.fijos.push(toFijo(r))
    else if (r.kind === 'result') {
      home.pendingResult = {
        code: String(r.code),
        startsAt: toDate(r.starts_at),
        tenantName: String(r.tenant_name),
        fijoName: strOrNull(r.fijo_name),
      }
    } else if (r.kind === 'booking') {
      home.booking = {
        bookingId: String(r.booking_id),
        startsAt: toDate(r.starts_at),
        tenantName: String(r.tenant_name),
        courtName: String(r.court_name),
        format: Number(r.format),
      }
    }
  }
  home.fijos.sort((a, b) => a.weekday - b.weekday || a.localTime.localeCompare(b.localTime))
  return home
}

/** El cambio de turno a avisar; `null` si no hay nada. */
export async function getTurnChange(playerId: string, code: string): Promise<TurnChange | null> {
  if (!isMatchdayCode(code)) return null
  return inPlayerContext(playerId, async (tx) => {
    const [r] = await rowsOf(tx, sql`SELECT * FROM rival_md_change(${code})`)
    if (!r) return null
    if (r.kind === 'canceled') {
      return {
        kind: 'canceled',
        startsAt: toDate(r.starts_at),
        byPlayer: r.canceled_by_player === true,
      }
    }
    return {
      kind: 'moved',
      seenStartsAt: toDate(r.seen_starts_at),
      seenCourtName: strOrNull(r.seen_court_name),
      startsAt: toDate(r.starts_at),
      courtId: String(r.court_id),
      courtName: String(r.court_name),
      format: Number(r.format),
      formatChanged: r.format_changed === true,
    }
  })
}

/** "Ya avisé". `false` = el turno volvió a cambiar y lo que se vio ya no es lo vigente. */
export async function ackTurnChange(
  playerId: string,
  code: string,
  startsAt: Date,
  courtId: string,
): Promise<boolean> {
  if (!isMatchdayCode(code) || !uuid.safeParse(courtId).success) {
    throw new RivalError('rival_not_found')
  }
  return inPlayerContext(playerId, async (tx) => {
    const [r] = await rowsOf(
      tx,
      sql`SELECT rival_md_ack_change(${code}, ${startsAt.toISOString()}::timestamptz,
        ${courtId}::uuid) AS ok`,
    )
    return r?.ok === true
  })
}

/** El id del pedido guardado, o `null` si ya mandó los 3 del día. */
export async function createVenueRequest(
  playerId: string,
  input: VenueRequestInput,
): Promise<string | null> {
  return inPlayerContext(playerId, async (tx) => {
    const [r] = await rowsOf(
      tx,
      sql`SELECT rival_venue_request(${input.venueName}, ${input.city}, ${input.instagram},
        ${input.frequency}) AS id`,
    )
    return strOrNull(r?.id)
  })
}
