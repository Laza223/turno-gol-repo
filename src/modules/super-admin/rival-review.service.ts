import { sql, type SQL } from 'drizzle-orm'
import { insertAuditLog } from '@/shared/db/audit'
import { withDisposableWorkerDb, type DbTx } from '@/shared/db/client'
import { deletePlayerPhotoObject } from '@/modules/players/player-photo.service'
import type { RivalReportReason } from '@/modules/rival/rival.schema'
import type { PersonReportReason } from '@/modules/rival/safety.types'
import type { SuspensionDays, SuspensionReason } from '@/modules/rival/suspension.types'
import { suspendInTx } from './rival-enforcement.service'

/**
 * "Para revisar" (`/super-admin/rival`, migr. 145): las denuncias a personas y nombres y los
 * avisos denunciados. Nada se resuelve solo: cada acción la toma una persona y deja su fila en
 * `audit_logs` en la misma transacción. Las escrituras sobre tablas de RIVAL van por las funciones
 * `rival_mod_*`, que solo ejecuta el worker. Nunca muestra quién denunció (Ley 25.326).
 */

const READ_TIMEOUT_MS = 10_000
const WRITE_TIMEOUT_MS = 10_000
const MAX_ITEMS = 100

export type ReviewTargetKind = 'player' | 'guest' | 'fijo' | 'club'

export type ReviewReport = {
  kind: ReviewTargetKind
  targetId: string
  /** El apodo o el nombre tal como se ve hoy. */
  name: string
  photoUrl: string | null
  reasons: PersonReportReason[]
  /** Personas distintas que denunciaron. */
  reporters: number
  /** "Parece menor" o "me agredió": van primeras. */
  urgent: boolean
  latestAt: Date
  /** Ya se tomó alguna medida mirando estas denuncias. */
  acted: boolean
  /** Las denuncias que se ven en la tarjeta: se decide solo sobre estas. */
  reportIds: string[]
  canRemoveNickname: boolean
  canRemovePhoto: boolean
  canRemoveName: boolean
}

export type ReviewSearch = {
  searchId: string
  rival: boolean
  needPlayers: number
  needGoalkeeper: boolean
  clubName: string | null
  tenantName: string
  startsAt: Date
  reasons: RivalReportReason[]
  reports: number
  hidden: boolean
  reportIds: string[]
}

export type ReviewQueue = { reports: ReviewReport[]; searches: ReviewSearch[] }

/**
 * `stale` = lo que se iba a decidir ya no es lo que mostraba la pantalla (entró una denuncia, o
 * cambiaron el nombre o la foto): no se hizo nada.
 */
type ReviewOutcome = 'done' | 'stale'

/** Lo que mostraba la tarjeta al decidir. */
type Seen = { reportIds: readonly string[]; name: string; photoUrl: string | null }

type Row = Record<string, unknown>

async function rowsOf(tx: Pick<DbTx, 'execute'>, query: SQL): Promise<Row[]> {
  return (await tx.execute(query)) as unknown as Row[]
}

const targetId = sql`COALESCE(r.target_player_id, r.target_entry_id, r.target_fijo_id, r.target_club_id)`

/** El nombre que un club o un Fijo tienen puesto por el sistema no se puede volver a sacar. */
const DEFAULT_CLUB_NAME = sql`'Club ' || upper(substr(replace(c.id::text, '-', ''), 1, 6))`

function reportsQuery(only: SQL = sql``): SQL {
  return sql`
    WITH open AS (
      SELECT r.target_kind AS kind, ${targetId} AS target_id, r.id, r.reason,
             r.reporter_player_id, r.created_at, r.acted_at
      FROM rival_person_reports r
      WHERE r.status = 'open' ${only}
    ), g AS (
      SELECT kind, target_id,
             count(DISTINCT COALESCE(reporter_player_id, id))::int AS reporters,
             array_agg(DISTINCT reason) AS reasons,
             bool_or(reason IN ('aggression', 'underage_suspected')) AS urgent,
             bool_or(acted_at IS NOT NULL) AS acted,
             array_agg(id::text) AS report_ids,
             max(created_at) AS latest_at
      FROM open
      GROUP BY kind, target_id
    )
    SELECT g.kind, g.target_id, g.reporters, g.reasons, g.urgent, g.acted, g.latest_at,
           g.report_ids,
           CASE g.kind
             WHEN 'player' THEN COALESCE(pc.nickname, 'Jugador')
             WHEN 'guest' THEN COALESCE(e.guest_name, 'Invitado')
             WHEN 'fijo' THEN f.name
             ELSE c.name
           END AS name,
           p.avatar_url,
           COALESCE(pc.nickname <> 'Jugador', false) AS can_nickname,
           CASE g.kind
             WHEN 'guest' THEN e.guest_name IS NOT NULL
             WHEN 'fijo' THEN f.name_is_custom
             WHEN 'club' THEN c.name <> ${DEFAULT_CLUB_NAME}
             ELSE false
           END AS can_name
    FROM g
    LEFT JOIN rival_player_cards pc ON g.kind = 'player' AND pc.player_id = g.target_id
    LEFT JOIN players p ON g.kind = 'player' AND p.id = g.target_id
    LEFT JOIN rival_matchday_entries e ON g.kind = 'guest' AND e.id = g.target_id
    LEFT JOIN rival_fijos f ON g.kind = 'fijo' AND f.id = g.target_id
    LEFT JOIN rival_clubs c ON g.kind = 'club' AND c.id = g.target_id
    ORDER BY g.urgent DESC, g.latest_at DESC
    LIMIT ${MAX_ITEMS}
  `
}

function toReport(r: Row): ReviewReport {
  const photoUrl = r.avatar_url == null ? null : String(r.avatar_url)
  return {
    kind: r.kind as ReviewTargetKind,
    targetId: String(r.target_id),
    name: String(r.name),
    photoUrl,
    reasons: r.reasons as PersonReportReason[],
    reporters: Number(r.reporters),
    urgent: r.urgent === true,
    latestAt: new Date(String(r.latest_at)),
    acted: r.acted === true,
    reportIds: r.report_ids as string[],
    canRemoveNickname: r.can_nickname === true,
    canRemovePhoto: photoUrl !== null,
    canRemoveName: r.can_name === true,
  }
}

async function searchRows(tx: Pick<DbTx, 'execute'>): Promise<ReviewSearch[]> {
  const rows = await rowsOf(
    tx,
    sql`
      SELECT q.id, q.rival, q.players_wanted, q.goalkeeper, q.hidden_at IS NOT NULL AS hidden,
             t.name AS tenant_name, m.starts_at, c.name AS club_name,
             count(r.id)::int AS reports, array_agg(DISTINCT r.reason) AS reasons,
             array_agg(r.id::text) AS report_ids,
             max(r.created_at) AS latest_at
      FROM rival_search_reports r
      JOIN rival_searches q ON q.id = r.search_id
      JOIN rival_matchdays m ON m.id = q.matchday_id
      JOIN tenants t ON t.id = m.tenant_id
      LEFT JOIN rival_club_matches x ON x.matchday_id = m.id
      LEFT JOIN rival_clubs c ON c.id = x.home_club_id AND q.rival
      WHERE r.reviewed_at IS NULL
      GROUP BY q.id, t.name, m.starts_at, c.name
      ORDER BY bool_or(r.reason = 'minor') DESC, max(r.created_at) DESC
      LIMIT ${MAX_ITEMS}
    `,
  )
  return rows.map((r) => ({
    searchId: String(r.id),
    rival: r.rival === true,
    needPlayers: Number(r.players_wanted),
    needGoalkeeper: r.goalkeeper === true,
    clubName: r.club_name == null ? null : String(r.club_name),
    tenantName: String(r.tenant_name),
    startsAt: new Date(String(r.starts_at)),
    reasons: r.reasons as RivalReportReason[],
    reports: Number(r.reports),
    hidden: r.hidden === true,
    reportIds: r.report_ids as string[],
  }))
}

export async function listReviewQueue(): Promise<ReviewQueue> {
  return withDisposableWorkerDb(READ_TIMEOUT_MS, async (db) => ({
    reports: (await rowsOf(db, reportsQuery())).map(toReport),
    searches: await searchRows(db),
  }))
}

const onTarget = (kind: ReviewTargetKind, id: string) =>
  sql`r.target_kind = ${kind} AND ${targetId} = ${id}::uuid`

type OpenTarget = ReviewReport & { tenantId: string | null }

/**
 * Lo denunciado, con sus filas abiertas tomadas. `null` = no queda nada abierto (otro clic ya lo
 * cerró): la acción no hace nada ni audita. Solo se actúa sobre algo denunciado.
 */
async function lockTarget(
  tx: DbTx,
  kind: ReviewTargetKind,
  id: string,
): Promise<OpenTarget | null> {
  const [locked] = await rowsOf(tx, sql`SELECT rival_mod_lock(${kind}, ${id}::uuid) AS n`)
  if (Number(locked?.n) === 0) return null
  const [row] = await rowsOf(tx, reportsQuery(sql`AND ${onTarget(kind, id)}`))
  if (!row) return null
  // El complejo del partido donde se hizo la denuncia, para la auditoría.
  const [where] = await rowsOf(
    tx,
    sql`SELECT m.tenant_id FROM rival_person_reports r
      JOIN rival_matchdays m ON m.id = r.matchday_id
      WHERE r.status = 'open' AND ${onTarget(kind, id)}
      ORDER BY r.created_at DESC LIMIT 1`,
  )
  return { ...toReport(row), tenantId: where ? String(where.tenant_id) : null }
}

async function audit(
  tx: DbTx,
  target: { kind: ReviewTargetKind; targetId: string; tenantId: string | null },
  adminId: string,
  action: string,
  metadata?: Record<string, unknown>,
): Promise<void> {
  await insertAuditLog(tx, {
    tenantId: target.tenantId,
    actorId: adminId,
    actorType: 'system',
    action,
    resourceType: target.kind === 'player' ? 'player' : `rival_${target.kind}`,
    resourceId: target.targetId,
    ...(metadata ? { metadata } : {}),
  })
}

/** Un `uuid[]` para SQL: drizzle expande un array de JS como lista, no como array. */
function uuidArray(ids: readonly string[]): SQL {
  if (ids.length === 0) return sql`'{}'::uuid[]`
  const list = sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `,
  )
  return sql`ARRAY[${list}]`
}

async function closeTarget(tx: DbTx, target: OpenTarget): Promise<void> {
  await rowsOf(
    tx,
    sql`SELECT rival_mod_close(${target.kind}, ${target.targetId}::uuid,
      ${uuidArray(target.reportIds)})`,
  )
}

/**
 * Toma una medida. La tarjeta se cierra sola si no queda nada más por sacar y no es urgente; una
 * agresión o un posible menor quedan a la vista hasta que alguien los cierre a mano.
 */
async function measure(
  tx: DbTx,
  target: OpenTarget,
  adminId: string,
  action: 'nickname_removed' | 'photo_removed' | 'name_removed' | 'suspended',
  /** `null` = quien llama ya dejó la suya. */
  auditAction: string | null,
): Promise<void> {
  const left = {
    nickname_removed: target.canRemoveNickname && action !== 'nickname_removed',
    photo_removed: target.canRemovePhoto && action !== 'photo_removed',
    name_removed: target.canRemoveName && action !== 'name_removed',
  }
  const close = !target.urgent && !Object.values(left).some(Boolean)
  // Medida y cierre van juntos: cada denuncia se escribe una sola vez (migr. 145).
  await rowsOf(
    tx,
    sql`SELECT rival_mod_measure(${target.kind}, ${target.targetId}::uuid, ${action},
      ${uuidArray(target.reportIds)}, ${close}::boolean)`,
  )
  if (auditAction) await audit(tx, target, adminId, auditAction)
}

async function write(fn: (tx: DbTx) => Promise<ReviewOutcome>): Promise<ReviewOutcome> {
  return withDisposableWorkerDb(WRITE_TIMEOUT_MS, (db) => db.transaction(fn))
}

/**
 * Actúa sobre algo denunciado, con sus denuncias tomadas. Si entró otra que no estaba en la
 * pantalla (puede ser urgente), o cambió lo que se iba a sacar, no se hace nada.
 */
async function actOn(
  kind: ReviewTargetKind,
  id: string,
  seen: Seen,
  removes: 'name' | 'photoUrl' | null,
  fn: (tx: DbTx, target: OpenTarget) => Promise<void>,
  lockFirst?: (tx: DbTx) => Promise<unknown>,
): Promise<ReviewOutcome> {
  return write(async (tx) => {
    await lockFirst?.(tx)
    const target = await lockTarget(tx, kind, id)
    // Nada abierto: otro clic ya lo cerró.
    if (!target) return 'done'
    const shown = new Set(seen.reportIds)
    if (target.reportIds.some((reportId) => !shown.has(reportId))) return 'stale'
    // Sacar una foto o un nombre que nadie miró no se deshace.
    if (removes && target[removes] !== seen[removes]) return 'stale'
    await fn(tx, target)
    return 'done'
  })
}

/** Saca el apodo: queda "Jugador" y RIVAL le pide otro al entrar. */
export async function removeNickname(
  playerId: string,
  seen: Seen,
  adminId: string,
): Promise<ReviewOutcome> {
  return actOn('player', playerId, seen, 'name', async (tx, target) => {
    if (!target.canRemoveNickname) return
    await measure(tx, target, adminId, 'nickname_removed', 'rival.nickname_removed')
  })
}

/** Saca el nombre de un invitado, un Fijo o un club (queda el que pone el sistema). */
export async function removeName(
  kind: Exclude<ReviewTargetKind, 'player'>,
  id: string,
  seen: Seen,
  adminId: string,
): Promise<ReviewOutcome> {
  return actOn(kind, id, seen, 'name', async (tx, target) => {
    if (!target.canRemoveName) return
    await measure(tx, target, adminId, 'name_removed', 'rival.name_removed')
  })
}

/**
 * Saca la foto de la cuenta. El objeto en R2 se borra DESPUÉS del commit y es best-effort, como
 * en la baja del propio jugador (el barrido diario de huérfanos lo termina).
 */
export async function removePhoto(
  playerId: string,
  seen: Seen,
  adminId: string,
): Promise<ReviewOutcome> {
  let previousUrl: string | null = null
  const outcome = await actOn(
    'player',
    playerId,
    seen,
    'photoUrl',
    async (tx, target) => {
      if (!target.canRemovePhoto) return
      await rowsOf(tx, sql`UPDATE players SET avatar_url = NULL WHERE id = ${playerId}::uuid`)
      previousUrl = target.photoUrl
      await measure(tx, target, adminId, 'photo_removed', 'rival.avatar_removed')
    },
    // La cuenta antes que las denuncias, como la baja: al revés se traban entre sí. `NO KEY`:
    // no frena a quien se suma a un partido o reserva mientras tanto.
    (tx) => rowsOf(tx, sql`SELECT id FROM players WHERE id = ${playerId}::uuid FOR NO KEY UPDATE`),
  )
  await deletePlayerPhotoObject(previousUrl)
  return outcome
}

/** Suspende en RIVAL a alguien denunciado (migr. 146) y lo anota en sus denuncias. */
export async function suspendReported(
  playerId: string,
  days: SuspensionDays,
  reason: SuspensionReason,
  seen: Seen,
  adminId: string,
): Promise<ReviewOutcome> {
  let active = true
  const outcome = await actOn(
    'player',
    playerId,
    seen,
    null,
    async (tx, target) => {
      active = await suspendInTx(tx, playerId, days, reason, adminId, target.tenantId)
      if (active) await measure(tx, target, adminId, 'suspended', null)
    },
    // El candado de la baja antes que las denuncias, como la baja: al revés se traban entre sí.
    (tx) =>
      rowsOf(
        tx,
        sql`SELECT pg_advisory_xact_lock_shared(
          hashtextextended('player-removal:' || ${playerId}::text, 0))`,
      ),
  )
  return active ? outcome : 'stale'
}

/** "Desestimar", o "Cerrar" si ya se tomó alguna medida. */
export async function closeReport(
  kind: ReviewTargetKind,
  id: string,
  seen: Seen,
  adminId: string,
): Promise<ReviewOutcome> {
  return actOn(kind, id, seen, null, async (tx, target) => {
    await closeTarget(tx, target)
    await audit(tx, target, adminId, 'rival.report_closed', {
      outcome: target.acted ? 'actioned' : 'dismissed',
    })
  })
}

/** Oculta o vuelve a mostrar un aviso denunciado. Mostrarlo anula las denuncias que lo ocultaron. */
export async function setSearchHidden(
  searchId: string,
  hide: boolean,
  seen: readonly string[],
  adminId: string,
): Promise<ReviewOutcome> {
  return write(async (tx) => {
    const pending = await rowsOf(
      tx,
      sql`SELECT m.tenant_id FROM rival_searches q
        JOIN rival_matchdays m ON m.id = q.matchday_id
        WHERE q.id = ${searchId}::uuid AND EXISTS (
          SELECT 1 FROM rival_search_reports r
          WHERE r.search_id = q.id AND r.reviewed_at IS NULL)`,
    )
    if (!pending[0]) return 'done'
    const [done] = await rowsOf(
      tx,
      sql`SELECT rival_mod_search(${searchId}::uuid, ${hide}::boolean, ${uuidArray(seen)}) AS ok`,
    )
    // Hay denuncias sin revisar que no estaban en la pantalla.
    if (done?.ok !== true) return 'stale'
    await insertAuditLog(tx, {
      tenantId: String(pending[0].tenant_id),
      actorId: adminId,
      actorType: 'system',
      action: hide ? 'rival.search_hidden' : 'rival.search_restored',
      resourceType: 'rival_search',
      resourceId: searchId,
    })
    return 'done'
  })
}
