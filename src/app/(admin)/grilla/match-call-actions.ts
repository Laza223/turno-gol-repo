'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { getImpersonationSession } from '@/modules/auth/impersonation.server'
import { MatchCallError } from '@/modules/match-calls/match-call.errors'
import { isMatchCallsEnabled } from '@/modules/match-calls/match-call.flags'
import { publishMatchCallSchema } from '@/modules/match-calls/match-call.schema'
import {
  closeMatchCall,
  getMatchCallDetail,
  publishMatchCall,
} from '@/modules/match-calls/match-call.service'
import type { MatchCallDetail } from '@/modules/match-calls/match-call.types'
import { requireOperatorStaff, type StaffActionAuth } from '@/modules/staff/guards'
import { withTenantContext } from '@/shared/db/client'
import { track } from '@/shared/observability/breadcrumbs'
import { adminRateLimited } from '@/shared/rate-limit/server-action'
import type { ActionResult } from '@/shared/types/action-result'
import { uuid } from '@/shared/validation/primitives'

/**
 * "Buscar rival o jugadores" desde el turno (migr. 150, docs/producto/reservas-y-grilla.md).
 * Lo usan el dueño y el encargado, en la Grilla y en Hoy.
 */

type Allowed = Extract<StaffActionAuth, { ok: true }>
type Failure = { success: false; error: string }

const INVALID: Failure = { success: false, error: 'Datos inválidos.' }

/** `allowExpired`: con la prueba vencida no se publica, pero un aviso ya publicado se ve y se cierra. */
async function guard(opts?: { allowExpired?: boolean }): Promise<Allowed | Failure> {
  const auth = await requireOperatorStaff(opts)
  if (!auth.ok) return { success: false, error: auth.error }
  if (!(await isMatchCallsEnabled())) {
    return { success: false, error: 'Buscar rival o jugadores está pausado por ahora.' }
  }
  const limited = await adminRateLimited(auth.tenant.id)
  return limited ? { success: false, error: limited } : auth
}

/** Un superadmin que prueba impersonando no es el complejo usándolo: no se cuenta. */
async function measure(
  event: Parameters<typeof track.matchCall>[0],
  ctx: Parameters<typeof track.matchCall>[1],
): Promise<void> {
  if (!(await getImpersonationSession())) track.matchCall(event, ctx)
}

export async function getMatchCallDetailAction(
  bookingId: string,
): Promise<ActionResult<{ detail: MatchCallDetail }>> {
  const parsed = uuid.safeParse(bookingId)
  if (!parsed.success) return INVALID
  const auth = await guard({ allowExpired: true })
  if ('success' in auth) return auth
  const detail = await withTenantContext(auth.tenant.id, (tx) =>
    getMatchCallDetail(auth.tenant, parsed.data, tx),
  )
  return detail ? { success: true, detail } : { success: false, error: 'La reserva no existe.' }
}

export async function publishMatchCallAction(
  input: unknown,
): Promise<ActionResult<{ detail: MatchCallDetail }>> {
  const parsed = publishMatchCallSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? INVALID.error }
  }
  const auth = await guard()
  if ('success' in auth) return auth
  const { tenant, user } = auth
  try {
    const { created, detail } = await withTenantContext(tenant.id, async (tx) => {
      const res = await publishMatchCall(tenant.id, user.staffUserId, parsed.data, tx)
      return {
        created: res.created,
        detail: await getMatchCallDetail(tenant, parsed.data.bookingId, tx),
      }
    })
    if (!detail) return { success: false, error: 'La reserva no existe.' }
    if (created) {
      await measure('match_call.published', { tenantId: tenant.id, kind: parsed.data.kind })
      revalidatePath(`/${tenant.slug}`)
    }
    return { success: true, detail }
  } catch (err) {
    if (err instanceof MatchCallError) return { success: false, error: err.message }
    throw err
  }
}

/** "Ya conseguí". Idempotente: si ya lo cerró otro puesto o quien lo pidió, también es éxito. */
export async function closeMatchCallAction(callId: string): Promise<ActionResult> {
  const parsed = uuid.safeParse(callId)
  if (!parsed.success) return INVALID
  const auth = await guard({ allowExpired: true })
  if ('success' in auth) return auth
  const { tenant } = auth
  const closed = await withTenantContext(tenant.id, (tx) =>
    closeMatchCall(tenant.id, parsed.data, tx),
  )
  if (closed) {
    await measure('match_call.found', { tenantId: tenant.id, by: 'tenant' })
    revalidatePath(`/${tenant.slug}`)
  }
  return { success: true }
}

/** Cuenta que compartió. Lo llama el cliente después de compartir; si falla, no se entera nadie. */
export async function trackMatchCallShareAction(input: unknown): Promise<ActionResult> {
  const parsed = z.enum(['share', 'download', 'link', 'requester']).safeParse(input)
  if (!parsed.success) return INVALID
  const auth = await guard({ allowExpired: true })
  if ('success' in auth) return auth
  await measure('match_call.shared', { tenantId: auth.tenant.id, method: parsed.data })
  return { success: true }
}
