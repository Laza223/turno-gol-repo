'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { captureException } from '@/lib/sentry'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { canCreateAnyMatchday, isMatchdayEnabled } from '@/modules/rival/rival.flags'
import { RivalError, type RivalErrorCode } from '@/modules/rival/rival.errors'
import {
  RIVAL_DISABLED_MESSAGE,
  RIVAL_NO_SESSION_MESSAGE,
  RIVAL_RATE_LIMITED_MESSAGE,
  rivalErrorMessage,
} from '@/modules/rival/rival-copy'
import {
  matchdayCodeSchema,
  matchdayRoleSchema,
  nicknameSchema,
  parseCreateMatchdayForm,
} from '@/modules/rival/matchday.schema'
import {
  acceptRivalCard,
  cancelMatchday,
  createMatchday,
  joinMatchday,
  leaveMatchday,
} from '@/modules/rival/matchday.service'
import type { JoinResult, LeaveResult } from '@/modules/rival/matchday.types'
import { enforce } from '@/shared/rate-limit'
import type { PolicyName } from '@/shared/rate-limit/policies'
import type { ActionResult } from '@/shared/types/action-result'
import { clearRivalIntentCookie } from './p/[code]/rival-intent.server'

/**
 * Server Actions de RIVAL Fase 1 (partido del grupo, "La cancha"). Orden de todo: modelo nuevo
 * prendido (flag `rival` + `RIVAL_V2_ALLOWLIST` no vacía) → sesión de jugador → rate limit.
 * Lista vacía = todas rechazan, como si no existieran (decisión 2026-12-11 §2).
 *
 * `code` en los errores: `welcome_required` (la vista abre la hoja de apodo), `no_session` (ofrece
 * ingresar), `gk_full` (ofrece anotarse de jugador) y `stale` (la vista se refresca sola).
 */

type FailCode = 'welcome_required' | 'no_session' | 'gk_full' | 'stale' | 'limit'
type Failure = { success: false; error: string; code?: FailCode; field?: string }
type Result<T extends object = Record<never, never>> = ActionResult<T> | Failure

type Guarded = { playerId: string; email: string }

/**
 * La ruta de verdad de La cancha: `/rival/p/<12>` se reescribe a `/rival/cancha/<12>`
 * (`next.config.ts`) y `revalidatePath` pide el destino del rewrite, no la URL del navegador.
 */
const matchdayRoute = (code: string) => `/rival/cancha/${code}`

async function guard(policy: PolicyName): Promise<Guarded | Failure> {
  if (!(await isMatchdayEnabled())) return { success: false, error: RIVAL_DISABLED_MESSAGE }
  const user = await extractAuthUser()
  if (!user || user.type !== 'player') {
    return { success: false, error: RIVAL_NO_SESSION_MESSAGE, code: 'no_session' }
  }
  const rl = await enforce(policy, user.playerId)
  if (!rl.ok) return { success: false, error: RIVAL_RATE_LIMITED_MESSAGE }
  return { playerId: user.playerId, email: user.email }
}

/** El partido cambió desde que se dibujó la vista: se refresca para mostrar el estado real. */
const STALE: ReadonlySet<RivalErrorCode> = new Set([
  'rival_not_found',
  'rival_expired',
  'rival_canceled',
  'rival_booking_lost',
  'rival_forbidden_transition',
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
  else if (STALE.has(err.code)) {
    out.code = 'stale'
    if (code) revalidatePath(matchdayRoute(code))
  }
  return out
}

const notFound = (): Failure => ({
  success: false,
  error: rivalErrorMessage(new RivalError('rival_not_found')),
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
  try {
    ;({ code } = await createMatchday(g.playerId, canCreateAnyMatchday(g.email), parsed.input))
  } catch (err) {
    return failure(err)
  }
  redirect(`/rival/p/${code}?creado=1`)
}

/** Primer ingreso a RIVAL Fase 1: el apodo y la aceptación de las reglas, en un toque. */
export async function acceptCardAction(nickname: string): Promise<Result> {
  const g = await guard('rivalWrite')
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
  const g = await guard('rivalWrite')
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
  const g = await guard('rivalWrite')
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
  const g = await guard('rivalWrite')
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

/** Firmas que reciben las vistas por PROP (un módulo `'use server'` no se importa como valor). */
export type CreateMatchdayAction = typeof createMatchdayAction
export type AcceptCardAction = typeof acceptCardAction
export type JoinMatchdayAction = typeof joinMatchdayAction
export type AcceptCardAndJoinAction = typeof acceptCardAndJoinAction
export type LeaveMatchdayAction = typeof leaveMatchdayAction
export type CancelMatchdayAction = typeof cancelMatchdayAction
