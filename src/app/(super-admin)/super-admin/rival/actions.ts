'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { uuid } from '@/shared/validation/primitives'
import { requireSystemAdminAction } from '@/modules/auth/system-admin.guards'
import {
  hideMatch,
  removePlayerAvatar,
  restoreMatch,
} from '@/modules/super-admin/rival-moderation.service'
import {
  closeReport,
  removeName,
  removeNickname,
  removePhoto,
  setSearchHidden,
  suspendReported,
} from '@/modules/super-admin/rival-review.service'
import {
  liftSuspension,
  releaseBooking,
  suspendPlayer,
} from '@/modules/super-admin/rival-enforcement.service'
import { SUSPENSION_REASONS } from '@/modules/rival/suspension.types'
import { logger } from '@/shared/lib/logger'
import type { ActionResult } from '@/shared/types/action-result'

/**
 * Moderación de RIVAL (spec §8). Orden: guard (con su rate limit) → Zod → servicio →
 * revalidatePath. Ante cualquier falla devuelve el mismo mensaje, sin diferenciar motivo.
 */

const FAILED = 'No se pudo completar la acción.'
const STALE =
  'Esto cambió desde que abriste la pantalla. Cerrá este cartel y miralo antes de decidir.'

const matchInput = z.object({ matchId: uuid })
const avatarInput = z.object({ playerId: uuid, matchId: uuid })

async function run<T>(
  input: unknown,
  schema: z.ZodType<T>,
  op: (adminId: string, data: T) => Promise<unknown>,
): Promise<ActionResult> {
  const auth = await requireSystemAdminAction()
  if (!auth.ok) return { success: false, error: auth.error }
  const parsed = schema.safeParse(input)
  if (!parsed.success) return { success: false, error: FAILED }
  let outcome: unknown
  try {
    outcome = await op(auth.admin.id, parsed.data)
  } catch (err) {
    logger.error('super-admin rival: moderación falló', {
      error: err instanceof Error ? err.message : String(err),
    })
    return { success: false, error: FAILED }
  }
  revalidatePath('/super-admin/rival')
  return outcome === 'stale' ? { success: false, error: STALE } : { success: true }
}

export async function hideRivalMatchAction(input: { matchId: string }): Promise<ActionResult> {
  return run(input, matchInput, (adminId, d) => hideMatch(d.matchId, adminId))
}

export async function restoreRivalMatchAction(input: { matchId: string }): Promise<ActionResult> {
  return run(input, matchInput, (adminId, d) => restoreMatch(d.matchId, adminId))
}

export async function removeRivalAvatarAction(input: {
  playerId: string
  matchId: string
}): Promise<ActionResult> {
  return run(input, avatarInput, (adminId, d) => removePlayerAvatar(d.playerId, d.matchId, adminId))
}

const reviewInput = z.object({
  kind: z.enum(['player', 'guest', 'fijo', 'club']),
  targetId: uuid,
  action: z.enum(['remove_nickname', 'remove_photo', 'remove_name', 'close']),
  /** Lo que mostraba la tarjeta: las denuncias, el nombre y la foto. */
  reportIds: z.array(uuid).min(1).max(1000),
  name: z.string().max(200),
  photoUrl: z.string().max(4096).nullable(),
})

/** Lo que se hace con algo denunciado (migr. 145). Cada medida vale solo para lo suyo. */
export async function reviewRivalReportAction(
  input: z.input<typeof reviewInput>,
): Promise<ActionResult> {
  return run(input, reviewInput, async (adminId, d) => {
    if (d.action === 'close') return closeReport(d.kind, d.targetId, d, adminId)
    if (d.action === 'remove_name' && d.kind !== 'player') {
      return removeName(d.kind, d.targetId, d, adminId)
    }
    if (d.action === 'remove_nickname' && d.kind === 'player') {
      return removeNickname(d.targetId, d, adminId)
    }
    if (d.action === 'remove_photo' && d.kind === 'player') {
      return removePhoto(d.targetId, d, adminId)
    }
    throw new Error('rival_review_invalid_action')
  })
}

const searchInput = z.object({
  searchId: uuid,
  hide: z.boolean(),
  reportIds: z.array(uuid).min(1).max(1000),
})

export async function reviewRivalSearchAction(
  input: z.input<typeof searchInput>,
): Promise<ActionResult> {
  return run(input, searchInput, (adminId, d) =>
    setSearchHidden(d.searchId, d.hide, d.reportIds, adminId),
  )
}

const suspendInput = z.object({
  playerId: uuid,
  days: z.union([z.literal(7), z.literal(30), z.null()]),
  reason: z.enum(SUSPENSION_REASONS),
  /** Desde una denuncia: lo que mostraba la tarjeta. */
  report: z
    .object({
      reportIds: z.array(uuid).min(1).max(1000),
      name: z.string().max(200),
      photoUrl: z.string().max(4096).nullable(),
    })
    .optional(),
})

export async function suspendRivalPlayerAction(
  input: z.input<typeof suspendInput>,
): Promise<ActionResult> {
  return run(input, suspendInput, (adminId, d) =>
    d.report
      ? suspendReported(d.playerId, d.days, d.reason, d.report, adminId)
      : suspendPlayer(d.playerId, d.days, d.reason, adminId),
  )
}

const liftInput = z.object({ suspensionId: uuid })

export async function liftRivalSuspensionAction(
  input: z.input<typeof liftInput>,
): Promise<ActionResult> {
  return run(input, liftInput, (adminId, d) => liftSuspension(d.suspensionId, adminId))
}

const releaseInput = z.object({ matchdayId: uuid, bookingId: uuid })

export async function releaseRivalBookingAction(
  input: z.input<typeof releaseInput>,
): Promise<ActionResult> {
  return run(input, releaseInput, (adminId, d) =>
    releaseBooking(d.matchdayId, d.bookingId, adminId),
  )
}
