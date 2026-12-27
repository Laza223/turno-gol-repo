'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { captureException } from '@/lib/sentry'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { absoluteUrl } from '@/lib/seo/metadata'
import { clubInvitePath, isClubNumber } from '@/modules/rival/club-display'
import {
  createClub,
  getMyClub,
  isClubNameFree,
  joinClub,
  leaveClub,
  listHomeTenants,
  pauseClubInvite,
  removeClubMember,
  renameClub,
  rotateClubInvite,
  setClubNumber,
  setClubRole,
  setClubVisual,
} from '@/modules/rival/club.service'
import type { JoinResult } from '@/modules/rival/club.types'
import {
  isClubColor,
  isClubPattern,
  isClubShield,
  clubNameKey,
  isValidInitials,
  normalizeClubName,
  normalizeInitials,
  type ClubLook,
} from '@/modules/rival/club-visual'
import { getRivalCard } from '@/modules/rival/fijo.service'
import { isAllowedGroupName } from '@/modules/rival/name-filter'
import {
  RIVAL_DISABLED_MESSAGE,
  RIVAL_NO_SESSION_MESSAGE,
  RIVAL_RATE_LIMITED_MESSAGE,
  rivalErrorMessage,
} from '@/modules/rival/rival-copy'
import { canCreateAnyMatchday, isRivalClubEnabled } from '@/modules/rival/rival.flags'
import { RivalError } from '@/modules/rival/rival.errors'
import { hasOutdatedRivalTerms } from '@/modules/rival/rival-terms'
import { enforce } from '@/shared/rate-limit'
import type { ActionResult } from '@/shared/types/action-result'
import { suspensionStop } from '@/modules/rival/suspension.service'

/**
 * Server Actions de Mi Club (migr. 139). Cada una chequea por su cuenta: modelo nuevo prendido →
 * sesión de jugador → términos → rate limit, y las que escriben, las reglas de RIVAL vigentes.
 * Fundar pide además estar en la lista; fichar no (el link es la invitación). Quién es del plantel
 * y quién es capitán lo decide la base.
 */

type Failure = { success: false; error: string }
type Result<T extends object = Record<never, never>> = ActionResult<T> | Failure

async function guard(
  write: boolean,
  back: string,
  { allowSuspended = false } = {},
): Promise<{ playerId: string; email: string | null } | Failure> {
  if (!(await isRivalClubEnabled())) return { success: false, error: RIVAL_DISABLED_MESSAGE }
  const user = await extractAuthUser()
  if (!user || user.type !== 'player') return { success: false, error: RIVAL_NO_SESSION_MESSAGE }
  await requireAcceptedTerms(user.playerId, back)
  const rl = await enforce('rivalWrite', user.playerId)
  if (!rl.ok) return { success: false, error: RIVAL_RATE_LIMITED_MESSAGE }
  if (!allowSuspended) {
    const stop = await suspensionStop(user.playerId)
    if (stop) return { success: false, error: stop }
  }
  if (write && hasOutdatedRivalTerms(await getRivalCard(user.playerId))) {
    return { success: false, error: rivalErrorMessage(new RivalError('rival_welcome_required')) }
  }
  return { playerId: user.playerId, email: user.email ?? null }
}

/** Los errores genéricos hablan de "partido": acá se dicen con las palabras del club. */
function failure(err: unknown): Failure {
  if (!(err instanceof RivalError)) {
    captureException(err, { tags: { module: 'rival-club' } })
    return { success: false, error: rivalErrorMessage(err) }
  }
  if (err.code === 'rival_not_found') {
    return { success: false, error: 'Ya no estás en este club o la persona se fue.' }
  }
  if (err.code === 'rival_forbidden_transition') {
    return { success: false, error: 'Eso lo hace el capitán. Actualizá la página.' }
  }
  if (err.code === 'rival_invalid_input') {
    return { success: false, error: 'Revisá los datos del club y probá de nuevo.' }
  }
  return { success: false, error: rivalErrorMessage(err) }
}

const CLUB_PATH = '/rival/club'

/** El nombre del club: el mismo filtro que el de un Fijo. `null` = válido. */
function nameProblem(name: string): string | null {
  if (name.length < 3 || name.length > 24) return 'El nombre va de 3 a 24 letras.'
  // Lo mismo que la base: sin tildes ni símbolos tienen que quedar 3 letras (a-z) o números.
  if (!/^[a-z0-9]{3,24}$/.test(clubNameKey(name))) {
    return 'El nombre necesita al menos 3 letras o números, sin símbolos raros.'
  }
  if (!isAllowedGroupName(name)) return 'Ese nombre no se puede usar. Probá con otro.'
  return null
}

const NUMBER_ERROR = 'Elegí un número del 1 al 99.'
const INITIALS_ERROR = 'Las siglas van de 2 o 3 letras o números.'

type LookInput = { shield: unknown; pattern: unknown; colorA: unknown; colorB: unknown }

function parseLook(v: LookInput): Omit<ClubLook, 'initials'> | null {
  if (!isClubShield(v.shield) || !isClubPattern(v.pattern)) return null
  if (!isClubColor(v.colorA) || !isClubColor(v.colorB) || v.colorA === v.colorB) return null
  return { shield: v.shield, pattern: v.pattern, colorA: v.colorA, colorB: v.colorB }
}

/**
 * El complejo local, si viene, tiene que ser uno de los que se ofrecen. El que el club ya tiene
 * vale aunque hoy no se ofrezca (p. ej. dejó de verse en el buscador): cambiar colores no lo pide.
 */
async function parseHome(
  id: unknown,
  current: string | null = null,
): Promise<string | null | false> {
  if (id === null || id === undefined || id === '') return null
  if (typeof id !== 'string') return false
  if (current !== null && id === current) return id
  return (await listHomeTenants()).some((t) => t.id === id) ? id : false
}

/** Mientras se escribe el nombre: ¿lo tiene otro club? Sin efecto: solo avisa. */
export async function checkClubNameAction(
  name: string,
  clubId: string | null,
): Promise<Result<{ free: boolean }>> {
  const value = typeof name === 'string' ? normalizeClubName(name) : ''
  const problem = nameProblem(value)
  if (problem) return { success: false, error: problem }
  const g = await guard(false, CLUB_PATH)
  if ('success' in g) return g
  try {
    return { success: true, free: await isClubNameFree(g.playerId, value, clubId) }
  } catch (err) {
    return failure(err)
  }
}

export type FoundClubInput = {
  name: string
  initials: string
  shield: string
  pattern: string
  colorA: string
  colorB: string
  homeTenantId: string | null
  number: number
}

/** Fundar. Solo para la lista de RIVAL. */
export async function foundClubAction(
  input: FoundClubInput,
): Promise<Result<{ clubId: string; inviteUrl: string | null; createdAt: string }>> {
  if (typeof input !== 'object' || input === null) return { success: false, error: NUMBER_ERROR }
  const name = typeof input.name === 'string' ? normalizeClubName(input.name) : ''
  const problem = nameProblem(name)
  if (problem) return { success: false, error: problem }
  const initials = normalizeInitials(typeof input.initials === 'string' ? input.initials : '')
  if (!isValidInitials(initials)) return { success: false, error: INITIALS_ERROR }
  const look = parseLook(input)
  if (!look) return { success: false, error: 'Elegí la forma, los dos colores y la camiseta.' }
  if (!isClubNumber(input.number)) return { success: false, error: NUMBER_ERROR }

  const g = await guard(true, '/rival/club/fundar')
  if ('success' in g) return g
  if (!canCreateAnyMatchday(g.email)) return { success: false, error: RIVAL_DISABLED_MESSAGE }
  const home = await parseHome(input.homeTenantId)
  if (home === false) return { success: false, error: 'Elegí el complejo de nuevo.' }
  try {
    const clubId = await createClub(g.playerId, {
      name,
      look: { ...look, initials },
      homeTenantId: home,
      number: input.number,
    })
    revalidatePath(CLUB_PATH)
    // El festejo ofrece pasar el link en el acto: se lee recién fundado.
    const { club } = await getMyClub(g.playerId)
    const token = club?.id === clubId ? (club.invite?.token ?? null) : null
    return {
      success: true,
      clubId,
      inviteUrl: token ? absoluteUrl(clubInvitePath(token)) : null,
      createdAt: (club?.createdAt ?? new Date()).toISOString(),
    }
  } catch (err) {
    return failure(err)
  }
}

/** Fichar por el link: cualquier cuenta con RIVAL prendido, esté o no en la lista. */
export async function joinClubAction(token: string, number: number): Promise<Result<JoinResult>> {
  if (!isClubNumber(number)) return { success: false, error: NUMBER_ERROR }
  if (typeof token !== 'string') return failure(new RivalError('rival_club_link_invalid'))
  const g = await guard(true, `/rival/fichar/${encodeURIComponent(token)}`)
  if ('success' in g) return g
  try {
    const res = await joinClub(g.playerId, token, number)
    revalidatePath(CLUB_PATH)
    return { success: true, ...res }
  } catch (err) {
    return failure(err)
  }
}

async function write(run: (playerId: string) => Promise<void>, needsTerms = true): Promise<Result> {
  const g = await guard(needsTerms, CLUB_PATH, { allowSuspended: !needsTerms })
  if ('success' in g) return g
  try {
    await run(g.playerId)
  } catch (err) {
    return failure(err)
  }
  revalidatePath(CLUB_PATH)
  return { success: true }
}

export async function setClubNumberAction(clubId: string, number: number): Promise<Result> {
  if (!isClubNumber(number)) return { success: false, error: NUMBER_ERROR }
  return write((p) => setClubNumber(p, clubId, number))
}

export async function renameClubAction(
  clubId: string,
  name: string,
  initials: string,
): Promise<Result> {
  const value = typeof name === 'string' ? normalizeClubName(name) : ''
  const problem = nameProblem(value)
  if (problem) return { success: false, error: problem }
  const ini = normalizeInitials(typeof initials === 'string' ? initials : '')
  if (!isValidInitials(ini)) return { success: false, error: INITIALS_ERROR }
  return write((p) => renameClub(p, clubId, value, ini))
}

export async function setClubVisualAction(
  clubId: string,
  input: LookInput & { homeTenantId: string | null },
): Promise<Result> {
  if (typeof input !== 'object' || input === null) return { success: false, error: 'Revisá.' }
  const look = parseLook(input)
  if (!look) return { success: false, error: 'Elegí la forma, los dos colores y la camiseta.' }
  const g = await guard(true, CLUB_PATH)
  if ('success' in g) return g
  const { club } = await getMyClub(g.playerId)
  const home = await parseHome(input.homeTenantId, club?.id === clubId ? club.homeTenantId : null)
  if (home === false) return { success: false, error: 'Ese complejo ya no está. Elegí otro.' }
  try {
    await setClubVisual(g.playerId, clubId, look, home)
  } catch (err) {
    return failure(err)
  }
  revalidatePath(CLUB_PATH)
  return { success: true }
}

export async function setClubRoleAction(
  clubId: string,
  memberId: string,
  role: 'captain' | 'vice' | 'player',
): Promise<Result> {
  if (role !== 'captain' && role !== 'vice' && role !== 'player') {
    return { success: false, error: 'Actualizá la página.' }
  }
  return write((p) => setClubRole(p, clubId, memberId, role))
}

export async function removeClubMemberAction(clubId: string, memberId: string): Promise<Result> {
  return write((p) => removeClubMember(p, clubId, memberId))
}

/** Salir no pide aceptar las reglas nuevas: es irse. Vuelve a Mi Club. */
export async function leaveClubAction(clubId: string, successor: string | null): Promise<Result> {
  const res = await write((p) => leaveClub(p, clubId, successor), false)
  if (!res.success) return res
  redirect(CLUB_PATH)
}

/** Un link nuevo: el de ahora deja de andar. */
export async function rotateClubInviteAction(clubId: string): Promise<Result<{ token: string }>> {
  const g = await guard(true, CLUB_PATH)
  if ('success' in g) return g
  try {
    const token = await rotateClubInvite(g.playerId, clubId)
    revalidatePath(CLUB_PATH)
    return { success: true, token }
  } catch (err) {
    return failure(err)
  }
}

export async function pauseClubInviteAction(clubId: string, paused: boolean): Promise<Result> {
  if (typeof paused !== 'boolean') return { success: false, error: 'Actualizá la página.' }
  return write((p) => pauseClubInvite(p, clubId, paused))
}

export type CheckClubNameAction = typeof checkClubNameAction
export type FoundClubAction = typeof foundClubAction
export type JoinClubAction = typeof joinClubAction
export type SetClubNumberAction = typeof setClubNumberAction
export type RenameClubAction = typeof renameClubAction
export type SetClubVisualAction = typeof setClubVisualAction
export type SetClubRoleAction = typeof setClubRoleAction
export type RemoveClubMemberAction = typeof removeClubMemberAction
export type LeaveClubAction = typeof leaveClubAction
export type RotateClubInviteAction = typeof rotateClubInviteAction
export type PauseClubInviteAction = typeof pauseClubInviteAction
