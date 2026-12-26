'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { captureException } from '@/lib/sentry'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import {
  getFijoHistory,
  getRivalCard,
  leaveFijo,
  removeFijoMember,
  renameFijo,
  setFijoAdmin,
  setFijoSlot,
} from '@/modules/rival/fijo.service'
import type { FijoHistoryRow } from '@/modules/rival/fijo.types'
import { isAllowedGroupName } from '@/modules/rival/name-filter'
import {
  RIVAL_DISABLED_MESSAGE,
  RIVAL_NO_SESSION_MESSAGE,
  RIVAL_RATE_LIMITED_MESSAGE,
  rivalErrorMessage,
} from '@/modules/rival/rival-copy'
import { isMatchdayEnabled } from '@/modules/rival/rival.flags'
import { RivalError } from '@/modules/rival/rival.errors'
import { hasOutdatedRivalTerms } from '@/modules/rival/rival-terms'
import { enforce } from '@/shared/rate-limit'
import type { ActionResult } from '@/shared/types/action-result'
import { suspensionStop } from '@/modules/rival/suspension.service'

/**
 * Server Actions de Mis Fijos. Cada una chequea por su cuenta (se pueden llamar sin pasar por la
 * pantalla): modelo nuevo prendido → sesión de jugador → términos → rate limit, y las que escriben,
 * las reglas de RIVAL vigentes. Ser miembro o admin lo exige la base.
 */

type Failure = { success: false; error: string }
type Result<T extends object = Record<never, never>> = ActionResult<T> | Failure

async function guard(
  write: boolean,
  { allowSuspended = false } = {},
): Promise<{ playerId: string } | Failure> {
  if (!(await isMatchdayEnabled())) return { success: false, error: RIVAL_DISABLED_MESSAGE }
  const user = await extractAuthUser()
  if (!user || user.type !== 'player') return { success: false, error: RIVAL_NO_SESSION_MESSAGE }
  await requireAcceptedTerms(user.playerId, '/rival/equipos')
  const rl = await enforce('rivalWrite', user.playerId)
  if (!rl.ok) return { success: false, error: RIVAL_RATE_LIMITED_MESSAGE }
  if (!allowSuspended) {
    const stop = await suspensionStop(user.playerId)
    if (stop) return { success: false, error: stop }
  }
  if (write && hasOutdatedRivalTerms(await getRivalCard(user.playerId))) {
    return { success: false, error: rivalErrorMessage(new RivalError('rival_welcome_required')) }
  }
  return { playerId: user.playerId }
}

/** Los errores de siempre hablan de "partido": acá los del grupo se dicen con sus palabras. */
function failure(err: unknown): Failure {
  if (!(err instanceof RivalError)) {
    captureException(err, { tags: { module: 'rival-fijo' } })
    return { success: false, error: rivalErrorMessage(err) }
  }
  if (err.code === 'rival_not_found') {
    return { success: false, error: 'Ya no estás en este grupo o la persona se fue.' }
  }
  if (err.code === 'rival_forbidden_transition') {
    return { success: false, error: 'Eso lo hace un admin del grupo. Actualizá la página.' }
  }
  return { success: false, error: rivalErrorMessage(err) }
}

async function write(
  fijoId: string,
  run: (playerId: string) => Promise<void>,
  { needsTerms = true } = {},
): Promise<Result> {
  const g = await guard(needsTerms, { allowSuspended: !needsTerms })
  if ('success' in g) return g
  try {
    await run(g.playerId)
  } catch (err) {
    return failure(err)
  }
  revalidatePath(`/rival/fijos/${fijoId}`)
  return { success: true }
}

export async function renameFijoAction(fijoId: string, name: string): Promise<Result> {
  const value = typeof name === 'string' ? name.trim() : ''
  if (value !== '' && (value.length < 3 || value.length > 24)) {
    return { success: false, error: 'El nombre va de 3 a 24 letras.' }
  }
  if (value !== '' && !isAllowedGroupName(value)) {
    return { success: false, error: 'Ese nombre no se puede usar. Probá con otro.' }
  }
  return write(fijoId, (p) => renameFijo(p, fijoId, value === '' ? null : value))
}

export async function setFijoSlotAction(
  fijoId: string,
  weekday: number,
  time: string,
): Promise<Result> {
  if (
    !Number.isInteger(weekday) ||
    weekday < 1 ||
    weekday > 7 ||
    typeof time !== 'string' ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)
  ) {
    return { success: false, error: 'Elegí el día y la hora.' }
  }
  const g = await guard(true)
  if ('success' in g) return g
  try {
    if ((await setFijoSlot(g.playerId, fijoId, weekday, time)) === 'slot_taken') {
      return {
        success: false,
        error:
          'Quien armó este grupo ya tiene otro a esa hora en este complejo. Elegí otro horario.',
      }
    }
  } catch (err) {
    return failure(err)
  }
  revalidatePath(`/rival/fijos/${fijoId}`)
  return { success: true }
}

/** Hacer admin o dejar de serlo. La base exige que quede al menos uno. */
export async function setFijoAdminAction(
  fijoId: string,
  memberId: string,
  isAdmin: boolean,
): Promise<Result> {
  return write(fijoId, (p) => setFijoAdmin(p, fijoId, memberId, isAdmin === true))
}

export async function removeFijoMemberAction(fijoId: string, memberId: string): Promise<Result> {
  return write(fijoId, (p) => removeFijoMember(p, fijoId, memberId))
}

/** Salir no pide aceptar las reglas nuevas: es irse. Vuelve a Mis Fijos, que lo confirma. */
export async function leaveFijoAction(fijoId: string): Promise<Result> {
  const res = await write(fijoId, (p) => leaveFijo(p, fijoId), { needsTerms: false })
  if (!res.success) return res
  revalidatePath('/rival/equipos')
  redirect('/rival/equipos?ver=fijos&salio=1')
}

/** "Ver más" del historial: las fechas anteriores a `before` (ISO). */
export async function loadFijoHistoryAction(
  fijoId: string,
  before: string,
): Promise<Result<{ rows: FijoHistoryRow[] }>> {
  const g = await guard(false, { allowSuspended: true })
  if ('success' in g) return g
  const cursor = new Date(before)
  if (Number.isNaN(cursor.getTime())) return { success: false, error: 'No pudimos cargar más.' }
  try {
    return { success: true, rows: await getFijoHistory(g.playerId, fijoId, cursor) }
  } catch (err) {
    return failure(err)
  }
}

export type RenameFijoAction = typeof renameFijoAction
export type SetFijoSlotAction = typeof setFijoSlotAction
export type SetFijoAdminAction = typeof setFijoAdminAction
export type RemoveFijoMemberAction = typeof removeFijoMemberAction
export type LeaveFijoAction = typeof leaveFijoAction
export type LoadFijoHistoryAction = typeof loadFijoHistoryAction
