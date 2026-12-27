'use server'

import { revalidatePath } from 'next/cache'
import { captureException } from '@/lib/sentry'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { nicknameSchema } from '@/modules/rival/matchday.schema'
import { acceptRivalCard } from '@/modules/rival/matchday.service'
import {
  RIVAL_DISABLED_MESSAGE,
  RIVAL_NO_SESSION_MESSAGE,
  RIVAL_RATE_LIMITED_MESSAGE,
  rivalErrorMessage,
} from '@/modules/rival/rival-copy'
import { RivalError } from '@/modules/rival/rival.errors'
import { isMatchdayEnabled } from '@/modules/rival/rival.flags'
import { personRefSchema, personReportSchema } from '@/modules/rival/safety.schema'
import {
  blockPerson,
  getPersonInfo,
  reportPerson,
  unblockPerson,
} from '@/modules/rival/safety.service'
import { suspensionStop } from '@/modules/rival/suspension.service'
import type { PersonInfo, PersonReportReason } from '@/modules/rival/safety.types'
import { sendOpsAlerts } from '@/modules/super-admin/ops-alerts.service'
import { getWorkerDb } from '@/shared/db/client'
import { enforce } from '@/shared/rate-limit'
import type { PolicyName } from '@/shared/rate-limit/policies'
import type { ActionResult } from '@/shared/types/action-result'

/**
 * Bloquear y denunciar (migr. 145). Flag → sesión de jugador → términos → rate limit. No piden las
 * reglas de RIVAL vigentes ni miran la suspensión (migr. 146): son para cuidarse. A quién se puede señalar lo decide la base.
 */

type Failure = { success: false; error: string }

const PERSON_NOT_FOUND = 'No encontramos a esa persona. Actualizá la página y probá de nuevo.'

async function guard(policy: PolicyName): Promise<{ playerId: string } | Failure> {
  if (!(await isMatchdayEnabled())) return { success: false, error: RIVAL_DISABLED_MESSAGE }
  const user = await extractAuthUser()
  if (!user || user.type !== 'player') return { success: false, error: RIVAL_NO_SESSION_MESSAGE }
  await requireAcceptedTerms(user.playerId, '/rival')
  const rl = await enforce(policy, user.playerId)
  if (!rl.ok) return { success: false, error: RIVAL_RATE_LIMITED_MESSAGE }
  return { playerId: user.playerId }
}

function failure(err: unknown): Failure {
  if (!(err instanceof RivalError)) {
    captureException(err, { tags: { module: 'rival-safety' } })
  } else if (err.code === 'rival_not_found') {
    return { success: false, error: PERSON_NOT_FOUND }
  }
  return { success: false, error: rivalErrorMessage(err) }
}

export async function personInfoAction(
  raw: unknown,
): Promise<{ success: true; info: PersonInfo } | Failure> {
  const g = await guard('rivalWrite')
  if ('success' in g) return g
  const person = personRefSchema.safeParse(raw)
  if (!person.success) return failure(new RivalError('rival_not_found'))
  try {
    const info = await getPersonInfo(g.playerId, person.data)
    if (!info) return { success: false, error: PERSON_NOT_FOUND }
    return { success: true, info }
  } catch (err) {
    return failure(err)
  }
}

export async function blockPersonAction(raw: unknown): Promise<ActionResult> {
  const g = await guard('rivalWrite')
  if ('success' in g) return g
  const person = personRefSchema.safeParse(raw)
  if (!person.success) return failure(new RivalError('rival_not_found'))
  try {
    await blockPerson(g.playerId, person.data)
  } catch (err) {
    return failure(err)
  }
  revalidatePath('/perfil')
  revalidatePath('/rival', 'layout')
  return { success: true }
}

export async function unblockPersonAction(blockId: string): Promise<ActionResult> {
  const g = await guard('rivalWrite')
  if ('success' in g) return g
  try {
    await unblockPerson(g.playerId, blockId)
  } catch (err) {
    return failure(err)
  }
  revalidatePath('/perfil')
  revalidatePath('/rival', 'layout')
  return { success: true }
}

const URGENT_REASONS: readonly PersonReportReason[] = ['aggression', 'underage_suspected']

/** Aviso interno de la denuncia nueva, sin ningún dato personal. Si falla, la denuncia ya está. */
async function alertNewReport(id: string, reason: PersonReportReason): Promise<void> {
  try {
    const urgent = URGENT_REASONS.includes(reason)
    await sendOpsAlerts(
      getWorkerDb(),
      [
        {
          key: `rival-report:${id}`,
          subject: urgent ? 'Denuncia urgente en RIVAL' : 'Denuncia nueva en RIVAL',
          lines: ['Hay una denuncia sin revisar.'],
        },
      ],
      { path: '/super-admin/rival', label: 'Revisar' },
    )
  } catch (err) {
    captureException(err, { tags: { module: 'rival-safety', step: 'alert' } })
  }
}

export async function reportPersonAction(raw: unknown): Promise<ActionResult> {
  const g = await guard('rivalReport')
  if ('success' in g) return g
  const parsed = personReportSchema.safeParse(raw)
  if (!parsed.success) return failure(new RivalError('rival_invalid_report'))
  const { target, reason, alsoBlock } = parsed.data

  // El bloqueo va primero y aparte: si la denuncia no sale (un tope), la protección igual queda.
  let blocked = false
  const person = personRefSchema.safeParse(target)
  if (alsoBlock && person.success) {
    try {
      await blockPerson(g.playerId, person.data)
      blocked = true
    } catch (err) {
      return failure(err)
    }
  }

  try {
    const id = await reportPerson(g.playerId, target, reason)
    await alertNewReport(id, reason)
  } catch (err) {
    const res = failure(err)
    return blocked
      ? { success: false, error: `Quedó el bloqueo, pero no la denuncia. ${res.error}` }
      : res
  } finally {
    if (blocked) revalidatePath('/rival', 'layout')
  }
  return { success: true }
}

/** "Elegí otro apodo", después de que TurnoGol sacó el anterior. */
export async function chooseNewNicknameAction(nickname: string): Promise<ActionResult> {
  const g = await guard('rivalWrite')
  if ('success' in g) return g
  const stop = await suspensionStop(g.playerId)
  if (stop) return { success: false, error: stop }
  const parsed = nicknameSchema.safeParse(nickname)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Revisá tu apodo.' }
  }
  // "Jugador" es el relleno que queda al sacar el apodo: no es elegir uno.
  if (parsed.data.toLowerCase() === 'jugador') {
    return { success: false, error: 'Ese apodo no se puede usar. Probá con otro.' }
  }
  try {
    await acceptRivalCard(g.playerId, parsed.data)
  } catch (err) {
    return failure(err)
  }
  revalidatePath('/rival', 'layout')
  return { success: true }
}

export type PersonInfoAction = typeof personInfoAction
export type BlockPersonAction = typeof blockPersonAction
export type UnblockPersonAction = typeof unblockPersonAction
export type ReportPersonAction = typeof reportPersonAction
export type ChooseNewNicknameAction = typeof chooseNewNicknameAction
