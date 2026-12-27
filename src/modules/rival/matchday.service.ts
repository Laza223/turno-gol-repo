import { and, desc, eq, gt, sql } from 'drizzle-orm'
import { publicTenantVisibilityConds } from '@/modules/tenants/search.service'
import { artTodayStr } from '@/shared/dates/art'
import { artDateOf, artDayRangeUtc } from '@/shared/time/art-date'
import { getDb, withPlayerContext, type DbTx } from '@/shared/db/client'
import { pgErrorMeta } from '@/shared/db/pg-errors'
import { bookings, courts, players, tenants } from '@/shared/db/schema'
import { uuid } from '@/shared/validation/primitives'
import { isFijoSlot } from './matchday-display'
import { isAllowedNickname } from './name-filter'
import { mapRivalDbError, RivalError } from './rival.errors'
import { scheduleRivalMail } from './rival-mail.service'
import { listEligibleTenants } from './rival.service'
import { isInRivalStartWindow, rivalLastStartDay } from './rival-window'
import {
  isMatchdayCode,
  maxStartersRange,
  MIN_TEAM_STARTERS,
  type AddGuestInput,
  type CreateMatchdayInput,
  type GridLinkInput,
  type MatchdayRole,
  type ProfileInput,
} from './matchday.schema'
import {
  balanceTeams,
  reconcileTeams,
  shuffleTeams,
  type BalancePlayer,
  type Teams,
} from './team-balance'
import type {
  AddGuestResult,
  ArmarBooking,
  ArmarOptions,
  BookingBridge,
  GridResult,
  GuestRemovalResult,
  MatchdayTeams,
  SaveTeamsResult,
  TeamsDraft,
  JoinResult,
  LeaveResult,
  MatchdayBookingState,
  MatchdayLinkInfo,
  MatchdayPublic,
  MatchdayResult,
  MatchdayRosterEntry,
  MyFijo,
  ResultInput,
  SaveResultOutcome,
} from './matchday.types'
import { RIVAL_CARD_TERMS_VERSION } from './rival-terms'

/**
 * RIVAL Fase 1 (partido del grupo, "La cancha"). Las cinco tablas de la migración 130 son
 * deny-all para la app: todo pasa por las funciones SECURITY DEFINER `rival_md_*`, que exigen
 * sesión de jugador (`app.current_player_id`, la setea `withPlayerContext`), lockean la fila del
 * partido y son la única barrera de cupo, banco y permisos.
 *
 * Lo que la base NO conoce y se decide acá:
 * - si el complejo es visible al público (`publicTenantVisibilityConds`, igual que v1);
 * - quién puede armar (la lista de emails la resuelve la Server Action y llega como
 *   `canCreateAny`; un miembro de Fijo fuera de la lista arma solo fechas de su Fijo);
 * - que la fecha de un Fijo existente caiga en su día y hora.
 *
 * Quién está habilitado a ver el modelo nuevo (flag + lista no vacía) lo decide quien llama.
 */

type Row = Record<string, unknown>

const PG_UNDEFINED_FUNCTION = '42883'

/** Contexto de jugador + error de la base → `RivalError` (lo que no es de RIVAL sube tal cual). */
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

export async function isTenantVisible(
  tx: Pick<DbTx, 'select'>,
  tenantId: string,
): Promise<boolean> {
  const [t] = await tx
    .select({ id: tenants.id })
    .from(tenants)
    .where(and(eq(tenants.id, tenantId), ...publicTenantVisibilityConds()))
    .limit(1)
  return Boolean(t)
}

function toPublic(r: Row): MatchdayPublic {
  return {
    id: String(r.matchday_id),
    code: String(r.invite_code),
    tenantName: String(r.tenant_name),
    tenantSlug: String(r.tenant_slug),
    tenantCity: strOrNull(r.tenant_city),
    courtName: strOrNull(r.court_name),
    startsAt: toDate(r.starts_at),
    format: Number(r.format),
    maxStarters: Number(r.max_starters),
    startersCount: Number(r.starters_count),
    goalkeepersCount: Number(r.goalkeepers_count),
    benchCount: Number(r.bench_count),
    status: r.status === 'canceled' ? 'canceled' : 'open',
    bookingState: r.booking_state as MatchdayBookingState,
    kind: r.kind === 'fijo' || r.kind === 'club' ? r.kind : 'casual',
    fijoName: strOrNull(r.fijo_name),
    myStatus: r.my_status === 'starter' || r.my_status === 'bench' ? r.my_status : null,
    myRole: r.my_role === 'goalkeeper' || r.my_role === 'field' ? r.my_role : null,
    canManage: r.can_manage === true,
  }
}

/**
 * Desde cuándo se carga el resultado (fin del turno, migr. 143), con sesión. Es un dato de apoyo: si
 * la lectura falla (p. ej. el código llegó antes que la migración) da `null` y la pantalla usa la
 * hora + 60 min (`resultOpensAt`); la base igual rechaza una carga temprana. En un savepoint para no
 * abortar la transacción del que llama.
 */
export async function readResultFrom(tx: DbTx, code: string): Promise<Date | null> {
  try {
    return await tx.transaction(async (sp) => {
      const [o] = await rowsOf(sp, sql`SELECT rival_md_result_opens_at(${code}) AS t`)
      return o?.t == null ? null : toDate(o.t)
    })
  } catch {
    return null
  }
}

/**
 * De estos partidos, cuáles se juegan rotando el arco (migr. 149). Dato de apoyo, como el de arriba:
 * si no se puede leer, ninguno, y la pantalla ofrece "Arquero" como siempre.
 */
export async function readRotating(tx: DbTx, codes: readonly string[]): Promise<Set<string>> {
  if (codes.length === 0) return new Set()
  try {
    return await tx.transaction(async (sp) => {
      const list = sql.join(
        codes.map((c) => sql`${c}`),
        sql`, `,
      )
      const rows = await rowsOf(sp, sql`SELECT rival_md_rotating(ARRAY[${list}]::text[]) AS code`)
      return new Set(rows.map((r) => String(r.code)))
    })
  } catch {
    return new Set()
  }
}

/** Mis Fijos que vienen rotando el arco. `null` si no se pudo leer. */
async function readRotatingFijos(tx: DbTx): Promise<Set<string> | null> {
  try {
    return await tx.transaction(async (sp) => {
      const rows = await rowsOf(sp, sql`SELECT rival_fijos_rotating() AS id`)
      return new Set(rows.map((r) => String(r.id)))
    })
  } catch {
    return null
  }
}

/**
 * El partido por su link, visible solo si el complejo lo es. Sin `playerId` no trae personas (lo
 * garantiza `rival_md_public`); con sesión suma mi lugar y si lo gestiono. `null` = no existe, el
 * código no tiene la forma del modelo nuevo o el complejo no está visible.
 */
export async function getMatchdayPublic(
  code: string,
  playerId: string | null,
): Promise<MatchdayPublic | null> {
  if (!isMatchdayCode(code)) return null
  const read = async (tx: DbTx): Promise<MatchdayPublic | null> => {
    const [r] = await rowsOf(tx, sql`SELECT * FROM rival_md_public(${code})`)
    if (!r) return null
    if (!(await isTenantVisible(tx, String(r.tenant_id)))) return null
    const pub = { ...toPublic(r), rotatingGoal: (await readRotating(tx, [code])).has(code) }
    if (!playerId) return pub
    return { ...pub, resultFrom: await readResultFrom(tx, code) }
  }
  if (playerId) return inPlayerContext(playerId, read)
  try {
    return await getDb().transaction(read)
  } catch (err) {
    throw mapRivalDbError(err) ?? err
  }
}

/** El plantel con apodos y fotos: solo con sesión (lo exige la base). Titulares primero. */
export async function getMatchdayRoster(
  playerId: string,
  code: string,
): Promise<MatchdayRosterEntry[]> {
  if (!isMatchdayCode(code)) return []
  return inPlayerContext(playerId, async (tx) =>
    (await rowsOf(tx, sql`SELECT * FROM rival_md_roster(${code})`)).map(toRosterEntry),
  )
}

function toRosterEntry(r: Row): MatchdayRosterEntry {
  return {
    entryId: String(r.entry_id),
    origin: r.origin === 'guest' ? 'guest' : 'self',
    role: r.role === 'goalkeeper' ? 'goalkeeper' : 'field',
    status: r.status === 'bench' ? 'bench' : 'starter',
    benchPosition: r.bench_position == null ? null : Number(r.bench_position),
    displayName: String(r.display_name),
    avatarUrl: strOrNull(r.avatar_url),
    guestRelation: (r.guest_relation ?? null) as MatchdayRosterEntry['guestRelation'],
    hostName: strOrNull(r.host_name),
    isMe: r.is_me === true,
    isMyGuest: r.is_my_guest === true,
    claimed: r.claimed === true,
    canRemove: r.can_remove === true,
    canRevert: r.can_revert === true,
    canClaim: r.can_claim === true,
  }
}

/** Mis Fijos activos (`rival_fijos_mine()`), ordenados por día y hora. */
export async function listMyFijos(playerId: string): Promise<MyFijo[]> {
  return inPlayerContext(playerId, (tx) => readMyFijos(tx))
}

async function readMyFijos(tx: DbTx): Promise<MyFijo[]> {
  return (await rowsOf(tx, sql`SELECT * FROM rival_fijos_mine()`)).map((r) => ({
    id: String(r.fijo_id),
    tenantId: String(r.tenant_id),
    tenantName: String(r.tenant_name),
    name: String(r.name),
    weekday: Number(r.weekday),
    localTime: String(r.local_time).slice(0, 5),
    role: r.role === 'admin' ? 'admin' : 'member',
  }))
}

/** Reserva propia, confirmada y futura, con su cancha y complejo. `null` si no cumple. */
export async function readOwnBooking(
  tx: DbTx,
  playerId: string,
  bookingId: string,
): Promise<ArmarBooking | null> {
  const [b] = await tx
    .select({
      id: bookings.id,
      tenantId: bookings.tenantId,
      tenantName: tenants.name,
      courtName: courts.name,
      format: courts.format,
      startsAt: bookings.startsAt,
    })
    .from(bookings)
    .innerJoin(courts, eq(courts.id, bookings.courtId))
    .innerJoin(tenants, eq(tenants.id, bookings.tenantId))
    .where(
      and(
        eq(bookings.id, bookingId),
        eq(bookings.playerId, playerId),
        eq(bookings.status, 'confirmed'),
        gt(bookings.startsAt, sql`now()`),
      ),
    )
    .limit(1)
  return b ?? null
}

/** El complejo de mi última reserva: el que Armar trae puesto. El filtro va además de la RLS. */
async function readLastTenant(tx: DbTx, playerId: string): Promise<string | null> {
  const [b] = await tx
    .select({ tenantId: bookings.tenantId })
    .from(bookings)
    .where(eq(bookings.playerId, playerId))
    .orderBy(desc(bookings.startsAt))
    .limit(1)
  return b?.tenantId ?? null
}

/** El nombre de la cuenta, recortado al largo del apodo: la precarga de la hoja de apodo. */
async function readNicknameDefault(tx: DbTx, playerId: string): Promise<string> {
  const [p] = await tx
    .select({ firstName: players.firstName })
    .from(players)
    .where(eq(players.id, playerId))
    .limit(1)
  return (p?.firstName ?? '').trim().slice(0, 18).trim()
}

/** Precarga del apodo para la hoja de primer ingreso. */
export async function getNicknameDefault(playerId: string): Promise<string> {
  return inPlayerContext(playerId, (tx) => readNicknameDefault(tx, playerId))
}

/**
 * Lo que necesita la pantalla Armar. `canCreateAny` lo resolvió la action con la lista de emails.
 * Con `reservaId` propia, confirmada, futura y dentro de la ventana, la pantalla abre con ella.
 */
export async function getArmarOptions(
  playerId: string,
  canCreateAny: boolean,
  reservaId: string | null,
): Promise<ArmarOptions> {
  const { toUtc } = artDayRangeUtc(artTodayStr(), rivalLastStartDay())
  const [inner, eligible] = await Promise.all([
    inPlayerContext(playerId, async (tx) => {
      const rotating = await readRotatingFijos(tx)
      const fijos = (await readMyFijos(tx)).map((f) =>
        rotating ? { ...f, rotatesGoal: rotating.has(f.id) } : f,
      )
      const booking =
        reservaId && uuid.safeParse(reservaId).success
          ? await readOwnBooking(tx, playerId, reservaId)
          : null
      const nicknameDefault = await readNicknameDefault(tx, playerId)
      const lastTenantId = await readLastTenant(tx, playerId)
      return { fijos, booking, nicknameDefault, lastTenantId }
    }),
    listEligibleTenants(),
  ])
  const booking = inner.booking && inner.booking.startsAt < toUtc ? inner.booking : null
  // Fuera de la lista no se elige complejo: solo hace falta el horario de los de sus Fijos.
  const offered = canCreateAny
    ? eligible
    : eligible.filter((t) => inner.fijos.some((f) => f.tenantId === t.id))
  // Sin reservas propias, el de su Fijo. Si no hay ninguno, lo elige la persona.
  const known = [inner.lastTenantId, inner.fijos[0]?.tenantId]
  return {
    canCreateAny,
    fijos: inner.fijos,
    booking,
    lastTenantId: known.find((id) => id && offered.some((t) => t.id === id)) ?? null,
    tenants: offered.map((t) => ({
      id: t.id,
      name: t.name,
      city: t.city,
      openingHours: t.openingHours,
      closedDates: t.closedDates,
      closesNextDay: t.closesNextDay,
    })),
    nicknameDefault: inner.nicknameDefault,
  }
}

/**
 * Guarda el apodo y la aceptación de las reglas de RIVAL Fase 1. El filtro corre al elegir el apodo y
 * al cambiarlo; nunca al aceptar reglas nuevas con el de siempre (quedaría afuera sin haber tocado
 * nada).
 */
export async function acceptRivalCard(playerId: string, nickname: string): Promise<void> {
  await inPlayerContext(playerId, async (tx) => {
    await assertNicknameAllowed(tx, nickname)
    await tx.execute(sql`SELECT rival_card_accept(${nickname}, ${RIVAL_CARD_TERMS_VERSION})`)
  })
}

/** `rival_nickname_rejected` si el apodo es nuevo (o cambió) y no pasa el filtro. */
export async function assertNicknameAllowed(
  tx: Pick<DbTx, 'execute'>,
  nickname: string,
): Promise<void> {
  if (isAllowedNickname(nickname)) return
  const [current] = await rowsOf(tx, sql`SELECT nickname FROM rival_card_mine()`)
  if (current?.nickname !== nickname) throw new RivalError('rival_nickname_rejected')
}

/**
 * Arma el partido (o devuelve el que ya existe para esa reserva o fecha del Fijo). Sin la lista,
 * solo una fecha de un Fijo propio. Con reserva, complejo, hora y formato salen de ella.
 */
export async function createMatchday(
  playerId: string,
  canCreateAny: boolean,
  input: CreateMatchdayInput,
): Promise<{ code: string; created: boolean; keptAsIs: boolean }> {
  if (!canCreateAny && (input.kind !== 'fijo' || input.fijoId === null)) {
    throw new RivalError('rival_fijo_forbidden')
  }
  return inPlayerContext(playerId, async (tx) => {
    let tenantId = input.tenantId
    let startsAt = input.startsAt
    let format = input.format
    if (input.bookingId) {
      const b = await readOwnBooking(tx, playerId, input.bookingId)
      if (!b) throw new RivalError('rival_booking_mismatch')
      tenantId = b.tenantId
      startsAt = b.startsAt
      format = b.format
    }
    if (!tenantId || !startsAt || format === null) throw new RivalError('rival_invalid_input')
    if (!(await isTenantVisible(tx, tenantId))) throw new RivalError('rival_tenant_unavailable')

    const { min, max } = maxStartersRange(format)
    if (input.maxStarters < min || input.maxStarters > max) {
      throw new RivalError('rival_invalid_input')
    }

    if (input.kind === 'fijo' && input.fijoId) {
      const fijo = (await readMyFijos(tx)).find((f) => f.id === input.fijoId)
      if (!fijo || fijo.tenantId !== tenantId) throw new RivalError('rival_fijo_forbidden')
      // El día y la hora son los del Fijo, salvo "Armar en otro horario", que entra con la
      // ventana de siempre.
      const fits = input.otherSlot
        ? isInRivalStartWindow(artDateOf(startsAt))
        : isFijoSlot(fijo, startsAt)
      if (!fits) throw new RivalError('rival_invalid_input')
    }

    const [r] = await rowsOf(
      tx,
      sql`SELECT * FROM rival_md_create(
        ${tenantId}::uuid, ${input.kind}, ${input.fijoId}::uuid, ${input.bookingId}::uuid,
        ${startsAt.toISOString()}::timestamptz, ${format}::int, ${input.maxStarters}::int,
        ${input.creatorRole})`,
    )
    if (!r) throw new RivalError('rival_conflict')
    const code = String(r.invite_code)
    // Antes que la lista: con el arco rotando, los suyos entran todos de jugadores. En uno que ya
    // existía lo eligió quien lo armó.
    if (r.created === true && input.rotatingGoal !== undefined) {
      const rotating = input.rotatingGoal
      try {
        await tx.transaction((sp) =>
          sp.execute(sql`SELECT rival_md_set_rotating(${code}, ${rotating})`),
        )
      } catch (err) {
        // El código puede llegar unos minutos antes que la migración 149: se arma como siempre.
        if (pgErrorMeta(err).pgCode !== PG_UNDEFINED_FUNCTION) throw err
      }
    }
    // El turno de la grilla se vincula en la misma transacción ("crear sin turno + vincular"), y
    // solo si el partido es nuevo: uno que ya existía (la misma fecha del Fijo) lo gestiona otro.
    // En un savepoint: si la búsqueda corta (tope del día), el partido queda armado sin turno.
    if (r.created === true && input.gridLink && !input.bookingId) {
      const link = input.gridLink
      try {
        await tx.transaction((sp) => runLinkGrid(sp, code, canCreateAny, link, true))
      } catch (err) {
        if (!(mapRivalDbError(err) instanceof RivalError)) throw err
      }
    }
    // La lista pegada va en la misma transacción: si no entra, no se arma nada y se avisa. Solo en un
    // partido nuevo: en uno que ya existía, un segundo envío la sumaría dos veces.
    // El arco tampoco cambia: si no es lo que eligió, también se avisa.
    const isNew = r.created === true
    const keptAsIs =
      !isNew &&
      (input.list.length > 0 ||
        (input.rotatingGoal !== undefined &&
          (await readRotating(tx, [code])).has(code) !== input.rotatingGoal))
    if (input.list.length > 0 && isNew) {
      const pick = (values: string[]) =>
        sql`ARRAY[${sql.join(
          values.map((v) => sql`${v}`),
          sql`, `,
        )}]::text[]`
      await tx.execute(
        sql`SELECT rival_md_add_list(${code}, ${pick(input.list.map((p) => p.name))},
          ${pick(input.list.map((p) => (p.goalkeeper ? 'goalkeeper' : 'field')))})`,
      )
    }
    return { code, created: isNew, keptAsIs }
  })
}

// ─── Turno de la grilla (Sprint 2, entrega 1) ────────────────────────────────
// `p_name` (lo que escribe la persona) nunca se loguea ni va a Sentry. Un error de RIVAL sube como
// `RivalError` (solo el código). Uno de infraestructura sube crudo y puede ser un
// `DrizzleQueryError`, cuyo mensaje trae los parámetros (el nombre): las actions de vincular lo
// reportan sin el mensaje (`linkFailure` en `matchday-actions.ts`).

function toGridResult(rows: Row[]): GridResult {
  const first = rows[0]
  const outcome =
    first?.outcome === 'linked' ? 'linked' : first?.outcome === 'choose' ? 'choose' : 'not_found'
  return {
    outcome,
    options:
      outcome === 'not_found'
        ? []
        : rows
            .filter((r) => r.court_id != null)
            .map((r) => ({
              courtId: String(r.court_id),
              courtName: String(r.court_name),
              format: Number(r.format),
              source: r.link_source === 'fijo' ? 'fijo' : r.link_source === 'own' ? 'own' : 'grid',
            })),
    byName: first?.by_name === true,
  }
}

async function runLinkGrid(
  tx: Pick<DbTx, 'execute'>,
  code: string,
  inList: boolean,
  link: GridLinkInput,
  commit: boolean,
): Promise<GridResult> {
  return toGridResult(
    await rowsOf(
      tx,
      sql`SELECT * FROM rival_md_link_grid(${code}, ${link.courtId}::uuid, ${link.name}::text,
        ${commit}, ${inList})`,
    ),
  )
}

/**
 * Antes de armar: ¿hay un turno en la grilla a esa hora a mi nombre (o el turno fijo del grupo)?
 * No escribe el vínculo; una búsqueda por nombre sin vínculo cuenta para el tope del día.
 * `canCreateAny` = está en la lista (la base decide con eso y con ser admin del Fijo si se puede
 * buscar por nombre).
 */
export async function findGridBooking(
  playerId: string,
  canCreateAny: boolean,
  input: { tenantId: string; startsAt: Date; fijoId: string | null; name: string | null },
): Promise<GridResult> {
  return inPlayerContext(playerId, async (tx) => {
    if (!(await isTenantVisible(tx, input.tenantId))) {
      throw new RivalError('rival_tenant_unavailable')
    }
    return toGridResult(
      await rowsOf(
        tx,
        sql`SELECT * FROM rival_md_find_grid(${input.tenantId}::uuid,
          ${input.startsAt.toISOString()}::timestamptz, ${input.fijoId}::uuid,
          ${input.name}::text, ${canCreateAny})`,
      ),
    )
  })
}

/**
 * La hoja "Vincular turno" de La cancha: con `commit = false` busca y muestra; con `true` vincula
 * si hay uno solo (o la cancha elegida). Solo quien gestiona (lo valida la base).
 */
export async function linkGridBooking(
  playerId: string,
  canCreateAny: boolean,
  code: string,
  link: GridLinkInput,
  commit: boolean,
): Promise<GridResult> {
  if (!isMatchdayCode(code)) throw new RivalError('rival_not_found')
  return inPlayerContext(playerId, async (tx) => {
    await requireVisible(tx, code)
    return runLinkGrid(tx, code, canCreateAny, link, commit)
  })
}

/** "No es nuestro turno": quien gestiona desvincula; la lista queda igual. */
export async function unlinkBooking(playerId: string, code: string): Promise<void> {
  if (!isMatchdayCode(code)) throw new RivalError('rival_not_found')
  await inPlayerContext(playerId, (tx) => tx.execute(sql`SELECT rival_md_unlink(${code})`))
}

/** De dónde salió el turno y qué puede hacer quien mira (vincular, desvincular, buscar por nombre). */
export async function getMatchdayLinkInfo(
  playerId: string,
  canCreateAny: boolean,
  code: string,
): Promise<MatchdayLinkInfo | null> {
  if (!isMatchdayCode(code)) return null
  return inPlayerContext(playerId, async (tx) => {
    const [r] = await rowsOf(tx, sql`SELECT * FROM rival_md_link_info(${code}, ${canCreateAny})`)
    if (!r) return null
    const s = r.link_source
    return {
      source: s === 'own' || s === 'grid' || s === 'fijo' ? s : null,
      canLink: r.can_link === true,
      canUnlink: r.can_unlink === true,
      byName: r.by_name === true,
    }
  })
}

/** El partido como lo ve quien pregunta (sin chequear el complejo). */
async function readPublic(tx: DbTx, code: string): Promise<{ row: Row; pub: MatchdayPublic }> {
  const [r] = await rowsOf(tx, sql`SELECT * FROM rival_md_public(${code})`)
  if (!r) throw new RivalError('rival_not_found')
  return { row: r, pub: toPublic(r) }
}

/** Para anotarse, el partido tiene que estar en un complejo visible (bajarse anda igual). */
async function requireVisible(tx: DbTx, code: string): Promise<void> {
  const { row } = await readPublic(tx, code)
  if (!(await isTenantVisible(tx, String(row.tenant_id)))) throw new RivalError('rival_not_found')
}

/** "Voy" como jugador o arquero: titular si hay lugar, banco si no. Idempotente. */
export async function joinMatchday(
  playerId: string,
  code: string,
  role: MatchdayRole,
): Promise<JoinResult> {
  if (!isMatchdayCode(code)) throw new RivalError('rival_not_found')
  return inPlayerContext(playerId, async (tx) => {
    await requireVisible(tx, code)
    const [r] = await rowsOf(tx, sql`SELECT * FROM rival_md_join(${code}, ${role})`)
    if (!r) throw new RivalError('rival_conflict')
    const status = r.status === 'bench' ? 'bench' : 'starter'
    const { pub: after } = await readPublic(tx, code)
    // El cuestionario se abre solo con un "Voy" nuevo y si a la cuenta nunca se le preguntó.
    const askProfile = r.joined === true && (await readProfilePending(tx))
    return {
      status,
      completedQuota:
        r.joined === true && status === 'starter' && after.startersCount === after.maxStarters,
      askProfile,
    }
  })
}

/**
 * "Me bajo". Devuelve los apodos de los que subieron del banco (para la hoja "Subió X") y, ya
 * commiteado, encola el mail a cada uno que tenga cuenta. Un mail que no se pudo encolar no
 * deshace la baja (`scheduleRivalMail` nunca lanza).
 */
export async function leaveMatchday(playerId: string, code: string): Promise<LeaveResult> {
  if (!isMatchdayCode(code)) throw new RivalError('rival_not_found')
  const out = await inPlayerContext(playerId, async (tx) => {
    const settled = await rowsOf(tx, sql`SELECT * FROM rival_md_leave(${code})`)
    const { pub } = await readPublic(tx, code)
    const promoted = await promotionsOf(tx, code, settled)
    return {
      matchdayId: pub.id,
      mailTo: promoted.mailTo,
      result: {
        promoted: promoted.names,
        startersCount: pub.startersCount,
        maxStarters: pub.maxStarters,
      },
    }
  })
  await mailPromoted(out.matchdayId, out.mailTo)
  return out.result
}

/**
 * Los que subieron del banco (filas de `rival_md_settle`): sus apodos, leídos del plantel en la
 * misma transacción, y las entradas con cuenta a las que va el mail.
 */
async function promotionsOf(
  tx: DbTx,
  code: string,
  settled: Row[],
): Promise<{ names: string[]; mailTo: string[] }> {
  if (settled.length === 0) return { names: [], mailTo: [] }
  const roster = (await rowsOf(tx, sql`SELECT * FROM rival_md_roster(${code})`)).map(toRosterEntry)
  const byId = new Map(roster.map((e) => [e.entryId, e.displayName]))
  return {
    names: settled.map((p) => byId.get(String(p.entry_id)) ?? 'Invitado'),
    mailTo: settled.filter((p) => p.player_id != null).map((p) => String(p.entry_id)),
  }
}

/**
 * Ya commiteado: un mail por ascendido con cuenta. Cada encolado es independiente (dedupe por
 * entrada) y `scheduleRivalMail` nunca lanza, así que van en paralelo.
 */
async function mailPromoted(matchdayId: string, entryIds: string[]): Promise<void> {
  await Promise.all(
    entryIds.map((entryId) => scheduleRivalMail({ type: 'md_promoted', matchdayId, entryId })),
  )
}

/**
 * Anotar a un invitado: solo quien ya está anotado, hasta 3 por persona (lo valida la base). Entra
 * de titular si hay lugar y al banco si no, igual que un "Voy".
 */
export async function addGuest(
  playerId: string,
  code: string,
  input: AddGuestInput,
): Promise<AddGuestResult> {
  if (!isMatchdayCode(code)) throw new RivalError('rival_not_found')
  return inPlayerContext(playerId, async (tx) => {
    await requireVisible(tx, code)
    const [r] = await rowsOf(
      tx,
      sql`SELECT * FROM rival_md_add_guest(${code}, ${input.name}, ${input.relation}, ${input.role})`,
    )
    if (!r) throw new RivalError('rival_conflict')
    return { status: r.status === 'bench' ? 'bench' : 'starter' }
  })
}

/** Sacar a un invitado sin reclamar: su anfitrión o quien gestiona. Puede subir alguien del banco. */
export async function removeGuest(
  playerId: string,
  code: string,
  entryId: string,
): Promise<GuestRemovalResult> {
  if (!isMatchdayCode(code)) throw new RivalError('rival_not_found')
  return settleWith(
    playerId,
    code,
    sql`SELECT * FROM rival_md_remove_guest(${code}, ${entryId}::uuid)`,
  )
}

/**
 * "Revertir a invitado": el anfitrión o quien gestiona deshace un reclamo equivocado. Si el
 * anfitrión ya no está, el lugar se libera y puede subir alguien del banco.
 */
export async function revertGuestClaim(
  playerId: string,
  code: string,
  entryId: string,
): Promise<GuestRemovalResult> {
  if (!isMatchdayCode(code)) throw new RivalError('rival_not_found')
  return settleWith(
    playerId,
    code,
    sql`SELECT * FROM rival_md_revert_claim(${code}, ${entryId}::uuid)`,
  )
}

async function settleWith(
  playerId: string,
  code: string,
  query: ReturnType<typeof sql>,
): Promise<GuestRemovalResult> {
  const out = await inPlayerContext(playerId, async (tx) => {
    const settled = await rowsOf(tx, query)
    const { pub } = await readPublic(tx, code)
    return { matchdayId: pub.id, ...(await promotionsOf(tx, code, settled)) }
  })
  await mailPromoted(out.matchdayId, out.mailTo)
  return { promoted: out.names }
}

/**
 * "Reclamar mi lugar": el invitado entra con su cuenta y se queda con esa misma ficha (lugar,
 * orden y puesto). Solo si todavía no estoy anotado; en un Fijo, me suma como miembro.
 */
export async function claimGuest(
  playerId: string,
  code: string,
  entryId: string,
): Promise<AddGuestResult> {
  if (!isMatchdayCode(code)) throw new RivalError('rival_not_found')
  return inPlayerContext(playerId, async (tx) => {
    await requireVisible(tx, code)
    const [r] = await rowsOf(tx, sql`SELECT * FROM rival_md_claim_guest(${code}, ${entryId}::uuid)`)
    if (!r) throw new RivalError('rival_conflict')
    return { status: r.status === 'bench' ? 'bench' : 'starter' }
  })
}

/** Cancelar el partido: el creador o el admin del Fijo (lo valida la base). */
export async function cancelMatchday(playerId: string, code: string): Promise<void> {
  if (!isMatchdayCode(code)) throw new RivalError('rival_not_found')
  await inPlayerContext(playerId, (tx) => tx.execute(sql`SELECT rival_md_cancel(${code})`))
}

export type BookingMatchLink = {
  source: 'v1' | 'matchday'
  code: string
  startersCount: number
  maxStarters: number
}

/**
 * Mapa `bookingId -> partido vinculado` en una sola ida a la base (deduplicación estricta por
 * `booking_id` en `/hoy`, IA-RIVAL §3.1). Solo devuelve vínculos de reservas propias del jugador.
 */
export async function getBookingMatchesMap(
  playerId: string,
  bookingIds: readonly string[],
): Promise<Record<string, BookingMatchLink>> {
  const ids = [...new Set(bookingIds.filter((id) => uuid.safeParse(id).success))]
  if (ids.length === 0) return {}
  return inPlayerContext(playerId, async (tx) => {
    const list = sql.join(
      ids.map((id) => sql`${id}::uuid`),
      sql`, `,
    )
    const rows = await rowsOf(
      tx,
      sql`SELECT b_id::text AS booking_id, r.source, r.invite_code, r.starters_count, r.max_starters
          FROM unnest(ARRAY[${list}]::uuid[]) AS b_id
          CROSS JOIN LATERAL rival_md_for_booking(b_id) AS r`,
    )
    const out: Record<string, BookingMatchLink> = {}
    for (const r of rows) {
      if (r.source !== 'v1' && r.source !== 'matchday') continue
      out[String(r.booking_id)] = {
        source: r.source,
        code: String(r.invite_code),
        startersCount: Number(r.starters_count),
        maxStarters: Number(r.max_starters),
      }
    }
    return out
  })
}

/**
 * El puente de la reserva confirmada, solo para quien puede armar desde ahí: está en la lista, o es
 * miembro de un Fijo de ese complejo cuyo día y hora son los del turno. Para él: si la reserva
 * PROPIA ya tiene partido (nuevo o de v1), ese; si no, `none` ("Armar partido"). `null` = nada que
 * mostrar: la pantalla queda como sin RIVAL Fase 1. Quién tiene prendido el modelo nuevo (flag +
 * lista) lo decide quien llama.
 */
export async function getBookingBridge(
  playerId: string,
  canCreateAny: boolean,
  booking: { id: string; tenantId: string; startsAt: Date },
): Promise<BookingBridge | null> {
  return inPlayerContext(playerId, async (tx) => {
    if (!canCreateAny) {
      const fijos = await readMyFijos(tx)
      const fits = fijos.some(
        (f) => f.tenantId === booking.tenantId && isFijoSlot(f, booking.startsAt),
      )
      if (!fits) return null
    }
    const [r] = await rowsOf(tx, sql`SELECT * FROM rival_md_for_booking(${booking.id}::uuid)`)
    if (r?.source === 'v1') return { kind: 'v1', code: String(r.invite_code) }
    if (r?.source === 'matchday') {
      const code = String(r.invite_code)
      const [row] = await rowsOf(tx, sql`SELECT * FROM rival_md_public(${code})`)
      if (!row || !(await isTenantVisible(tx, String(row.tenant_id)))) return null
      return { kind: 'matchday', match: toPublic(row) }
    }
    // Sin partido: "Armar partido" solo si el complejo es visible (si no, armar lo rechaza).
    return (await isTenantVisible(tx, booking.tenantId)) ? { kind: 'none' } : null
  })
}

// ─── Cuestionario y Armar equipos (Sprint 2, entrega 2) ──────────────────────
// El peso oculto y el puesto declarado salen de la base solo por `rival_md_team_inputs` (quien
// gestiona) y se quedan acá: hacia la action y el navegador viajan listas de ids de lugares.

async function readProfilePending(tx: Pick<DbTx, 'execute'>): Promise<boolean> {
  const [r] = await rowsOf(tx, sql`SELECT rival_card_profile_pending() AS pending`)
  return r?.pending === true
}

/** Cuestionario completo: la base calcula la división y no devuelve nada. */
export async function setPlayerProfile(playerId: string, input: ProfileInput): Promise<void> {
  await inPlayerContext(playerId, (tx) =>
    tx.execute(
      sql`SELECT rival_card_set_profile(${input.position}, ${input.q1}::int, ${input.q2}::int,
        ${input.q3}::int)`,
    ),
  )
}

/** "Saltar" (o cerrar la hoja): puesto según cómo se anotó y la división del medio. */
export async function skipPlayerProfile(playerId: string, role: MatchdayRole): Promise<void> {
  await inPlayerContext(playerId, (tx) => tx.execute(sql`SELECT rival_card_skip_profile(${role})`))
}

/** Los equipos guardados (con sesión). `null` = todavía no se armaron. */
export async function getMatchdayTeams(
  playerId: string,
  code: string,
): Promise<MatchdayTeams | null> {
  if (!isMatchdayCode(code)) return null
  return inPlayerContext(playerId, (tx) => readTeams(tx, code))
}

async function readTeams(tx: DbTx, code: string): Promise<MatchdayTeams | null> {
  const rows = await rowsOf(tx, sql`SELECT * FROM rival_md_teams(${code})`)
  if (rows.length === 0) return null
  const byEntry: MatchdayTeams['byEntry'] = {}
  for (const r of rows) byEntry[String(r.entry_id)] = r.team === 'bib' ? 'bib' : 'white'
  return { manual: rows[0]?.manual === true, byEntry }
}

/**
 * Lo que el editor puede armar: partido abierto, turno vigente, antes de la hora y con 4 titulares
 * o más. Los permisos (quien gestiona) los exige la base en `rival_md_team_inputs`.
 */
async function requireTeamsOpen(tx: DbTx, code: string): Promise<void> {
  const { row, pub } = await readPublic(tx, code)
  if (!(await isTenantVisible(tx, String(row.tenant_id)))) throw new RivalError('rival_not_found')
  if (pub.status !== 'open') throw new RivalError('rival_canceled')
  if (pub.bookingState === 'lost') throw new RivalError('rival_booking_lost')
  if (pub.startsAt.getTime() <= Date.now()) throw new RivalError('rival_expired')
  if (pub.startersCount < MIN_TEAM_STARTERS) throw new RivalError('rival_teams_too_few')
}

async function readTeamInputs(tx: DbTx, code: string): Promise<BalancePlayer[]> {
  return (await rowsOf(tx, sql`SELECT * FROM rival_md_team_inputs(${code})`)).map((r) => {
    const pos = r.field_position
    return {
      id: String(r.entry_id),
      weight: Number(r.weight),
      goalkeeper: r.role === 'goalkeeper',
      position:
        pos === 'goalkeeper' || pos === 'defender' || pos === 'midfielder' || pos === 'forward'
          ? pos
          : null,
    }
  })
}

async function readStarters(tx: DbTx, code: string) {
  return (await rowsOf(tx, sql`SELECT * FROM rival_md_roster(${code})`))
    .map(toRosterEntry)
    .filter((e) => e.status === 'starter')
}

/**
 * El editor pide equipos: `balance` = los más parejos (la primera vez);
 * `shuffle` = otra partición casi igual de pareja ("Mezclar de nuevo"), distinta de `current`.
 * La semilla sale del servidor (no del cliente).
 */
export async function draftTeams(
  playerId: string,
  code: string,
  mode: 'balance' | 'shuffle',
  current: Teams | null,
  seed: number,
): Promise<TeamsDraft> {
  if (!isMatchdayCode(code)) throw new RivalError('rival_not_found')
  return inPlayerContext(playerId, async (tx) => {
    await requireTeamsOpen(tx, code)
    const inputs = await readTeamInputs(tx, code)
    const teams =
      mode === 'shuffle' && current ? shuffleTeams(inputs, current, seed) : balanceTeams(inputs)
    return { ...teams, starters: await readStarters(tx, code) }
  })
}

/** Arma `ARRAY[...]::uuid[]` (interpolar el array de JS directo rompe con postgres-js). */
export function uuidArray(ids: readonly string[]) {
  if (ids.length === 0) return sql`ARRAY[]::uuid[]`
  return sql`ARRAY[${sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `,
  )}]::uuid[]`
}

/**
 * "Guardar equipos". Si cambió la lista desde que se dibujó el editor, no guarda: devuelve los
 * equipos acomodados a los titulares de ahora (maqueta 2I) para que la persona los mire y guarde.
 */
export async function saveTeams(
  playerId: string,
  code: string,
  teams: Teams,
  manual: boolean,
): Promise<SaveTeamsResult> {
  if (!isMatchdayCode(code)) throw new RivalError('rival_not_found')
  return inPlayerContext(playerId, async (tx) => {
    await requireVisible(tx, code)
    const rows = await rowsOf(
      tx,
      sql`SELECT * FROM rival_md_save_teams(${code}, ${uuidArray(teams.white)},
        ${uuidArray(teams.bib)}, ${manual})`,
    )
    if (rows[0]?.outcome !== 'stale') return { outcome: 'saved' }
    const starters = await readStarters(tx, code)
    const draft = reconcileTeams(
      teams,
      starters.map((s) => ({ id: s.entryId, goalkeeper: s.role === 'goalkeeper' })),
    )
    return { outcome: 'stale', draft: { ...draft, starters } }
  })
}

// ─── Post-partido (Sprint 2, entrega 3) ──────────────────────────────────────
// Marcador, goles y Figura los ve solo quien tiene sesión (las reglas publicadas: link Y cuenta):
// `rival_md_result` sin sesión no devuelve nada, y acá ni se la llama sin `playerId`.

const idList = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : [])

function toResult(r: Row): MatchdayResult {
  const entries = idList(r.goal_entries)
  const counts = Array.isArray(r.goal_counts) ? r.goal_counts.map(Number) : []
  const goals: Record<string, number> = {}
  entries.forEach((id, i) => {
    const n = counts[i] ?? 0
    if (n > 0) goals[id] = n
  })
  return {
    whiteScore: Number(r.white_score),
    bibScore: Number(r.bib_score),
    split: r.split === true,
    ownGoalsWhite: Number(r.own_goals_white),
    ownGoalsBib: Number(r.own_goals_bib),
    figuraEntryId: strOrNull(r.figura_entry_id),
    verified: r.verified === true,
    firstSavedAt: toDate(r.first_saved_at),
    correctable: r.correctable === true,
    white: idList(r.white_entries),
    bib: idList(r.bib_entries),
    goals,
  }
}

/** El post-partido guardado. `null` = todavía no se cargó (o el código no es del modelo nuevo). */
export async function getMatchdayResult(
  playerId: string,
  code: string,
): Promise<MatchdayResult | null> {
  if (!isMatchdayCode(code)) return null
  return inPlayerContext(playerId, async (tx) => {
    const [r] = await rowsOf(tx, sql`SELECT * FROM rival_md_result(${code})`)
    return r ? toResult(r) : null
  })
}

/** Arma `ARRAY[...]::int[]` (mismo motivo que `uuidArray`). */
export function intArray(values: readonly number[]) {
  if (values.length === 0) return sql`ARRAY[]::int[]`
  return sql`ARRAY[${sql.join(
    values.map((v) => sql`${v}::int`),
    sql`, `,
  )}]::int[]`
}

/**
 * "Guardar resultado". Quien gestiona, desde la hora hasta 7 días después (corrección: 24 h desde
 * la primera carga); todo lo valida la base. Si cambió el plantel desde que se abrió el editor, no
 * guarda y devuelve los titulares de ahora.
 */
export async function saveResult(
  playerId: string,
  code: string,
  input: ResultInput,
): Promise<SaveResultOutcome> {
  if (!isMatchdayCode(code)) throw new RivalError('rival_not_found')
  return inPlayerContext(playerId, async (tx) => {
    await requireVisible(tx, code)
    const rows = await rowsOf(
      tx,
      sql`SELECT * FROM rival_md_save_result(${code}, ${input.whiteScore}::int,
        ${input.bibScore}::int, ${input.split}, ${uuidArray(input.white)}, ${uuidArray(input.bib)},
        ${uuidArray(input.removed)}, ${uuidArray(input.goals.map((g) => g.entryId))},
        ${intArray(input.goals.map((g) => g.count))}, ${input.ownGoalsWhite}::int,
        ${input.ownGoalsBib}::int, ${input.figuraEntryId}::uuid)`,
    )
    // 'saved' viene en una fila; sin filas = `stale` con el plantel vacío (no se escribió nada).
    if (rows[0]?.outcome === 'saved') return { outcome: 'saved' }
    return { outcome: 'stale', starters: await readStarters(tx, code) }
  })
}
