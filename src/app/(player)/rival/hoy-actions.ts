'use server'

import { revalidatePath } from 'next/cache'
import { captureException } from '@/lib/sentry'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { getRivalCard } from '@/modules/rival/fijo.service'
import { ackTurnChange, createVenueRequest } from '@/modules/rival/hoy.service'
import type { VenueRequestInput } from '@/modules/rival/hoy.types'
import { venueRequestSchema } from '@/modules/rival/hoy.schema'
import {
  RIVAL_DISABLED_MESSAGE,
  RIVAL_NO_SESSION_MESSAGE,
  RIVAL_RATE_LIMITED_MESSAGE,
  rivalErrorMessage,
} from '@/modules/rival/rival-copy'
import { RivalError } from '@/modules/rival/rival.errors'
import { canCreateAnyMatchday, isMatchdayEnabled } from '@/modules/rival/rival.flags'
import { hasOutdatedRivalTerms } from '@/modules/rival/rival-terms'
import { sendOpsAlerts } from '@/modules/super-admin/ops-alerts.service'
import { getWorkerDb } from '@/shared/db/client'
import { enforce } from '@/shared/rate-limit'
import type { ActionResult } from '@/shared/types/action-result'
import { suspensionStop } from '@/modules/rival/suspension.service'

/**
 * Server Actions de Hoy y del cambio de turno. Cada una chequea por su cuenta (se pueden llamar
 * sin pasar por la pantalla): modelo nuevo prendido → sesión de jugador → términos → rate limit →
 * reglas de RIVAL vigentes. Quién gestiona un partido lo exige la base.
 */

type Failure = { success: false; error: string; code?: 'welcome_required' }
type Result = ActionResult | Failure

const WELCOME: Failure = {
  success: false,
  error: rivalErrorMessage(new RivalError('rival_welcome_required')),
  code: 'welcome_required',
}

async function guard(): Promise<{ playerId: string; email: string } | Failure> {
  if (!(await isMatchdayEnabled())) return { success: false, error: RIVAL_DISABLED_MESSAGE }
  const user = await extractAuthUser()
  if (!user || user.type !== 'player') return { success: false, error: RIVAL_NO_SESSION_MESSAGE }
  await requireAcceptedTerms(user.playerId, '/rival/hoy')
  const rl = await enforce('rivalWrite', user.playerId)
  if (!rl.ok) return { success: false, error: RIVAL_RATE_LIMITED_MESSAGE }
  const stop = await suspensionStop(user.playerId)
  if (stop) return { success: false, error: stop }
  return { playerId: user.playerId, email: user.email }
}

function failure(err: unknown): Failure {
  if (err instanceof RivalError && err.code === 'rival_welcome_required') return WELCOME
  if (!(err instanceof RivalError)) captureException(err, { tags: { module: 'rival-hoy' } })
  return { success: false, error: rivalErrorMessage(err) }
}

/** "Ya avisé": da por visto para todos el cambio que esa persona tenía en pantalla. */
export async function ackTurnChangeAction(
  code: string,
  startsAt: string,
  courtId: string,
): Promise<Result> {
  const g = await guard()
  if ('success' in g) return g
  const seen = new Date(startsAt)
  if (Number.isNaN(seen.getTime())) return { success: false, error: 'Actualizá la página.' }
  try {
    if (hasOutdatedRivalTerms(await getRivalCard(g.playerId))) return WELCOME
    await ackTurnChange(g.playerId, code, seen, courtId)
  } catch (err) {
    return failure(err)
  }
  // `/rival/p/<12>` se reescribe a `/rival/cancha/<12>` (next.config.ts). Si el turno volvió a
  // cambiar, la base no dio nada por visto y la pantalla muestra el aviso nuevo.
  revalidatePath(`/rival/cancha/${code}`)
  return { success: true }
}

/** "Pedí tu cancha": guarda el pedido y avisa a TurnoGol, sin ningún dato del jugador. */
export async function requestVenueAction(input: VenueRequestInput): Promise<Result> {
  const g = await guard()
  if ('success' in g) return g
  if (!canCreateAnyMatchday(g.email)) return { success: false, error: RIVAL_DISABLED_MESSAGE }
  const parsed = venueRequestSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Revisá los datos.' }
  }
  let id: string | null
  try {
    if (hasOutdatedRivalTerms(await getRivalCard(g.playerId))) return WELCOME
    id = await createVenueRequest(g.playerId, parsed.data)
  } catch (err) {
    return failure(err)
  }
  if (id === null) {
    return { success: false, error: 'Ya mandaste 3 pedidos hoy. Probá de nuevo mañana.' }
  }
  // El pedido ya quedó guardado: si el mail falla, no se le dice que falló.
  try {
    await sendOpsAlerts(
      getWorkerDb(),
      [
        {
          key: `rival-venue:${id}`,
          subject: 'Pedido de cancha en RIVAL',
          lines: [`Complejo: ${parsed.data.venueName}`, `Localidad: ${parsed.data.city}`],
        },
      ],
      { path: '/super-admin', label: 'Abrir el panel' },
    )
  } catch (err) {
    captureException(err, { tags: { module: 'rival-hoy', step: 'venue-alert' } })
  }
  return { success: true }
}

export type AckTurnChangeAction = typeof ackTurnChangeAction
export type RequestVenueAction = typeof requestVenueAction
