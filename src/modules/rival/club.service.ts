import { cache } from 'react'
import { sql } from 'drizzle-orm'
import { withPlayerContext, type DbTx } from '@/shared/db/client'
import { uuid } from '@/shared/validation/primitives'
import { isClubColor, isClubPattern, isClubShield, type ClubLook } from './club-visual'
import { captureException } from '@/lib/sentry'
import { canCreateAnyMatchday, isMatchdayEnabled } from './rival.flags'
import { listEligibleTenants } from './rival.service'
import { mapRivalDbError, RivalError } from './rival.errors'
import type {
  ClubInvite,
  ClubMember,
  ClubRole,
  JoinResult,
  MyClub,
  MyClubState,
} from './club.types'

/**
 * Mi Club (migr. 139). Las tablas son deny-all para la app: todo pasa por las funciones
 * `rival_club_*`, que deciden quién es del plantel y quién es capitán. Quién puede ver Mi Club y
 * fundar (la lista de emails) lo decide quien llama. El filtro de palabras del nombre también.
 */

type Row = Record<string, unknown>

async function inPlayerContext<T>(playerId: string, fn: (tx: DbTx) => Promise<T>): Promise<T> {
  try {
    return await withPlayerContext(playerId, fn)
  } catch (err) {
    throw mapRivalDbError(err) ?? err
  }
}

async function rowsOf(tx: Pick<DbTx, 'execute'>, query: ReturnType<typeof sql>): Promise<Row[]> {
  return (await tx.execute(query)) as unknown as Row[]
}

// `tx.execute` devuelve timestamptz como string (ver client.ts).
const dateOrNull = (v: unknown): Date | null => (v == null ? null : new Date(String(v)))
const strOrNull = (v: unknown): string | null => (v == null ? null : String(v))

function requireId(id: string): void {
  if (!uuid.safeParse(id).success) throw new RivalError('rival_not_found')
}

/** Un token de link: 32 símbolos del alfabeto de los códigos. */
export const isClubToken = (v: string): boolean => /^[A-Z2-9]{32}$/.test(v)

function lookOf(r: Row, prefix = ''): ClubLook {
  const shield = r[`${prefix}shield`]
  const pattern = r[`${prefix}pattern`]
  const a = r[`${prefix}color_a`]
  const b = r[`${prefix}color_b`]
  return {
    initials: String(r[`${prefix}initials`] ?? ''),
    shield: isClubShield(shield) ? shield : 'swiss',
    pattern: isClubPattern(pattern) ? pattern : 'solid',
    colorA: isClubColor(a) ? a : 'blue',
    colorB: isClubColor(b) ? b : 'yellow',
  }
}

const roleOf = (v: unknown): ClubRole => (v === 'captain' || v === 'vice' ? v : 'player')

/**
 * Mi club vigente (si tengo) y mis esperas. Cacheado por pedido (React.cache): el layout del
 * jugador (la pestaña "Mi Club") y la página comparten una sola lectura. Fuera de un render de
 * servidor (Server Actions, route handlers, tests) no cachea: lee siempre.
 */
export const getMyClub = cache(readMyClub)

async function readMyClub(playerId: string): Promise<MyClubState> {
  return inPlayerContext(playerId, async (tx) => {
    const [r] = await rowsOf(tx, sql`SELECT * FROM rival_club_mine()`)
    if (!r) return { club: null, transferUntil: null, foundUntil: null }
    const club: MyClub | null =
      r.club_id == null
        ? null
        : {
            id: String(r.club_id),
            name: String(r.name),
            look: lookOf(r),
            state: r.state === 'official' ? 'official' : 'forming',
            members: Number(r.members),
            createdAt: new Date(String(r.created_at)),
            activatedAt: dateOrNull(r.activated_at),
            homeTenantId: strOrNull(r.home_tenant_id),
            homeTenantName: strOrNull(r.home_tenant_name),
            myMemberId: String(r.my_member_id),
            myRole: roleOf(r.my_role),
            myNumber: Number(r.my_number),
            invite:
              r.invite_token == null
                ? null
                : { token: String(r.invite_token), paused: r.invite_paused === true },
            nameChangeFrom: dateOrNull(r.name_change_from),
            visualChangeFrom: dateOrNull(r.visual_change_from),
          }
    return {
      club,
      transferUntil: dateOrNull(r.transfer_until),
      foundUntil: dateOrNull(r.found_until),
    }
  })
}

/**
 * Mi club para pantallas que no son de Mi Club (Mis Fijos): si la lectura falla (p. ej. la
 * migración 139 todavía no llegó), cuenta como "sin club" en vez de tirar la pantalla.
 */
export async function getMyClubOrNone(playerId: string): Promise<MyClubState> {
  try {
    return await getMyClub(playerId)
  } catch (err) {
    captureException(err, { tags: { module: 'rival-club' } })
    return { club: null, transferUntil: null, foundUntil: null }
  }
}

/**
 * ¿Muestra "Mi Club" en la navegación a quien NO está en la lista? Solo con el modelo nuevo prendido
 * (flag y lista con algún email) y si es de un club. Ante cualquier error, `false`: el portal queda
 * como siempre (decisión del dueño, PR #775).
 */
export const isClubNavMember = cache(async (playerId: string): Promise<boolean> => {
  try {
    if (!(await isMatchdayEnabled())) return false
    return (await getMyClub(playerId)).club !== null
  } catch {
    return false
  }
})

/** El plantel. `null` = no existe o no soy del plantel (no se distingue). */
export async function getClubRoster(
  playerId: string,
  clubId: string,
): Promise<ClubMember[] | null> {
  if (!uuid.safeParse(clubId).success) return null
  try {
    return await inPlayerContext(playerId, async (tx) =>
      (await rowsOf(tx, sql`SELECT * FROM rival_club_roster(${clubId}::uuid)`)).map((r) => ({
        memberId: String(r.member_id),
        nickname: String(r.nickname),
        number: Number(r.number),
        role: roleOf(r.role),
        isFounder: r.is_founder === true,
        isMe: r.is_me === true,
      })),
    )
  } catch (err) {
    if (err instanceof RivalError && err.code === 'rival_not_found') return null
    throw err
  }
}

/** Lo que ve quien abre el link para fichar. `null` = link que no anda (no se distingue por qué). */
export async function getClubInvite(playerId: string, token: string): Promise<ClubInvite | null> {
  if (!isClubToken(token)) return null
  return inPlayerContext(playerId, async (tx) => {
    const [r] = await rowsOf(tx, sql`SELECT * FROM rival_club_invite_info(${token})`)
    if (!r) return null
    const status = r.my_status
    return {
      clubId: String(r.club_id),
      name: String(r.name),
      look: lookOf(r),
      state: r.state === 'official' ? 'official' : 'forming',
      members: Number(r.members),
      takenNumbers: Array.isArray(r.taken_numbers) ? r.taken_numbers.map(Number) : [],
      myStatus:
        status === 'member' || status === 'other_club' || status === 'wait' || status === 'full'
          ? status
          : 'ok',
      waitUntil: dateOrNull(r.wait_until),
      other:
        r.other_name == null
          ? null
          : {
              name: String(r.other_name),
              look: lookOf(r, 'other_'),
              official: r.other_official === true,
            },
    }
  })
}

/** ¿Está libre el nombre? Solo para avisar mientras se escribe: la que decide es la escritura. */
export async function isClubNameFree(
  playerId: string,
  name: string,
  exceptClubId: string | null,
): Promise<boolean> {
  if (exceptClubId !== null) requireId(exceptClubId)
  return inPlayerContext(playerId, async (tx) => {
    const [r] = await rowsOf(
      tx,
      sql`SELECT rival_club_name_free(${name}, ${exceptClubId}::uuid) AS free`,
    )
    return r?.free === true
  })
}

/** Complejos que se pueden elegir como local (los mismos que ofrece Armar). */
export async function listHomeTenants(): Promise<{ id: string; name: string; city: string }[]> {
  return (await listEligibleTenants()).map((t) => ({ id: t.id, name: t.name, city: t.city }))
}

export type CreateClubInput = {
  name: string
  look: ClubLook
  homeTenantId: string | null
  number: number
}

/** Funda el club. Devuelve su id. */
export async function createClub(playerId: string, input: CreateClubInput): Promise<string> {
  if (input.homeTenantId !== null) requireId(input.homeTenantId)
  return inPlayerContext(playerId, async (tx) => {
    const { look } = input
    const [r] = await rowsOf(
      tx,
      sql`SELECT rival_club_create(${input.name}, ${look.initials}, ${look.shield},
        ${look.pattern}, ${look.colorA}, ${look.colorB}, ${input.homeTenantId}::uuid,
        ${input.number}::int) AS id`,
    )
    return String(r?.id)
  })
}

/** Fichar por el link. */
export async function joinClub(
  playerId: string,
  token: string,
  number: number,
): Promise<JoinResult> {
  if (!isClubToken(token)) throw new RivalError('rival_club_link_invalid')
  return inPlayerContext(playerId, async (tx) => {
    const [r] = await rowsOf(tx, sql`SELECT * FROM rival_club_join(${token}, ${number}::int)`)
    return {
      clubId: String(r?.club_id),
      activated: r?.activated === true,
      members: Number(r?.members),
    }
  })
}

async function run(playerId: string, query: ReturnType<typeof sql>): Promise<void> {
  await inPlayerContext(playerId, (tx) => tx.execute(query))
}

export async function setClubNumber(playerId: string, clubId: string, number: number) {
  requireId(clubId)
  await run(playerId, sql`SELECT rival_club_set_number(${clubId}::uuid, ${number}::int)`)
}

export async function renameClub(
  playerId: string,
  clubId: string,
  name: string,
  initials: string,
): Promise<void> {
  requireId(clubId)
  await run(playerId, sql`SELECT rival_club_rename(${clubId}::uuid, ${name}, ${initials})`)
}

export async function setClubVisual(
  playerId: string,
  clubId: string,
  look: Omit<ClubLook, 'initials'>,
  homeTenantId: string | null,
): Promise<void> {
  requireId(clubId)
  if (homeTenantId !== null) requireId(homeTenantId)
  await run(
    playerId,
    sql`SELECT rival_club_set_visual(${clubId}::uuid, ${look.shield}, ${look.pattern},
      ${look.colorA}, ${look.colorB}, ${homeTenantId}::uuid)`,
  )
}

export async function setClubRole(
  playerId: string,
  clubId: string,
  memberId: string,
  role: ClubRole,
): Promise<void> {
  requireId(clubId)
  requireId(memberId)
  await run(playerId, sql`SELECT rival_club_set_role(${clubId}::uuid, ${memberId}::uuid, ${role})`)
}

export async function removeClubMember(playerId: string, clubId: string, memberId: string) {
  requireId(clubId)
  requireId(memberId)
  await run(playerId, sql`SELECT rival_club_remove(${clubId}::uuid, ${memberId}::uuid)`)
}

export async function leaveClub(playerId: string, clubId: string, successor: string | null) {
  requireId(clubId)
  if (successor !== null) requireId(successor)
  await run(playerId, sql`SELECT rival_club_leave(${clubId}::uuid, ${successor}::uuid)`)
}

/** Un link nuevo (el anterior deja de andar). Devuelve el token nuevo. */
export async function rotateClubInvite(playerId: string, clubId: string): Promise<string> {
  requireId(clubId)
  return inPlayerContext(playerId, async (tx) => {
    const [r] = await rowsOf(tx, sql`SELECT rival_club_rotate_invite(${clubId}::uuid) AS t`)
    return String(r?.t)
  })
}

export async function pauseClubInvite(playerId: string, clubId: string, paused: boolean) {
  requireId(clubId)
  await run(playerId, sql`SELECT rival_club_pause_invite(${clubId}::uuid, ${paused})`)
}

/**
 * ¿Ve Mi Club? La lista de RIVAL (puede fundar), quien ya es de un club y quien espera su pase.
 * El resto sigue viendo solo Mis Fijos.
 */
export function canSeeClub(
  email: string | null | undefined,
  state: { club: unknown; transferUntil: Date | null },
): boolean {
  return canCreateAnyMatchday(email) || state.club !== null || state.transferUntil !== null
}
