'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { captureException } from '@/lib/sentry'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import {
  acceptClubMatch,
  cancelClubMatch,
  confirmClubResult,
  createClubMatch,
  joinClubMatch,
  leaveClubMatch,
  proposeClubResult,
} from '@/modules/rival/club-match.service'
import { getRivalCard } from '@/modules/rival/fijo.service'
import { matchdayRoleSchema, parseCreateMatchdayForm } from '@/modules/rival/matchday.schema'
import { linkGridBooking } from '@/modules/rival/matchday.service'
import {
  RIVAL_DISABLED_MESSAGE,
  RIVAL_NO_SESSION_MESSAGE,
  RIVAL_RATE_LIMITED_MESSAGE,
  rivalErrorMessage,
} from '@/modules/rival/rival-copy'
import { canCreateAnyMatchday, isRivalClubEnabled } from '@/modules/rival/rival.flags'
import { RivalError, type RivalErrorCode } from '@/modules/rival/rival.errors'
import { hasOutdatedRivalTerms } from '@/modules/rival/rival-terms'
import { enforce } from '@/shared/rate-limit'
import type { PolicyName } from '@/shared/rate-limit/policies'
import type { ActionResult } from '@/shared/types/action-result'
import { suspensionStop } from '@/modules/rival/suspension.service'

/**
 * Server Actions del partido de club (migr. 140). Cada una chequea por su cuenta: modelo nuevo
 * prendido → sesión de jugador → términos → rate limit → reglas de RIVAL vigentes (salvo bajarse).
 * Armar pide además estar en la lista. Quién es capitán o subcapitán de cada lado lo decide la base.
 *
 * `code` en los errores: `welcome_required` (la vista abre la hoja de apodo) y `stale` (la vista se
 * refresca: el partido o el resultado cambiaron).
 */

type Failure = { success: false; error: string; code?: 'welcome_required' | 'stale' }
type Result<T extends object = Record<never, never>> = ActionResult<T> | Failure

const route = (code: string) => `/rival/cancha/${code}`

async function guard(
  policy: PolicyName,
  { terms = true, allowSuspended = false } = {},
): Promise<{ playerId: string; email: string } | Failure> {
  if (!(await isRivalClubEnabled())) return { success: false, error: RIVAL_DISABLED_MESSAGE }
  const user = await extractAuthUser()
  if (!user || user.type !== 'player') return { success: false, error: RIVAL_NO_SESSION_MESSAGE }
  await requireAcceptedTerms(user.playerId, '/rival')
  const rl = await enforce(policy, user.playerId)
  if (!rl.ok) return { success: false, error: RIVAL_RATE_LIMITED_MESSAGE }
  if (!allowSuspended) {
    const stop = await suspensionStop(user.playerId)
    if (stop) return { success: false, error: stop }
  }
  if (terms) {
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

/** El partido o el resultado cambiaron desde que se dibujó la vista. */
const STALE: ReadonlySet<RivalErrorCode> = new Set([
  'rival_not_found',
  'rival_expired',
  'rival_canceled',
  'rival_booking_lost',
  'rival_forbidden_transition',
  'rival_result_early',
  'rival_result_closed',
  'rival_club_match_taken',
  'rival_club_result_waiting',
])

function failure(err: unknown, code?: string): Failure {
  if (!(err instanceof RivalError)) {
    captureException(err, { tags: { module: 'rival-club-match' } })
    return { success: false, error: rivalErrorMessage(err) }
  }
  const out: Failure = { success: false, error: rivalErrorMessage(err) }
  if (err.code === 'rival_welcome_required') out.code = 'welcome_required'
  else if (STALE.has(err.code)) {
    out.code = 'stale'
    if (code) revalidatePath(route(code))
  }
  return out
}

/**
 * Armar el partido de mi club (desde Armar, "Partido de Mi Club"). Mismos campos que un partido
 * suelto; sin cupo (es fijo por club). Si se encontró el turno de la grilla, se vincula después de
 * armar: si eso falla, el partido queda armado sin turno y se vincula desde La cancha.
 */
export async function createClubMatchAction(_prev: Result, formData: FormData): Promise<Result> {
  const g = await guard('rivalCreate')
  if ('success' in g) return g
  if (!canCreateAnyMatchday(g.email)) {
    return {
      success: false,
      error: rivalErrorMessage(new RivalError('rival_club_match_ineligible')),
    }
  }
  const raw = Object.fromEntries(formData)
  // El cupo no lo elige nadie: se valida con el mínimo del formato y la base pone el del club.
  const format = Number(raw.format)
  const parsed = parseCreateMatchdayForm({
    ...raw,
    kind: 'casual',
    fijoId: '',
    otherSlot: '',
    maxStarters: String(Number.isInteger(format) ? format * 2 : 10),
  })
  if (!parsed.ok) return { success: false, error: parsed.error }
  const input = parsed.input
  let code: string
  try {
    ;({ code } = await createClubMatch(g.playerId, {
      tenantId: input.tenantId ?? '',
      bookingId: input.bookingId,
      startsAt: input.startsAt,
      format: input.format,
      creatorRole: input.creatorRole,
    }))
  } catch (err) {
    return failure(err)
  }
  if (input.gridLink) {
    try {
      await linkGridBooking(g.playerId, true, code, input.gridLink, true)
    } catch (err) {
      // Sin el mensaje: puede traer el nombre que escribió la persona.
      if (!(err instanceof RivalError)) {
        captureException(new Error('rival club match grid link failed'), {
          tags: { module: 'rival-club-match' },
        })
      }
    }
  }
  redirect(`/rival/p/${code}?creado=1`, 'replace')
}

export async function acceptClubMatchAction(code: string, token: string): Promise<Result> {
  const g = await guard('rivalWrite')
  if ('success' in g) return g
  try {
    await acceptClubMatch(g.playerId, String(code), String(token))
  } catch (err) {
    return failure(err, code)
  }
  revalidatePath(route(code))
  return { success: true }
}

export async function joinClubMatchAction(code: string, role: string): Promise<Result> {
  const g = await guard('rivalWrite')
  if ('success' in g) return g
  const parsed = matchdayRoleSchema.safeParse(role)
  if (!parsed.success) return failure(new RivalError('rival_invalid_input'))
  try {
    await joinClubMatch(g.playerId, String(code), parsed.data)
  } catch (err) {
    return failure(err, code)
  }
  revalidatePath(route(code))
  return { success: true }
}

/** Bajarse no pide aceptar las reglas nuevas: es irse. */
export async function leaveClubMatchAction(code: string): Promise<Result> {
  const g = await guard('rivalWrite', { terms: false, allowSuspended: true })
  if ('success' in g) return g
  try {
    await leaveClubMatch(g.playerId, String(code))
  } catch (err) {
    return failure(err, code)
  }
  revalidatePath(route(code))
  return { success: true }
}

export async function cancelClubMatchAction(code: string): Promise<Result> {
  const g = await guard('rivalWrite', { terms: false, allowSuspended: true })
  if ('success' in g) return g
  try {
    await cancelClubMatch(g.playerId, String(code))
  } catch (err) {
    return failure(err, code)
  }
  revalidatePath(route(code))
  return { success: true }
}

type ResultPayload = {
  home: number
  away: number
  goals: { entryId: string; count: number }[]
  figuraEntryId?: string | null
}

function parsePayload(v: unknown): ResultPayload | null {
  if (typeof v !== 'object' || v === null) return null
  const p = v as Record<string, unknown>
  const score = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 99
  if (!score(p.home) || !score(p.away) || !Array.isArray(p.goals) || p.goals.length > 40) {
    return null
  }
  const goals: ResultPayload['goals'] = []
  for (const g of p.goals) {
    if (typeof g !== 'object' || g === null) return null
    const { entryId, count } = g as Record<string, unknown>
    if (typeof entryId !== 'string' || typeof count !== 'number') return null
    goals.push({ entryId, count })
  }
  const fig = p.figuraEntryId
  if (fig !== undefined && fig !== null && typeof fig !== 'string') return null
  return {
    home: p.home as number,
    away: p.away as number,
    goals,
    figuraEntryId: (fig as string | null | undefined) ?? null,
  }
}

/** Cargar o corregir el marcador. `noAgreement` = la última corrección tampoco coincidió. */
export async function proposeClubResultAction(
  code: string,
  payload: ResultPayload,
): Promise<Result<{ noAgreement: boolean }>> {
  const g = await guard('rivalWrite')
  if ('success' in g) return g
  const p = parsePayload(payload)
  if (!p) return failure(new RivalError('rival_invalid_input'))
  try {
    const out = await proposeClubResult(g.playerId, String(code), {
      home: p.home,
      away: p.away,
      goals: p.goals,
      figuraEntryId: p.figuraEntryId ?? null,
    })
    revalidatePath(route(code))
    return { success: true, noAgreement: out === 'no_agreement' }
  } catch (err) {
    return failure(err, code)
  }
}

/** "Confirmar resultado" con el marcador que se vio. Si cambió, `stale` y la vista muestra el nuevo. */
export async function confirmClubResultAction(
  code: string,
  payload: ResultPayload,
): Promise<Result> {
  const g = await guard('rivalWrite')
  if ('success' in g) return g
  const p = parsePayload(payload)
  if (!p) return failure(new RivalError('rival_invalid_input'))
  let out: 'confirmed' | 'stale'
  try {
    out = await confirmClubResult(g.playerId, String(code), {
      home: p.home,
      away: p.away,
      goals: p.goals,
    })
  } catch (err) {
    return failure(err, code)
  }
  revalidatePath(route(code))
  if (out === 'stale') {
    return {
      success: false,
      error: 'El otro club cambió el marcador. Mirá el nuevo antes de confirmar.',
      code: 'stale',
    }
  }
  return { success: true }
}

export type CreateClubMatchAction = typeof createClubMatchAction
export type AcceptClubMatchAction = typeof acceptClubMatchAction
export type JoinClubMatchAction = typeof joinClubMatchAction
export type LeaveClubMatchAction = typeof leaveClubMatchAction
export type CancelClubMatchAction = typeof cancelClubMatchAction
export type ProposeClubResultAction = typeof proposeClubResultAction
export type ConfirmClubResultAction = typeof confirmClubResultAction
