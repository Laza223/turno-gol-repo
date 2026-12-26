'use server'

import { revalidatePath } from 'next/cache'
import { captureException } from '@/lib/sentry'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { MatchCallError } from '@/modules/match-calls/match-call.errors'
import { isMatchCallsEnabled } from '@/modules/match-calls/match-call.flags'
import {
  closeMatchCallAsRequester,
  joinMatchCall,
  leaveMatchCall,
  matchCallPath,
  removeRequesterNumber,
} from '@/modules/match-calls/match-call.service'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { getPublicTenant } from '@/modules/tenants/public.service'
import { track } from '@/shared/observability/breadcrumbs'
import { enforce } from '@/shared/rate-limit'
import { verifyMatchCallToken } from '@/shared/security/match-call-token'
import type { ActionResult } from '@/shared/types/action-result'
import { isUuid } from '@/shared/validation/primitives'

/**
 * Las acciones de la página de un aviso "Se busca" (migr. 150). `slug` e `id` llegan atados desde
 * el servidor, pero son del cliente: se validan igual y quién puede qué lo decide la base.
 */

const GENERIC = 'No pudimos guardarlo. Probá de nuevo.'

type Failure = { success: false; error: string }

function failure(err: unknown): Failure {
  if (err instanceof MatchCallError) return { success: false, error: err.message }
  captureException(err, { tags: { module: 'match-calls' } })
  return { success: false, error: GENERIC }
}

async function guardPlayer(slug: string, id: string): Promise<{ playerId: string } | Failure> {
  if (!isUuid(id)) return { success: false, error: 'No encontramos ese aviso.' }
  const user = await extractAuthUser()
  if (!user || user.type !== 'player') {
    return { success: false, error: 'Tu sesión se cerró. Recargá la página y volvé a entrar.' }
  }
  await requireAcceptedTerms(user.playerId, matchCallPath(slug, id))
  const rl = await enforce('rivalWrite', user.playerId)
  if (!rl.ok) return { success: false, error: 'Vas muy rápido. Esperá un minuto y probá de nuevo.' }
  return { playerId: user.playerId }
}

export async function joinMatchCallAction(slug: string, id: string): Promise<ActionResult> {
  if (!(await isMatchCallsEnabled())) return { success: false, error: 'Este aviso ya se cerró.' }
  const g = await guardPlayer(slug, id)
  if ('success' in g) return g
  try {
    await joinMatchCall(g.playerId, id)
    track.matchCall('match_call.joined', {})
    return { success: true }
  } catch (err) {
    return failure(err)
  } finally {
    revalidatePath(matchCallPath(slug, id))
  }
}

export async function leaveMatchCallAction(slug: string, id: string): Promise<ActionResult> {
  const g = await guardPlayer(slug, id)
  if ('success' in g) return g
  try {
    await leaveMatchCall(g.playerId, id)
    return { success: true }
  } catch (err) {
    return failure(err)
  } finally {
    revalidatePath(matchCallPath(slug, id))
  }
}

/** El complejo del aviso si el link privado es bueno; el token es lo único que autoriza. */
async function requesterTenant(slug: string, id: string, token: string): Promise<string | null> {
  if (!isUuid(id) || !verifyMatchCallToken(id, token)) return null
  return (await getPublicTenant(slug))?.id ?? null
}

const BAD_LINK: Failure = {
  success: false,
  error: 'Este link no es válido. Pedile al complejo que te lo mande de nuevo.',
}

export async function closeOwnMatchCallAction(
  slug: string,
  id: string,
  token: string,
): Promise<ActionResult> {
  try {
    const tenantId = await requesterTenant(slug, id, token)
    if (!tenantId) return BAD_LINK
    if (await closeMatchCallAsRequester(tenantId, id)) {
      track.matchCall('match_call.found', { tenantId, by: 'requester' })
      revalidatePath(`/${slug}`)
    }
    revalidatePath(matchCallPath(slug, id), 'layout')
    return { success: true }
  } catch (err) {
    return failure(err)
  }
}

export async function removeOwnNumberAction(
  slug: string,
  id: string,
  token: string,
): Promise<ActionResult> {
  try {
    const tenantId = await requesterTenant(slug, id, token)
    if (!tenantId) return BAD_LINK
    await removeRequesterNumber(tenantId, id)
    revalidatePath(matchCallPath(slug, id), 'layout')
    return { success: true }
  } catch (err) {
    return failure(err)
  }
}
