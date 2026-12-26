import { sql } from 'drizzle-orm'
import { captureException } from '@/lib/sentry'
import { getDb, withPlayerContext, type DbTx } from '@/shared/db/client'
import { uuid } from '@/shared/validation/primitives'
import { isClubColor, isClubPattern, isClubShield, type ClubLook } from './club-visual'
import { isMatchdayCode } from './matchday.schema'
import { mapRivalDbError, RivalError } from './rival.errors'
import { isMatchdayPublic } from './rival.flags'
import { scheduleRivalMail } from './rival-mail.service'
import { listBoard, listMyMatches } from './rival.service'
import type {
  MatchSearch,
  OpenSearchItem,
  PublishSearchInput,
  SearchApplicant,
  SearchListItem,
  SearchPublic,
  SearchRole,
} from './search.types'

/**
 * "Se busca" (migr. 142). Las tablas son deny-all para la app: todo pasa por las funciones
 * `rival_search_*`, que deciden quién publica, quién se postula, quién acepta y quién ve el
 * WhatsApp. Quién está en la lista (publicar y ver la pantalla de avisos) lo decide quien llama.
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

const toDate = (v: unknown): Date => new Date(String(v))
const strOrNull = (v: unknown): string | null => (v == null ? null : String(v))
const roleOrNull = (v: unknown): SearchRole | null =>
  v === 'field' || v === 'goalkeeper' ? v : null

function clubOf(r: Row): { name: string; look: ClubLook } | null {
  if (r.club_name == null) return null
  const { club_shield: shield, club_pattern: pattern, club_color_a: a, club_color_b: b } = r
  return {
    name: String(r.club_name),
    look: {
      initials: String(r.club_initials ?? ''),
      shield: isClubShield(shield) ? shield : 'swiss',
      pattern: isClubPattern(pattern) ? pattern : 'solid',
      colorA: isClubColor(a) ? a : 'blue',
      colorB: isClubColor(b) ? b : 'yellow',
    },
  }
}

const needOf = (r: Row) => ({
  rival: r.rival === true,
  needPlayers: Number(r.need_players),
  needGoalkeeper: r.need_goalkeeper === true,
})

function requireId(id: string): void {
  if (!uuid.safeParse(id).success) throw new RivalError('rival_not_found')
}

/** El aviso, con o sin sesión. `null` = no existe (o está oculto y no lo manejo). */
export async function getSearch(id: string, playerId: string | null): Promise<SearchPublic | null> {
  if (!uuid.safeParse(id).success) return null
  const query = sql`SELECT * FROM rival_search_public(${id}::uuid)`
  const rows = playerId
    ? await inPlayerContext(playerId, (tx) => rowsOf(tx, query))
    : ((await getDb().execute(query)) as unknown as Row[])
  const r = rows[0]
  if (!r) return null
  const status = r.my_status
  return {
    ...needOf(r),
    tenantName: String(r.tenant_name),
    courtName: strOrNull(r.court_name),
    startsAt: toDate(r.starts_at),
    format: Number(r.format),
    maxStarters: Number(r.max_starters),
    startersCount: Number(r.starters_count),
    isOpen: r.is_open === true,
    club: clubOf(r),
    myStatus:
      status === 'pending' || status === 'accepted' || status === 'rejected' ? status : null,
    myRole: roleOrNull(r.my_role),
    canManage: r.can_manage === true,
    amIn: r.am_in === true,
    canChallenge: r.can_challenge === true,
    code: strOrNull(r.code),
  }
}

/** El WhatsApp de quien publicó, o `null` si todavía no (o ya no) lo puedo ver. */
export async function getSearchContact(playerId: string, id: string): Promise<string | null> {
  if (!uuid.safeParse(id).success) return null
  return inPlayerContext(playerId, async (tx) => {
    const [r] = await rowsOf(tx, sql`SELECT rival_search_contact(${id}::uuid) AS phone`)
    return strOrNull(r?.phone)
  })
}

/** El aviso vigente de un partido, para quien lo maneja. */
export async function getMatchSearch(playerId: string, code: string): Promise<MatchSearch | null> {
  if (!isMatchdayCode(code)) return null
  return inPlayerContext(playerId, async (tx) => {
    const [r] = await rowsOf(tx, sql`SELECT * FROM rival_search_mine(${code})`)
    if (!r) return null
    return {
      ...needOf(r),
      id: String(r.id),
      isOpen: r.is_open === true,
      hidden: r.hidden === true,
      pending: Number(r.pending),
    }
  })
}

export async function getSearchApplicants(
  playerId: string,
  id: string,
): Promise<SearchApplicant[]> {
  requireId(id)
  return inPlayerContext(playerId, async (tx) => {
    const rows = await rowsOf(tx, sql`SELECT * FROM rival_search_applicants(${id}::uuid)`)
    return rows.map((r) => ({
      applicationId: String(r.application_id),
      nickname: String(r.nickname),
      avatarUrl: strOrNull(r.avatar_url),
      role: roleOrNull(r.role),
      club: clubOf(r),
      // La columna es de la 144: si el código llega antes que la migración, no dice nada.
      played: r.played == null ? null : Number(r.played),
    }))
  })
}

const toItem = (r: Row): SearchListItem => ({
  ...needOf(r),
  href: `/rival/aviso/${String(r.id)}`,
  tenantName: String(r.tenant_name),
  startsAt: toDate(r.starts_at),
  format: Number(r.format),
  clubName: strOrNull(r.club_name),
})

async function phaseOneItems(playerId: string): Promise<SearchListItem[]> {
  return inPlayerContext(playerId, async (tx) =>
    (await rowsOf(tx, sql`SELECT * FROM rival_search_board()`)).map(toItem),
  )
}

/**
 * Los avisos a los que me postulé y siguen esperando respuesta (migr. 151). Si no se puede leer,
 * vacío: las pantallas que lo muestran son de otra cosa.
 */
export async function listAppliedSearches(playerId: string): Promise<SearchListItem[]> {
  try {
    return await inPlayerContext(playerId, async (tx) =>
      (await rowsOf(tx, sql`SELECT * FROM rival_search_applied()`)).map(toItem),
    )
  } catch (err) {
    captureException(err, { tags: { module: 'rival-search', step: 'applied' } })
    return []
  }
}

/** Los partidos publicados del tablón de v1, con la forma de un aviso. v1 no se modifica. */
async function boardItems(playerId: string): Promise<SearchListItem[]> {
  try {
    const [{ items }, mine] = await Promise.all([
      listBoard({ limit: 50, viewerId: playerId }),
      listMyMatches(playerId),
    ])
    // Lo que publiqué yo no es un aviso para mí, como en los nuevos.
    const own = new Set(mine.filter((m) => m.isOrganizer).map((m) => m.id))
    return items
      .filter((m) => !own.has(m.id))
      .map((m) => {
        const rival = m.seeking === 'rival'
        const missing = Math.max(0, m.capacity - m.confirmedCount)
        const goalkeeper = !rival && m.seekingPosition === 'goalkeeper'
        return {
          href: `/rival/partido/${m.id}`,
          tenantName: m.tenantName,
          startsAt: m.startsAt,
          format: m.format,
          clubName: null,
          rival,
          needGoalkeeper: goalkeeper,
          // Los lugares libres se dicen todos: buscar arquero no los tapa.
          needPlayers: rival ? 0 : Math.max(0, missing - (goalkeeper ? 1 : 0)),
        }
      })
  } catch (err) {
    // El tablón es otra cosa: si no se puede leer, salen los avisos nuevos igual.
    captureException(err, { tags: { module: 'rival-search', step: 'board' } })
    return []
  }
}

/** Todos los avisos abiertos, por hora. */
export async function listSearches(playerId: string): Promise<SearchListItem[]> {
  const [mine, board] = await Promise.all([phaseOneItems(playerId), boardItems(playerId)])
  return [...mine, ...board].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
}

/**
 * Los avisos nuevos para el tablón y la página del complejo, con o sin sesión (migr. 146). Sin
 * personas; el club se dice solo con sesión. Con sesión no salen los propios ni los de alguien con
 * quien hay un bloqueo. Quien llama chequea el flag y `isMatchdayPublic`. Si fallan, el resto de la página
 * sale igual.
 */
export async function listOpenSearches({
  playerId = null,
  tenantId = null,
  limit = 50,
}: {
  playerId?: string | null
  tenantId?: string | null
  limit?: number
} = {}): Promise<OpenSearchItem[]> {
  const query = sql`SELECT * FROM rival_search_feed(${tenantId}::uuid, ${limit}::int)`
  try {
    const rows = playerId
      ? await inPlayerContext(playerId, (tx) => rowsOf(tx, query))
      : ((await getDb().execute(query)) as unknown as Row[])
    return rows.map((r) => ({
      ...needOf(r),
      id: String(r.id),
      tenantId: String(r.tenant_id),
      href: `/rival/aviso/${String(r.id)}`,
      tenantName: String(r.tenant_name),
      startsAt: toDate(r.starts_at),
      format: Number(r.format),
      clubName: strOrNull(r.club_name),
    }))
  } catch (err) {
    captureException(err, { tags: { module: 'rival-search', step: 'feed' } })
    return []
  }
}

export async function publishSearch(
  playerId: string,
  code: string,
  input: PublishSearchInput,
): Promise<string> {
  if (!isMatchdayCode(code)) throw new RivalError('rival_not_found')
  const { id, created } = await inPlayerContext(playerId, async (tx) => {
    const [r] = await rowsOf(
      tx,
      sql`SELECT search_id, created FROM rival_search_publish(${code}, ${input.players}::int,
        ${input.goalkeeper}::boolean, ${input.rival}::boolean, ${input.phone})`,
    )
    return { id: String(r!.search_id), created: r!.created === true }
  })
  // A quienes pidieron que les avisemos de ese complejo. Buscar rival no avisa, como en v1; y con
  // una lista de emails (sin abrir a todos) tampoco: son avisos de prueba.
  if (created && !input.rival && isMatchdayPublic())
    await scheduleRivalMail({ type: 'alert_search', searchId: id })
  return id
}

async function run(playerId: string, query: ReturnType<typeof sql>): Promise<void> {
  await inPlayerContext(playerId, async (tx) => {
    await rowsOf(tx, query)
  })
}

export async function closeSearch(playerId: string, id: string): Promise<void> {
  requireId(id)
  await run(playerId, sql`SELECT rival_search_close(${id}::uuid)`)
}

export async function applyToSearch(
  playerId: string,
  id: string,
  role: SearchRole | null,
): Promise<void> {
  requireId(id)
  await run(playerId, sql`SELECT rival_search_apply(${id}::uuid, ${role})`)
  // El mail sale una sola vez por aviso (lo deduplica el worker).
  await scheduleRivalMail({ type: 'search_applied', searchId: id })
}

export async function withdrawApplication(playerId: string, id: string): Promise<void> {
  requireId(id)
  await run(playerId, sql`SELECT rival_search_withdraw(${id}::uuid)`)
}

export async function decideApplication(
  playerId: string,
  applicationId: string,
  accept: boolean,
): Promise<void> {
  requireId(applicationId)
  await run(playerId, sql`SELECT rival_search_decide(${applicationId}::uuid, ${accept}::boolean)`)
  if (accept) await scheduleRivalMail({ type: 'search_accepted', applicationId })
}

export async function reportSearch(playerId: string, id: string, reason: string): Promise<void> {
  requireId(id)
  await run(playerId, sql`SELECT rival_search_report(${id}::uuid, ${reason})`)
}
