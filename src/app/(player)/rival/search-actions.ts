'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { captureException } from '@/lib/sentry'
import { toWhatsappDigits } from '@/lib/whatsapp'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { getRivalCard } from '@/modules/rival/fijo.service'
import { nicknameSchema } from '@/modules/rival/matchday.schema'
import { acceptRivalCard } from '@/modules/rival/matchday.service'
import {
  RIVAL_DISABLED_MESSAGE,
  RIVAL_NO_SESSION_MESSAGE,
  RIVAL_RATE_LIMITED_MESSAGE,
  rivalErrorMessage,
} from '@/modules/rival/rival-copy'
import { canCreateAnyMatchday, isMatchdayEnabled } from '@/modules/rival/rival.flags'
import { RivalError } from '@/modules/rival/rival.errors'
import { RIVAL_REPORT_REASONS } from '@/modules/rival/rival.schema'
import { hasOutdatedRivalTerms } from '@/modules/rival/rival-terms'
import {
  applyToSearch,
  closeSearch,
  decideApplication,
  publishSearch,
  reportSearch,
  withdrawApplication,
} from '@/modules/rival/search.service'
import { enforce } from '@/shared/rate-limit'
import type { PolicyName } from '@/shared/rate-limit/policies'
import { suspensionStop } from '@/modules/rival/suspension.service'

/**
 * Server Actions de "Se busca" (migr. 142). Orden de siempre: Fase 1 prendida (flag `rival` y
 * `RIVAL_V2_ALLOWLIST` no vacía) → sesión de jugador → términos → rate limit. Publicar además
 * pide estar en la lista; postularse, cualquier cuenta.
 */

type Failure = { success: false; error: string; code?: 'welcome_required' }
type Result = { success: true } | Failure

const AVISO_ROUTE = (id: string) => `/rival/aviso/${id}`
const MATCH_ROUTE = (code: string) => `/rival/cancha/${code}`

/** `terms: false` = no exige las reglas de RIVAL vigentes: irse, dejar de buscar o denunciar. */
async function guard(
  policy: PolicyName,
  { terms = true, allowSuspended = false } = {},
): Promise<{ playerId: string; email: string } | Failure> {
  if (!(await isMatchdayEnabled())) return { success: false, error: RIVAL_DISABLED_MESSAGE }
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
        return failure(new RivalError('rival_welcome_required'))
      }
    } catch (err) {
      return failure(err)
    }
  }
  return { playerId: user.playerId, email: user.email }
}

function failure(err: unknown): Failure {
  if (!(err instanceof RivalError)) {
    captureException(err, { tags: { module: 'rival-search' } })
    return { success: false, error: rivalErrorMessage(err) }
  }
  return {
    success: false,
    error: rivalErrorMessage(err),
    ...(err.code === 'rival_welcome_required' ? { code: 'welcome_required' as const } : {}),
  }
}

/** Corre y revalida las pantallas que muestran el aviso (también si falló: cambió). */
async function apply(
  work: () => Promise<unknown>,
  { id, code }: { id?: string | null; code?: string | null },
): Promise<Result> {
  try {
    await work()
    return { success: true }
  } catch (err) {
    return failure(err)
  } finally {
    if (id) revalidatePath(AVISO_ROUTE(id))
    if (code) revalidatePath(MATCH_ROUTE(code))
  }
}

const publishSchema = z.object({
  players: z.number().int().min(0).max(26),
  goalkeeper: z.boolean(),
  rival: z.boolean(),
  phone: z.string().trim().max(30),
})

export async function publishSearchAction(code: string, raw: unknown): Promise<Result> {
  const g = await guard('rivalCreate')
  if ('success' in g) return g
  if (!canCreateAnyMatchday(g.email)) {
    return { success: false, error: rivalErrorMessage(new RivalError('rival_forbidden')) }
  }
  const parsed = publishSchema.safeParse(raw)
  if (!parsed.success) return failure(new RivalError('rival_invalid_input'))
  const phone = toWhatsappDigits(parsed.data.phone)
  if (!phone) {
    return { success: false, error: 'Ingresá tu WhatsApp con el código de área.' }
  }
  return apply(() => publishSearch(g.playerId, code, { ...parsed.data, phone }), { code })
}

export async function closeSearchAction(code: string, id: string): Promise<Result> {
  const g = await guard('rivalWrite', { terms: false, allowSuspended: true })
  if ('success' in g) return g
  return apply(() => closeSearch(g.playerId, id), { id, code })
}

export async function decideApplicationAction(
  code: string,
  searchId: string,
  applicationId: string,
  accept: boolean,
): Promise<Result> {
  const g = await guard('rivalWrite')
  if ('success' in g) return g
  return apply(() => decideApplication(g.playerId, applicationId, accept === true), {
    id: searchId,
    code,
  })
}

const roleSchema = z.enum(['field', 'goalkeeper']).nullable()

export async function applyToSearchAction(id: string, role: unknown): Promise<Result> {
  const g = await guard('rivalWrite')
  if ('success' in g) return g
  const parsed = roleSchema.safeParse(role)
  if (!parsed.success) return failure(new RivalError('rival_invalid_input'))
  return apply(() => applyToSearch(g.playerId, id, parsed.data), { id })
}

/** La hoja de apodo: acepta las reglas y se postula en el mismo toque. */
export async function acceptCardAndApplyAction(
  id: string,
  role: unknown,
  nickname: string,
): Promise<Result> {
  const g = await guard('rivalWrite', { terms: false })
  if ('success' in g) return g
  const name = nicknameSchema.safeParse(nickname)
  if (!name.success) {
    return { success: false, error: name.error.issues[0]?.message ?? 'Revisá el apodo.' }
  }
  try {
    await acceptRivalCard(g.playerId, name.data)
  } catch (err) {
    return failure(err)
  }
  return applyToSearchAction(id, role)
}

export async function withdrawApplicationAction(id: string): Promise<Result> {
  const g = await guard('rivalWrite', { terms: false, allowSuspended: true })
  if ('success' in g) return g
  return apply(() => withdrawApplication(g.playerId, id), { id })
}

export async function reportSearchAction(id: string, reason: unknown): Promise<Result> {
  const g = await guard('rivalReport', { terms: false })
  if ('success' in g) return g
  const parsed = z.enum(RIVAL_REPORT_REASONS).safeParse(reason)
  if (!parsed.success) return failure(new RivalError('rival_invalid_report'))
  return apply(() => reportSearch(g.playerId, id, parsed.data), { id })
}

export type PublishSearchAction = typeof publishSearchAction
export type CloseSearchAction = typeof closeSearchAction
export type DecideApplicationAction = typeof decideApplicationAction
export type ApplyToSearchAction = typeof applyToSearchAction
export type AcceptCardAndApplyAction = typeof acceptCardAndApplyAction
export type WithdrawApplicationAction = typeof withdrawApplicationAction
export type ReportSearchAction = typeof reportSearchAction
