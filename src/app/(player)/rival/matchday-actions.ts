'use server'

import { randomInt } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { captureException } from '@/lib/sentry'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { getRivalCard } from '@/modules/rival/fijo.service'
import { hasOutdatedRivalTerms } from '@/modules/rival/rival-terms'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { canCreateAnyMatchday, isMatchdayEnabled } from '@/modules/rival/rival.flags'
import { RivalError, type RivalErrorCode } from '@/modules/rival/rival.errors'
import {
  RIVAL_DISABLED_MESSAGE,
  RIVAL_NO_SESSION_MESSAGE,
  RIVAL_RATE_LIMITED_MESSAGE,
  rivalErrorMessage,
} from '@/modules/rival/rival-copy'
import {
  addGuestSchema,
  cardFaceSchema,
  editCardSchema,
  gridNameSchema,
  matchdayCodeSchema,
  matchdayRoleSchema,
  nicknameSchema,
  parseCreateMatchdayForm,
  pinBadgesSchema,
  profileSchema,
  resultSchema,
  teamsSchema,
} from '@/modules/rival/matchday.schema'
import {
  acceptRivalCard,
  addGuest,
  cancelMatchday,
  claimGuest,
  createMatchday,
  draftTeams,
  findGridBooking,
  joinMatchday,
  leaveMatchday,
  linkGridBooking,
  removeGuest,
  revertGuestClaim,
  saveResult,
  saveTeams,
  setPlayerProfile,
  skipPlayerProfile,
  unlinkBooking,
} from '@/modules/rival/matchday.service'
import { editCard, markCardSeen, pinBadges, setCardFace } from '@/modules/rival/card.service'
import { artInstantOf } from '@/modules/rival/rival-display'
import type {
  AddGuestResult,
  GridResult,
  GuestRemovalResult,
  JoinResult,
  LeaveResult,
  ResultInput,
  SaveResultOutcome,
  SaveTeamsResult,
  TeamsDraft,
} from '@/modules/rival/matchday.types'
import { uuid } from '@/shared/validation/primitives'
import { enforce } from '@/shared/rate-limit'
import type { PolicyName } from '@/shared/rate-limit/policies'
import type { ActionResult } from '@/shared/types/action-result'
import { clearRivalIntentCookie } from './p/[code]/rival-intent.server'
import { suspensionStop } from '@/modules/rival/suspension.service'

/**
 * Server Actions de RIVAL Fase 1 (partido del grupo, "La cancha"). Orden de todo: modelo nuevo
 * prendido (flag `rival` + `RIVAL_V2_ALLOWLIST` no vacía) → sesión de jugador → rate limit.
 * Lista vacía = todas rechazan, como si no existieran (decisión 2026-12-11 §2).
 *
 * `code` en los errores: `welcome_required` (la vista abre la hoja de apodo), `no_session` (ofrece
 * ingresar), `gk_full` (ofrece anotarse de jugador), `stale` (la vista se refresca sola) y
 * `link_limit` (se llegó al tope de búsquedas del turno de la grilla por hoy).
 */

type FailCode =
  | 'welcome_required'
  | 'no_session'
  | 'gk_full'
  | 'stale'
  | 'limit'
  | 'taken'
  | 'link_limit'
type Failure = { success: false; error: string; code?: FailCode; field?: string }
type Result<T extends object = Record<never, never>> = ActionResult<T> | Failure

type Guarded = { playerId: string; email: string }

/**
 * La ruta de verdad de La cancha: `/rival/p/<12>` se reescribe a `/rival/cancha/<12>`
 * (`next.config.ts`) y `revalidatePath` pide el destino del rewrite, no la URL del navegador.
 */
const matchdayRoute = (code: string) => `/rival/cancha/${code}`

/**
 * `terms: false` = no exige las reglas de RIVAL vigentes: leer, bajarse, sacar o desvincular (es
 * irse, no sumar datos) y las que justamente las aceptan.
 */
async function guard(
  policy: PolicyName,
  { terms = true, allowSuspended = false } = {},
): Promise<Guarded | Failure> {
  if (!(await isMatchdayEnabled())) return { success: false, error: RIVAL_DISABLED_MESSAGE }
  const user = await extractAuthUser()
  if (!user || user.type !== 'player') {
    return { success: false, error: RIVAL_NO_SESSION_MESSAGE, code: 'no_session' }
  }
  await requireAcceptedTerms(user.playerId, '/rival')
  const rl = await enforce(policy, user.playerId)
  if (!rl.ok) return { success: false, error: RIVAL_RATE_LIMITED_MESSAGE }
  if (!allowSuspended) {
    const stop = await suspensionStop(user.playerId)
    if (stop) return { success: false, error: stop }
  }
  if (terms) {
    // Si no se puede leer la carta, no se escribe (y va a Sentry como cualquier error).
    try {
      if (hasOutdatedRivalTerms(await getRivalCard(user.playerId))) {
        return {
          success: false,
          error: rivalErrorMessage(new RivalError('rival_welcome_required')),
          code: 'welcome_required',
        }
      }
    } catch (err) {
      return failure(err)
    }
  }
  return { playerId: user.playerId, email: user.email }
}

/** El partido cambió desde que se dibujó la vista: se refresca para mostrar el estado real. */
const STALE: ReadonlySet<RivalErrorCode> = new Set([
  'rival_not_found',
  'rival_expired',
  'rival_canceled',
  'rival_booking_lost',
  'rival_forbidden_transition',
  'rival_result_early',
  'rival_result_closed',
])

function failure(err: unknown, code?: string): Failure {
  if (!(err instanceof RivalError)) {
    captureException(err, { tags: { module: 'rival-matchday' } })
    return { success: false, error: rivalErrorMessage(err) }
  }
  const out: Failure = { success: false, error: rivalErrorMessage(err) }
  if (err.code === 'rival_welcome_required') out.code = 'welcome_required'
  else if (err.code === 'rival_gk_full') out.code = 'gk_full'
  else if (err.code === 'rival_limit_active') out.code = 'limit'
  else if (err.code === 'rival_link_limit') out.code = 'link_limit'
  else if (err.code === 'rival_guest_taken' || err.code === 'rival_already_in') {
    // Otro reclamó ese lugar o ya estoy adentro: la vista se refresca para mostrarlo.
    out.code = 'taken'
    if (code) revalidatePath(matchdayRoute(code))
  } else if (STALE.has(err.code)) {
    out.code = 'stale'
    if (code) revalidatePath(matchdayRoute(code))
  }
  return out
}

const notFound = (): Failure => ({
  success: false,
  error: rivalErrorMessage(new RivalError('rival_not_found')),
})

const invalidInput = (): Failure => ({
  success: false,
  error: rivalErrorMessage(new RivalError('rival_invalid_input')),
})

/**
 * Arma el partido y lleva a La cancha con la hoja "¡Partido armado!". Si todavía no tiene apodo,
 * devuelve `welcome_required`: la pantalla abre la hoja de apodo y vuelve a mandar el form.
 */
export async function createMatchdayAction(_prev: Result, formData: FormData): Promise<Result> {
  const g = await guard('rivalCreate')
  if ('success' in g) return g
  const parsed = parseCreateMatchdayForm(Object.fromEntries(formData))
  if (!parsed.ok) {
    return { success: false, error: parsed.error, ...(parsed.field ? { field: parsed.field } : {}) }
  }
  let code: string
  let keptAsIs: boolean
  try {
    ;({ code, keptAsIs } = await createMatchday(
      g.playerId,
      canCreateAnyMatchday(g.email),
      parsed.input,
    ))
  } catch (err) {
    // Con nombres de por medio, el error va a Sentry sin los parámetros de la consulta.
    const named = parsed.input.gridLink !== null || parsed.input.list.length > 0
    return named ? linkFailure(err) : failure(err)
  }
  // `ya`: ese turno o esa fecha del Fijo ya tenía partido: ni la lista ni el arco elegido cambiaron nada.
  // `replace`: con el partido creado, "atrás" no vuelve al formulario.
  redirect(`/rival/p/${code}?creado=${keptAsIs ? 'ya' : '1'}`, 'replace')
}

/**
 * Como `failure`, pero un error que no es de RIVAL va a Sentry SIN su mensaje: un
 * `DrizzleQueryError` trae los parámetros de la consulta, y acá uno es el nombre que escribió la
 * persona (nunca se loguea ni va a Sentry, decisión 2026-12-12).
 */
function linkFailure(err: unknown, code?: string): Failure {
  if (err instanceof RivalError) return failure(err, code)
  const pg = (err as { cause?: { code?: unknown } } | null)?.cause?.code
  captureException(new Error('rival grid link failed'), {
    tags: { module: 'rival-matchday', pg_code: typeof pg === 'string' ? pg : 'none' },
  })
  return { success: false, error: rivalErrorMessage(err) }
}

/**
 * Armar: ¿hay un turno de la grilla a esa hora a mi nombre, o el turno fijo del grupo? No escribe
 * el vínculo. `name` vacío = nombre y apellido de la cuenta.
 */
export async function findGridBookingAction(input: {
  tenantId: string
  date: string
  time: string
  fijoId: string | null
  name: string | null
}): Promise<Result<GridResult>> {
  const g = await guard('rivalLinkGuess', { terms: false })
  if ('success' in g) return g
  // Una Server Action recibe lo que mande el cliente: sin objeto, error de entrada y no un 500.
  if (typeof input !== 'object' || input === null) return invalidInput()
  const tenant = uuid.safeParse(input.tenantId)
  const fijo = input.fijoId === null ? null : uuid.safeParse(input.fijoId)
  const startsAt =
    /^\d{4}-\d{2}-\d{2}$/.test(input.date) && /^\d{2}:\d{2}$/.test(input.time)
      ? artInstantOf(input.date, input.time)
      : null
  if (!tenant.success || (fijo && !fijo.success) || !startsAt || Number.isNaN(startsAt.getTime())) {
    return invalidInput()
  }
  const name = parseGridName(input.name)
  if (name && !name.ok) return { success: false, error: name.error, field: 'name' }
  try {
    const res = await findGridBooking(g.playerId, canCreateAnyMatchday(g.email), {
      tenantId: tenant.data,
      startsAt,
      fijoId: fijo ? fijo.data : null,
      name: name ? name.value : null,
    })
    return { success: true, ...res }
  } catch (err) {
    return linkFailure(err)
  }
}

/**
 * La cancha, hoja "Vincular turno": `commit = false` busca (y muestra); `true` vincula el que
 * coincide (o la cancha elegida). Solo quien gestiona; lo valida la base.
 */
export async function linkGridBookingAction(
  code: string,
  input: { courtId: string | null; name: string | null; commit: boolean },
): Promise<Result<GridResult>> {
  const g = await guard('rivalLinkGuess')
  if ('success' in g) return g
  if (typeof input !== 'object' || input === null) return invalidInput()
  const c = matchdayCodeSchema.safeParse(code)
  const court = input.courtId === null ? null : uuid.safeParse(input.courtId)
  if (!c.success || (court && !court.success)) return notFound()
  const name = parseGridName(input.name)
  if (name && !name.ok) return { success: false, error: name.error, field: 'name' }
  try {
    const res = await linkGridBooking(
      g.playerId,
      canCreateAnyMatchday(g.email),
      c.data,
      { courtId: court ? court.data : null, name: name ? name.value : null },
      input.commit === true,
    )
    if (res.outcome === 'linked') revalidatePath(matchdayRoute(c.data))
    return { success: true, ...res }
  } catch (err) {
    return linkFailure(err, c.data)
  }
}

/** "No es nuestro turno, desvincular": quien gestiona. La lista queda igual. */
export async function unlinkBookingAction(code: string): Promise<Result> {
  const g = await guard('rivalWrite', { terms: false, allowSuspended: true })
  if ('success' in g) return g
  const c = matchdayCodeSchema.safeParse(code)
  if (!c.success) return notFound()
  try {
    await unlinkBooking(g.playerId, c.data)
  } catch (err) {
    return failure(err, c.data)
  }
  revalidatePath(matchdayRoute(c.data))
  return { success: true }
}

/** El nombre escrito: `null` si viene vacío (= el de la cuenta). */
function parseGridName(
  raw: unknown,
): { ok: true; value: string } | { ok: false; error: string } | null {
  if (raw === null || raw === undefined) return null
  if (typeof raw !== 'string') return { ok: false, error: 'Revisá el nombre.' }
  if (raw.trim() === '') return null
  const n = gridNameSchema.safeParse(raw)
  if (!n.success) return { ok: false, error: n.error.issues[0]?.message ?? 'Revisá el nombre.' }
  return { ok: true, value: n.data }
}

/** Primer ingreso a RIVAL Fase 1: el apodo y la aceptación de las reglas, en un toque. */
export async function acceptCardAction(nickname: string): Promise<Result> {
  const g = await guard('rivalWrite', { terms: false })
  if ('success' in g) return g
  const parsed = nicknameSchema.safeParse(nickname)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Revisá tu apodo.' }
  }
  try {
    await acceptRivalCard(g.playerId, parsed.data)
  } catch (err) {
    return failure(err)
  }
  return { success: true }
}

/** Tu Carta: cambia el apodo y el puesto. Con las reglas viejas pide aceptarlas primero. */
export async function editCardAction(input: unknown): Promise<Result> {
  const g = await guard('rivalWrite')
  if ('success' in g) return g
  const parsed = editCardSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Revisá tu apodo.' }
  }
  try {
    await editCard(g.playerId, parsed.data)
  } catch (err) {
    return failure(err)
  }
  return { success: true }
}

/** Los logros que lleva en la Carta, hasta 3. */
export async function pinBadgesAction(input: unknown): Promise<Result> {
  const g = await guard('rivalWrite')
  if ('success' in g) return g
  const parsed = pinBadgesSchema.safeParse(input)
  if (!parsed.success) return invalidInput()
  try {
    await pinBadges(g.playerId, parsed.data)
  } catch (err) {
    return failure(err)
  }
  // Para que volver con el gesto de atrás no muestre lo de antes.
  revalidatePath('/rival/perfil')
  return { success: true }
}

/** La cara dibujada de su Carta. `null` = vuelve a la foto o la inicial. */
export async function setCardFaceAction(input: unknown): Promise<Result> {
  const g = await guard('rivalWrite')
  if ('success' in g) return g
  const parsed = cardFaceSchema.safeParse(input)
  if (!parsed.success) return invalidInput()
  try {
    await setCardFace(g.playerId, parsed.data)
  } catch (err) {
    return failure(err)
  }
  // Para que volver con el gesto de atrás no muestre lo de antes.
  revalidatePath('/rival/perfil')
  return { success: true }
}

/** Cerró el festejo del marco: no se muestra de nuevo. */
export async function cardSeenAction(): Promise<Result> {
  const g = await guard('rivalWrite', { terms: false, allowSuspended: true })
  if ('success' in g) return g
  try {
    await markCardSeen(g.playerId)
  } catch (err) {
    return failure(err)
  }
  // Para que volver con el gesto de atrás no muestre lo de antes.
  revalidatePath('/rival/perfil')
  return { success: true }
}

/** Gasta el intento de "Voy" (cookie de Google) y refresca La cancha. */
async function afterJoin(code: string): Promise<void> {
  await clearRivalIntentCookie()
  revalidatePath(matchdayRoute(code))
}

/** "Voy" como jugador o arquero. Idempotente: tocarlo estando adentro no cambia nada. */
export async function joinMatchdayAction(code: string, role: string): Promise<Result<JoinResult>> {
  const g = await guard('rivalWrite')
  if ('success' in g) return g
  const c = matchdayCodeSchema.safeParse(code)
  const r = matchdayRoleSchema.safeParse(role)
  if (!c.success || !r.success) return notFound()
  try {
    const res = await joinMatchday(g.playerId, c.data, r.data)
    await afterJoin(c.data)
    return { success: true, ...res }
  } catch (err) {
    return failure(err, c.data)
  }
}

/** La hoja de apodo con un "Voy" pendiente: guarda el apodo y se anota en un solo toque. */
export async function acceptCardAndJoinAction(
  code: string,
  role: string,
  nickname: string,
): Promise<Result<JoinResult>> {
  const g = await guard('rivalWrite', { terms: false })
  if ('success' in g) return g
  const c = matchdayCodeSchema.safeParse(code)
  const r = matchdayRoleSchema.safeParse(role)
  if (!c.success || !r.success) return notFound()
  const n = nicknameSchema.safeParse(nickname)
  if (!n.success) {
    return {
      success: false,
      error: n.error.issues[0]?.message ?? 'Revisá tu apodo.',
      field: 'nickname',
    }
  }
  try {
    await acceptRivalCard(g.playerId, n.data)
    const res = await joinMatchday(g.playerId, c.data, r.data)
    await afterJoin(c.data)
    return { success: true, ...res }
  } catch (err) {
    return failure(err, c.data)
  }
}

/** "Me bajo": devuelve a los que subieron del banco (hoja "Subió X") y cómo quedó el cupo. */
export async function leaveMatchdayAction(code: string): Promise<Result<LeaveResult>> {
  const g = await guard('rivalWrite', { terms: false, allowSuspended: true })
  if ('success' in g) return g
  const c = matchdayCodeSchema.safeParse(code)
  if (!c.success) return notFound()
  try {
    const res = await leaveMatchday(g.playerId, c.data)
    revalidatePath(matchdayRoute(c.data))
    return { success: true, ...res }
  } catch (err) {
    return failure(err, c.data)
  }
}

/** Cancelar el partido: el creador o el admin del Fijo (lo valida la base). */
export async function cancelMatchdayAction(code: string): Promise<Result> {
  const g = await guard('rivalWrite', { terms: false, allowSuspended: true })
  if ('success' in g) return g
  const c = matchdayCodeSchema.safeParse(code)
  if (!c.success) return notFound()
  try {
    await cancelMatchday(g.playerId, c.data)
  } catch (err) {
    return failure(err, c.data)
  }
  revalidatePath(matchdayRoute(c.data))
  return { success: true }
}

/**
 * Anotar a un invitado (solo quien ya está anotado, hasta 3). Quien lo anota declara que es mayor
 * de 18 y que sabe que lo anota: lo dice la línea debajo del botón (sin casilla, como el resto de RIVAL).
 */
export async function addGuestAction(
  code: string,
  input: { name: string; relation: string; role: string },
): Promise<Result<AddGuestResult>> {
  const g = await guard('rivalWrite')
  if ('success' in g) return g
  const c = matchdayCodeSchema.safeParse(code)
  if (!c.success) return notFound()
  const parsed = addGuestSchema.safeParse(input)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const field = issue?.path[0]
    return {
      success: false,
      error: issue?.message ?? 'Revisá los datos del invitado.',
      ...(typeof field === 'string' ? { field } : {}),
    }
  }
  try {
    const res = await addGuest(g.playerId, c.data, parsed.data)
    revalidatePath(matchdayRoute(c.data))
    return { success: true, ...res }
  } catch (err) {
    return failure(err, c.data)
  }
}

/** Sacar a un invitado sin reclamar: su anfitrión o quien gestiona (lo valida la base). */
export async function removeGuestAction(
  code: string,
  entryId: string,
): Promise<Result<GuestRemovalResult>> {
  return guestChange(code, entryId, removeGuest, { allowSuspended: true })
}

/** "Revertir a invitado": deshace un reclamo equivocado (anfitrión o quien gestiona). */
export async function revertGuestClaimAction(
  code: string,
  entryId: string,
): Promise<Result<GuestRemovalResult>> {
  return guestChange(code, entryId, revertGuestClaim)
}

async function guestChange(
  code: string,
  entryId: string,
  run: (playerId: string, code: string, entryId: string) => Promise<GuestRemovalResult>,
  { allowSuspended = false } = {},
): Promise<Result<GuestRemovalResult>> {
  const g = await guard('rivalWrite', { terms: false, allowSuspended })
  if ('success' in g) return g
  const c = matchdayCodeSchema.safeParse(code)
  const e = uuid.safeParse(entryId)
  if (!c.success || !e.success) return notFound()
  try {
    const res = await run(g.playerId, c.data, e.data)
    revalidatePath(matchdayRoute(c.data))
    return { success: true, ...res }
  } catch (err) {
    return failure(err, c.data)
  }
}

/**
 * "Reclamar mi lugar": el invitado entra con su cuenta y se queda con su ficha. Gasta el intento
 * del login (la cookie de Google) igual que el "Voy".
 */
export async function claimGuestAction(
  code: string,
  entryId: string,
): Promise<Result<AddGuestResult>> {
  const g = await guard('rivalWrite')
  if ('success' in g) return g
  const c = matchdayCodeSchema.safeParse(code)
  const e = uuid.safeParse(entryId)
  if (!c.success || !e.success) return notFound()
  try {
    const res = await claimGuest(g.playerId, c.data, e.data)
    await afterJoin(c.data)
    return { success: true, ...res }
  } catch (err) {
    return failure(err, c.data)
  }
}

/** La hoja de apodo con un reclamo pendiente: guarda el apodo y reclama en un solo toque. */
export async function acceptCardAndClaimAction(
  code: string,
  entryId: string,
  nickname: string,
): Promise<Result<AddGuestResult>> {
  const g = await guard('rivalWrite', { terms: false })
  if ('success' in g) return g
  const c = matchdayCodeSchema.safeParse(code)
  const e = uuid.safeParse(entryId)
  if (!c.success || !e.success) return notFound()
  const n = nicknameSchema.safeParse(nickname)
  if (!n.success) {
    return {
      success: false,
      error: n.error.issues[0]?.message ?? 'Revisá tu apodo.',
      field: 'nickname',
    }
  }
  try {
    await acceptRivalCard(g.playerId, n.data)
    const res = await claimGuest(g.playerId, c.data, e.data)
    await afterJoin(c.data)
    return { success: true, ...res }
  } catch (err) {
    return failure(err, c.data)
  }
}

// ─── Cuestionario y Armar equipos (Sprint 2, entrega 2) ──────────────────────

/** Cuestionario completo (puesto y tres respuestas). No devuelve nada: la división no se muestra. */
export async function setProfileAction(input: unknown): Promise<Result> {
  const g = await guard('rivalWrite')
  if ('success' in g) return g
  const parsed = profileSchema.safeParse(input)
  if (!parsed.success) return invalidInput()
  try {
    await setPlayerProfile(g.playerId, parsed.data)
  } catch (err) {
    return failure(err)
  }
  return { success: true }
}

/** "Saltar" (o cerrar la hoja): el rol con el que se anotó define si queda como arquero. */
export async function skipProfileAction(role: string): Promise<Result> {
  const g = await guard('rivalWrite', { terms: false })
  if ('success' in g) return g
  const r = matchdayRoleSchema.safeParse(role)
  if (!r.success) return invalidInput()
  try {
    await skipPlayerProfile(g.playerId, r.data)
  } catch (err) {
    return failure(err)
  }
  return { success: true }
}

/**
 * Armar equipos: los equipos más parejos (`balance`) u otra mezcla casi igual de pareja
 * (`shuffle`, distinta de `current`). Solo quien gestiona; nunca devuelve pesos.
 */
export async function draftTeamsAction(
  code: string,
  mode: string,
  current: { white: string[]; bib: string[] } | null,
): Promise<Result<TeamsDraft>> {
  const g = await guard('rivalWrite', { terms: false })
  if ('success' in g) return g
  const c = matchdayCodeSchema.safeParse(code)
  if (!c.success) return notFound()
  if (mode !== 'balance' && mode !== 'shuffle') return invalidInput()
  let now: { white: string[]; bib: string[] } | null = null
  if (mode === 'shuffle') {
    const t = teamsSchema.safeParse({ ...(current ?? {}), manual: false })
    if (!t.success) return invalidInput()
    now = { white: t.data.white, bib: t.data.bib }
  }
  try {
    const draft = await draftTeams(g.playerId, c.data, mode, now, randomInt(0, 2 ** 31))
    return { success: true, ...draft }
  } catch (err) {
    return failure(err, c.data)
  }
}

/** "Guardar equipos". Si cambió la lista, `stale` con los equipos acomodados (no guarda). */
export async function saveTeamsAction(
  code: string,
  input: { white: string[]; bib: string[]; manual: boolean },
): Promise<Result<SaveTeamsResult>> {
  const g = await guard('rivalWrite')
  if ('success' in g) return g
  const c = matchdayCodeSchema.safeParse(code)
  if (!c.success) return notFound()
  const t = teamsSchema.safeParse(input)
  if (!t.success) return invalidInput()
  try {
    const res = await saveTeams(
      g.playerId,
      c.data,
      { white: t.data.white, bib: t.data.bib },
      t.data.manual,
    )
    revalidatePath(matchdayRoute(c.data))
    return { success: true, ...res }
  } catch (err) {
    return failure(err, c.data)
  }
}

/**
 * "Guardar resultado" del post-partido. Solo quien gestiona, desde la hora hasta 7 días después
 * (corregir: 24 h desde la primera carga). Si cambió el plantel, `stale` con los titulares de
 * ahora (no guarda).
 */
export async function saveResultAction(
  code: string,
  input: ResultInput,
): Promise<Result<SaveResultOutcome>> {
  const g = await guard('rivalWrite')
  if ('success' in g) return g
  const c = matchdayCodeSchema.safeParse(code)
  if (!c.success) return notFound()
  const r = resultSchema.safeParse(input)
  if (!r.success) return invalidInput()
  try {
    const res = await saveResult(g.playerId, c.data, r.data)
    revalidatePath(matchdayRoute(c.data))
    return { success: true, ...res }
  } catch (err) {
    return failure(err, c.data)
  }
}

/** Firmas que reciben las vistas por PROP (un módulo `'use server'` no se importa como valor). */
export type CreateMatchdayAction = typeof createMatchdayAction
export type AcceptCardAction = typeof acceptCardAction
export type EditCardAction = typeof editCardAction
export type PinBadgesAction = typeof pinBadgesAction
export type SetCardFaceAction = typeof setCardFaceAction
export type CardSeenAction = typeof cardSeenAction
export type JoinMatchdayAction = typeof joinMatchdayAction
export type AcceptCardAndJoinAction = typeof acceptCardAndJoinAction
export type LeaveMatchdayAction = typeof leaveMatchdayAction
export type CancelMatchdayAction = typeof cancelMatchdayAction
export type AddGuestAction = typeof addGuestAction
export type RemoveGuestAction = typeof removeGuestAction
export type RevertGuestClaimAction = typeof revertGuestClaimAction
export type ClaimGuestAction = typeof claimGuestAction
export type AcceptCardAndClaimAction = typeof acceptCardAndClaimAction
export type FindGridBookingAction = typeof findGridBookingAction
export type LinkGridBookingAction = typeof linkGridBookingAction
export type UnlinkBookingAction = typeof unlinkBookingAction
export type SetProfileAction = typeof setProfileAction
export type SkipProfileAction = typeof skipProfileAction
export type DraftTeamsAction = typeof draftTeamsAction
export type SaveTeamsAction = typeof saveTeamsAction
export type SaveResultAction = typeof saveResultAction
