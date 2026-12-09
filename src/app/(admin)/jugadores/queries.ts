import { sql, type SQL } from 'drizzle-orm'
import type { DbTx } from '@/shared/db/client'
import { normalizePlayerTags, type PlayerTag } from '@/modules/relationships/player-tags'
import {
  PLAYER_PHONE_HINT_COLUMN,
  REMOVED_CONTACT_NAME,
  significantPhoneSql,
  suggestionPhoneSql,
} from '@/modules/relationships/contact-identity'
import { sumBookingChargesByBooking } from '@/app/(admin)/reservas/queries'
import { shownSettlementSql, summarizeBookingCharges } from '@/modules/bookings/booking.charges'
import type { RefundState } from '@/app/(admin)/reservas/deposit-display'
import type { AbonadoStatus } from '@/modules/abonados/abonado.types'
import { DORMANT_AFTER_DAYS, DORMANT_MIN_BOOKINGS } from '@/modules/relationships/dormant'

/**
 * Una persona vista por este complejo (B13). Dos orígenes, una sola lista:
 *
 * - `player`  — tiene cuenta: sale de `player_tenant_relationships ⋈ players`.
 * - `contact` — no tiene cuenta: se deriva de los `abonados` con `player_id`
 *               NULL, agrupados por teléfono. Es el "Diego del fijo de los
 *               lunes", que ocupa una cancha todas las semanas y hasta B13 no
 *               figuraba en ninguna lista de personas.
 */
export type ClientListRow = {
  /** Clave estable de la fila: el playerId si tiene cuenta, si no la del grupo. */
  key: string
  kind: 'player' | 'contact'
  /** NULL en las filas `contact`: todavía no hay cuenta a la cual apuntar. */
  playerId: string | null
  name: string
  email: string | null
  phone: string | null
  bookingsCount: number
  noshowCount: number
  lastBookingAt: string | null
  tags: PlayerTag[]
  /** Turnos fijos vigentes (activos + pausados) de esta persona. */
  fixedCount: number
  /**
   * Solo en filas `contact`: jugador con cuenta de este complejo cuyo teléfono
   * coincide. Es una SUGERENCIA para el staff, nunca una vinculación: el
   * sistema propone, la persona decide (decisión de fase v2 §1).
   */
  suggestedPlayerId: string | null
  suggestedPlayerName: string | null
  /**
   * ISO del inicio de su última reserva que no se cayó (ni cancelada ni
   * vencida), futura incluida. Es la fecha que lee "Última vez hace 5 semanas"
   * en el filtro de los que dejaron de venir.
   */
  lastActiveAt: string | null
}

function likeArg(q: string): string {
  return `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`
}

function playerSearchCond(q: string | undefined): SQL {
  if (!q) return sql``
  const like = likeArg(q)
  return sql`AND (
    (p.first_name || ' ' || p.last_name) ILIKE ${like}
    OR p.email ILIKE ${like}
    OR p.phone ILIKE ${like}
  )`
}

function contactSearchCond(q: string | undefined): SQL {
  if (!q) return sql``
  const like = likeArg(q)
  return sql`AND (a.contact_name ILIKE ${like} OR a.contact_phone ILIKE ${like})`
}

/** Clave de agrupación (últimos 10 dígitos): estricta, agrupa sin confirmación. */
const ABONADO_PHONE = sql.raw(significantPhoneSql('a.contact_phone'))
/** Cola de sugerencia (últimos 8): más laxa, pero siempre la confirma un humano. */
const ABONADO_HINT = sql.raw(suggestionPhoneSql('a.contact_phone'))
/**
 * Del lado de `players` la misma cola sale de una columna materializada y no de
 * la expresión: es el lado BUSCADO del JOIN, y bajo RLS una expresión ahí no
 * puede usar índice. Ver PLAYER_PHONE_HINT_COLUMN y la migración 075.
 */
const PLAYER_HINT = sql.raw(`sp.${PLAYER_PHONE_HINT_COLUMN}`)

/**
 * La lista única de personas del complejo (B13). Reemplaza a
 * `listTenantPlayers`, que solo veía la mitad registrada.
 *
 * Lo que sigue afuera, por decisión de producto y no por olvido: los invitados
 * telefónicos de una reserva suelta (`bookings.guest_name`, cambio #10
 * cancelado) y los deudores de cantina (`canteen_tabs.debtor_name`). Un turno
 * fijo es un vínculo estable con el complejo; un invitado de una noche no.
 *
 * B10 — el `LIMIT 200` heredado truncaba en SILENCIO: la persona 201 no existía
 * para la pantalla y no había nada que lo dijera ni forma de alcanzarla salvo
 * adivinar el nombre en el buscador. Ahora devuelve páginas con el total, así
 * el Pager numera y dice "Mostrando 51–100 de 312" en vez de un simple "hay
 * más". El total sale de `COUNT(*) OVER()` sobre el `UNION ALL` envuelto en un
 * subquery — una sola pasada, sin repetir las CTEs en una segunda query.
 * Offset y no keyset por el mismo motivo que en `/reservas`: el orden mezcla
 * `lastBookingAt` (nullable) con `name`, y un cursor sobre eso son tres campos
 * de desempate para ahorrar un `OFFSET` sobre la lista de clientes de UN
 * complejo.
 */
export const CLIENTES_PAGE_SIZE = 50

export type ClientListPage = {
  rows: ClientListRow[]
  total: number
  /** Cuántas de las personas de esta búsqueda dejaron de venir (todas las páginas). */
  dormantTotal: number
}

/**
 * Reservas que "se cayeron" y no cuentan como venir: las canceladas y las que
 * vencieron esperando la seña. Un `no_show` sí cuenta: reservó.
 */
const KEPT_BOOKING = sql.raw(`NOT IN ('canceled_refunded', 'canceled_no_refund', 'expired')`)

/** Instante → ISO en UTC con formato fijo, que además ordena como texto. */
const isoUtc = (col: string) =>
  sql.raw(`to_char(${col} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`)

/**
 * Corte de "hace más de 4 semanas" contra el reloj de la base (`NOW()`), el
 * mismo que decide el resto de lo físico (`starts_at`).
 */
const DORMANT_CUTOFF = sql`NOW() - make_interval(days => ${DORMANT_AFTER_DAYS}::int)`

/**
 * Fijo que todavía genera turnos. Uno `active` con `ends_on` ya pasado no
 * protege de "Dejaron de venir" aunque nadie lo haya dado de baja (decisión del
 * dueño, 2026-10-22). `ends_on` es inclusivo (slot-generator) y "hoy" es el día
 * ART: CURRENT_DATE es UTC y entre las 21 y la medianoche ya es mañana.
 */
const runningFixed = (alias: string) =>
  sql.raw(
    `${alias}.status = 'active' AND (${alias}.ends_on IS NULL OR ${alias}.ends_on >= (NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date)`,
  )

/**
 * `filters.dormant` — solo las personas que dejaron de venir (decisión del
 * 2026-10-22, docs/decisions/2026-10-22-clientes-que-dejaron-de-venir.md):
 * 3 reservas o más que no se cayeron, la última hace más de 4 semanas, sin
 * turno fijo vigente y, si tiene cuenta, sin bloqueo vigente ni anonimizada.
 * Se calcula acá, al leer: no se guarda en ningún lado. Ordena de la que se
 * fue hace menos a la que se fue hace más, que es la más fácil de recuperar.
 */
export async function listTenantClients(
  tenantId: string,
  filters: { q?: string; dormant?: boolean },
  tx: DbTx,
  page = 0,
): Promise<ClientListPage> {
  const safePage = Number.isFinite(page) && page > 0 ? Math.floor(page) : 0
  const rows = await tx.execute<{
    key: string
    kind: 'player' | 'contact'
    playerId: string | null
    name: string
    email: string | null
    phone: string | null
    bookingsCount: number
    noshowCount: number
    lastBookingAt: string | null
    tags: PlayerTag[] | null
    fixedCount: number
    suggestedPlayerId: string | null
    suggestedPlayerName: string | null
    lastActiveAt: string | null
    dormant: boolean
    total: number
    dormantTotal: number
  }>(sql`
    -- Actividad de cada jugador con cuenta, en UNA pasada sobre las reservas
    -- del complejo. Una reserva es suya por player_id o por ser de un fijo
    -- suyo: al vincular un contacto, sus reservas PASADAS quedan con
    -- player_id NULL (la vinculación solo mueve pendientes y confirmadas), y
    -- sin el COALESCE un fijo de meses que se dio de baja no contaría.
    WITH player_activity AS (
      SELECT COALESCE(b.player_id, fa.player_id) AS player_id,
             COUNT(*)::int AS kept_count,
             MAX(b.starts_at) AS last_active_at
      FROM bookings b
      LEFT JOIN abonados fa ON fa.id = b.abonado_id
      WHERE b.tenant_id = ${tenantId}
        AND b.status ${KEPT_BOOKING}
        AND COALESCE(b.player_id, fa.player_id) IS NOT NULL
      GROUP BY 1
    ),
    registered AS (
      SELECT p.id::text AS key,
             'player'::text AS kind,
             p.id::text AS "playerId",
             (p.first_name || ' ' || p.last_name) AS name,
             p.email, p.phone,
             -- H131 (auditoría de coherencia 2026-09): antes usaba el contador
             -- denormalizado r.bookings_count (solo lo suma ensurePTR, y una
             -- reserva creada por un camino que no lo llama —el propio seed
             -- de esta auditoría incluido— lo desincroniza para siempre). La
             -- ficha (getPlayerStats) ya hacía COUNT(*) en vivo; ahora esta
             -- lista cuenta igual, mismo patrón que "fixedCount" acá abajo y
             -- que "group_bookings" en la rama de personas sin cuenta.
             (SELECT COUNT(*)::int FROM bookings bb
               WHERE bb.tenant_id = r.tenant_id AND bb.player_id = r.player_id) AS "bookingsCount",
             r.noshow_count::int AS "noshowCount",
             r.last_booking_at::date::text AS "lastBookingAt",
             r.tags,
             (SELECT COUNT(*)::int FROM abonados fa
               WHERE fa.tenant_id = r.tenant_id
                 AND fa.player_id = r.player_id
                 AND fa.status <> 'canceled') AS "fixedCount",
             NULL::text AS "suggestedPlayerId",
             NULL::text AS "suggestedPlayerName",
             ${isoUtc('pa.last_active_at')} AS "lastActiveAt",
             COALESCE(
               pa.kept_count >= ${DORMANT_MIN_BOOKINGS}::int
               AND pa.last_active_at < ${DORMANT_CUTOFF}
               AND NOT EXISTS (
                 SELECT 1 FROM abonados af
                 WHERE af.tenant_id = r.tenant_id
                   AND af.player_id = r.player_id
                   AND ${runningFixed('af')}
               )
               -- Escribirle "hace rato que no venís" a alguien bloqueado o
               -- anonimizado no tiene sentido: no son clientes a recuperar.
               AND p.status <> 'anonymized'
               AND NOT (p.status = 'banned' AND (p.ban_until IS NULL OR p.ban_until > NOW()))
               AND NOT EXISTS (
                 SELECT 1 FROM tenant_player_bans tb
                 WHERE tb.tenant_id = r.tenant_id
                   AND tb.player_id = r.player_id
                   AND (tb.banned_until IS NULL OR tb.banned_until > NOW())
               ),
               FALSE
             ) AS dormant
      FROM player_tenant_relationships r
      JOIN players p ON p.id = r.player_id
      LEFT JOIN player_activity pa ON pa.player_id = r.player_id
      WHERE r.tenant_id = ${tenantId}
        ${playerSearchCond(filters.q)}
    ),
    -- Los fijos sin cuenta. La clave de grupo es el teléfono normalizado; si no
    -- llega al mínimo de dígitos cae al id de la fila, para no fusionar en una
    -- sola persona a todos los que tienen el teléfono mal cargado.
    unlinked AS (
      SELECT a.id, a.contact_name, a.contact_phone, a.status, a.ends_on, a.created_at,
             ${ABONADO_HINT} AS hint_phone,
             COALESCE(${ABONADO_PHONE}, 'id:' || a.id::text) AS group_key
      FROM abonados a
      WHERE a.tenant_id = ${tenantId}
        AND a.player_id IS NULL
        -- El fijo dado de baja de una cuenta eliminada ya no es nadie: no se lista.
        AND NOT (a.status = 'canceled' AND a.contact_name = ${REMOVED_CONTACT_NAME})
        ${contactSearchCond(filters.q)}
    ),
    grouped AS (
      SELECT u.group_key,
             MAX(u.hint_phone) AS hint_phone,
             (ARRAY_AGG(u.contact_name ORDER BY u.created_at DESC))[1] AS name,
             (ARRAY_AGG(u.contact_phone ORDER BY u.created_at DESC))[1] AS phone,
             COUNT(*) FILTER (WHERE u.status <> 'canceled')::int AS fixed_count,
             COUNT(*) FILTER (WHERE ${runningFixed('u')})::int AS active_fixed_count
      FROM unlinked u
      GROUP BY u.group_key
    ),
    -- Las reservas que generaron esos fijos: son turnos jugados por la persona
    -- aunque no tenga cuenta, así que cuentan igual que las de un registrado.
    group_bookings AS (
      SELECT u.group_key,
             COUNT(b.id)::int AS bookings_count,
             MAX(b.date)::text AS last_booking_at,
             COUNT(b.id) FILTER (WHERE b.status ${KEPT_BOOKING})::int AS kept_count,
             MAX(b.starts_at) FILTER (WHERE b.status ${KEPT_BOOKING}) AS last_active_at
      FROM unlinked u
      LEFT JOIN bookings b ON b.abonado_id = u.id
      GROUP BY u.group_key
    ),
    contacts AS (
      SELECT g.group_key AS key,
             'contact'::text AS kind,
             NULL::text AS "playerId",
             g.name, NULL::text AS email, g.phone,
             COALESCE(gb.bookings_count, 0) AS "bookingsCount",
             0 AS "noshowCount",
             gb.last_booking_at AS "lastBookingAt",
             NULL::player_tag[] AS tags,
             g.fixed_count AS "fixedCount",
             s.id::text AS "suggestedPlayerId",
             s.name AS "suggestedPlayerName",
             ${isoUtc('gb.last_active_at')} AS "lastActiveAt",
             -- Sin cuenta no hay bloqueo posible: alcanza con el fijo.
             COALESCE(
               gb.kept_count >= ${DORMANT_MIN_BOOKINGS}::int
               AND gb.last_active_at < ${DORMANT_CUTOFF}
               AND g.active_fixed_count = 0,
               FALSE
             ) AS dormant
      FROM grouped g
      LEFT JOIN group_bookings gb ON gb.group_key = g.group_key
      -- Sugerencia: un jugador YA vinculado a este complejo cuyo teléfono
      -- termina igual. Match por la cola CORTA (8 dígitos), que es la que
      -- tolera el 0...15 con que medio país escribe su celular — puede
      -- hacerlo porque no vincula nada sola, solo preselecciona.
      -- LATERAL + LIMIT 1 porque dos cuentas pueden compartir teléfono
      -- (familia, mismo celular) y una sugerencia ambigua es peor que
      -- ninguna: se ofrece la más reciente y el staff confirma.
      LEFT JOIN LATERAL (
        SELECT sp.id, (sp.first_name || ' ' || sp.last_name) AS name
        FROM player_tenant_relationships sr
        JOIN players sp ON sp.id = sr.player_id
        WHERE sr.tenant_id = ${tenantId}
          AND g.hint_phone IS NOT NULL
          AND ${PLAYER_HINT} = g.hint_phone
        ORDER BY sr.last_booking_at DESC NULLS LAST
        LIMIT 1
      ) s ON TRUE
    ),
    combined AS (
      SELECT * FROM registered
      UNION ALL
      SELECT * FROM contacts
    )
    -- El total sale de esta MISMA pasada (COUNT(*) OVER(), sin PARTITION BY:
    -- cuenta el resultado entero del combined, antes del LIMIT) — no una
    -- segunda query que repita las CTEs de arriba. El de los que dejaron de
    -- venir, igual: con el filtro puesto coincide con el total.
    SELECT *,
           COUNT(*) OVER()::int AS total,
           (COUNT(*) FILTER (WHERE dormant) OVER())::int AS "dormantTotal"
    FROM combined
    ${filters.dormant ? sql`WHERE dormant` : sql``}
    -- "key" como último desempate: sin él, dos personas con el mismo
    -- lastBookingAt Y el mismo nombre no tenían orden estable entre páginas
    -- (podían intercambiarse o repetirse de una página a la siguiente).
    ORDER BY ${filters.dormant ? sql`"lastActiveAt" DESC` : sql`"lastBookingAt" DESC NULLS LAST`},
             name ASC, key ASC
    LIMIT ${CLIENTES_PAGE_SIZE} OFFSET ${safePage * CLIENTES_PAGE_SIZE}
  `)

  const list = [...rows]
  return {
    rows: list.map(({ total: _total, dormantTotal: _dormantTotal, dormant: _dormant, ...r }) => ({
      ...r,
      tags: normalizePlayerTags(r.tags ?? []),
    })),
    total: list[0]?.total ?? 0,
    dormantTotal: list[0]?.dormantTotal ?? 0,
  }
}

export type LinkCandidate = {
  playerId: string
  name: string
  phone: string | null
}

/**
 * Candidatos para vincular con una persona sin cuenta (B13).
 *
 * Solo jugadores YA vinculados a este complejo: buscar sobre `players` (que es
 * global, cross-tenant) dejaría a cualquier encargado tantear nombres del
 * sistema entero desde un buscador. `player_tenant_relationships` es el límite
 * correcto y es el mismo que ya aplica la lista.
 *
 * Se busca on-demand en vez de mandar los candidatos con la lista: la página
 * puede tener 200 personas y no tiene sentido serializar sus nombres en cada
 * fila de contacto por si alguien abre el diálogo.
 */
export async function searchLinkCandidates(
  tenantId: string,
  q: string,
  tx: DbTx,
): Promise<LinkCandidate[]> {
  const like = likeArg(q)
  const rows = await tx.execute<LinkCandidate>(sql`
    SELECT p.id::text AS "playerId",
           (p.first_name || ' ' || p.last_name) AS name,
           p.phone
    FROM player_tenant_relationships r
    JOIN players p ON p.id = r.player_id
    WHERE r.tenant_id = ${tenantId}
      AND (
        (p.first_name || ' ' || p.last_name) ILIKE ${like}
        OR p.phone ILIKE ${like}
        OR p.email ILIKE ${like}
      )
    ORDER BY r.last_booking_at DESC NULLS LAST, name ASC
    LIMIT 8
  `)
  return [...rows]
}

export type PlayerProfile = {
  playerId: string
  name: string
  email: string
  phone: string | null
  status: string
  firstSeenAt: string | null
  lastBookingAt: string | null
  tags: PlayerTag[]
}

export async function getPlayerProfile(
  tenantId: string,
  playerId: string,
  tx: DbTx,
): Promise<PlayerProfile | null> {
  const rows = await tx.execute(sql`
    SELECT p.id AS "playerId",
           (p.first_name || ' ' || p.last_name) AS name,
           p.email, p.phone,
           r.status,
           r.first_seen_at::text AS "firstSeenAt",
           r.last_booking_at::text AS "lastBookingAt",
           r.tags
    FROM player_tenant_relationships r
    JOIN players p ON p.id = r.player_id
    WHERE r.tenant_id = ${tenantId} AND r.player_id = ${playerId}
    LIMIT 1
  `)
  const row = (rows as unknown as PlayerProfile[])[0]
  if (!row) return null
  // Normalizar acá y no en la vista: el orden canónico es el de presentación, y
  // una fila vieja podría traer las etiquetas en cualquier orden.
  return { ...row, tags: normalizePlayerTags(row.tags ?? []) }
}

export type PlayerFixedSlotRow = {
  id: string
  courtName: string
  dayOfWeek: number
  timeStart: string
  timeEnd: string
  status: AbonadoStatus
  contactName: string
  /**
   * H135 (auditoría de coherencia 2026-09): la ficha lo usa como respaldo
   * cuando `players.phone` está vacío — mismo dato que ya carga el turno
   * fijo, así el staff no tiene que ir a buscarlo a otra pestaña.
   */
  contactPhone: string | null
}

/**
 * Turnos fijos a nombre de este jugador en este complejo (B13). La ficha los
 * muestra para que "desvincular" no sea un botón a ciegas: antes de despegar a
 * la persona de sus fijos, el staff ve exactamente cuáles son.
 */
export async function getPlayerFixedSlots(
  tenantId: string,
  playerId: string,
  tx: DbTx,
): Promise<PlayerFixedSlotRow[]> {
  const rows = await tx.execute<PlayerFixedSlotRow>(sql`
    SELECT a.id::text AS id,
           c.name AS "courtName",
           a.day_of_week AS "dayOfWeek",
           a.time_start::text AS "timeStart",
           a.time_end::text AS "timeEnd",
           a.status,
           a.contact_name AS "contactName",
           a.contact_phone AS "contactPhone"
    FROM abonados a
    JOIN courts c ON c.id = a.court_id
    WHERE a.tenant_id = ${tenantId} AND a.player_id = ${playerId}
    ORDER BY a.day_of_week, a.time_start
  `)
  return [...rows]
}

export type PlayerStats = {
  total: number
  completed: number
  noShow: number
  canceled: number
  /** Tasa de no-show sobre turnos jugados (completed + no_show), 0–100. */
  noShowRate: number
}

export async function getPlayerStats(
  tenantId: string,
  playerId: string,
  tx: DbTx,
): Promise<PlayerStats> {
  const rows = await tx.execute(sql`
    SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE status = 'completed')::int AS completed,
      COUNT(*) FILTER (WHERE status = 'no_show')::int AS no_show,
      COUNT(*) FILTER (WHERE status IN ('canceled_refunded','canceled_no_refund'))::int AS canceled
    FROM bookings
    WHERE tenant_id = ${tenantId} AND player_id = ${playerId}
  `)
  const r = (
    rows as unknown as Array<{
      total: number
      completed: number
      no_show: number
      canceled: number
    }>
  )[0]
  const total = r?.total ?? 0
  const completed = r?.completed ?? 0
  const noShow = r?.no_show ?? 0
  const canceled = r?.canceled ?? 0
  const played = completed + noShow
  const noShowRate = played > 0 ? Math.round((noShow / played) * 100) : 0
  return { total, completed, noShow, canceled, noShowRate }
}

export type PlayerBookingRow = {
  id: string
  date: string
  timeStart: string
  timeEnd: string
  status: string
  type: string
  priceSnapshot: number
  courtName: string
  depositAmount: number
  depositStatus: string
  /** Qué dice `payments` sobre la devolución — ver deposit-display.ts. */
  refundState: RefundState
  /** Saldo pendiente y total cobrado en centavos — derivados abajo con `summarizeBookingCharges`. */
  pending: number
  totalPaid: number
  /** Dado por perdido (2026-11-07): sin saldo, pero no se cobró entero. */
  writtenOff: number
}

/** Historial de reservas por página en la ficha del jugador. */
export const PLAYER_HISTORY_PAGE_SIZE = 20

/**
 * H128 (auditoría de coherencia 2026-09): el historial mostraba precio +
 * estado del sistema, sin decir si esa plata está cobrada, pendiente o
 * devuelta (regla del dueño #4, brief §8: "la app muestra el estado de la
 * PLATA, no el del sistema"). `depositAmount`/`depositStatus`/`refundState`
 * salen del mismo patrón que `getBookingDetail`/`listTenantBookings`
 * (reservas/queries.ts); `pending`/`totalPaid` se derivan igual que ahí, con
 * `sumBookingChargesByBooking` + `summarizeBookingCharges`, para no
 * reimplementar el cálculo de cobros de mostrador.
 */
export async function getPlayerBookingHistory(
  tenantId: string,
  playerId: string,
  tx: DbTx,
  limit = PLAYER_HISTORY_PAGE_SIZE,
  offset = 0,
): Promise<PlayerBookingRow[]> {
  const rows = await tx.execute(sql`
    SELECT b.id, b.date::text AS date,
           b.time_start::text AS "timeStart", b.time_end::text AS "timeEnd",
           b.status, b.type, b.price_snapshot AS "priceSnapshot",
           b.deposit_amount AS "depositAmount", b.deposit_status AS "depositStatus",
           (
             SELECT CASE
                      WHEN COUNT(*) = 0 THEN 'none'
                      WHEN bool_or(pr.status = 'pending') THEN 'pending'
                      ELSE 'settled'
                    END
             FROM payments pr
             WHERE pr.booking_id = b.id AND pr.type = 'refund'
               AND pr.status IN ('approved', 'pending')
           ) AS "refundState",
           bs.id AS "settlementId",
           c.name AS "courtName"
    FROM bookings b
    JOIN courts c ON c.id = b.court_id
    LEFT JOIN booking_settlements bs
      ON bs.id = b.settlement_id AND bs.tenant_id = b.tenant_id
      AND ${shownSettlementSql(sql`bs.voided_at`, sql`b.status`)}
    WHERE b.tenant_id = ${tenantId} AND b.player_id = ${playerId}
    -- "b.id" como desempate: dos turnos del mismo día y hora no deberían
    -- existir, pero el orden tiene que ser determinista igual — si no, una
    -- fila puede saltar de página al pasar de la 1 a la 2.
    ORDER BY b.date DESC, b.starts_at DESC, b.id DESC
    LIMIT ${limit} OFFSET ${offset}
  `)
  const list = rows as unknown as Array<
    Omit<PlayerBookingRow, 'pending' | 'totalPaid' | 'writtenOff'> & {
      settlementId: string | null
    }
  >
  const charges = await sumBookingChargesByBooking(
    tenantId,
    list.map((r) => r.id),
    tx,
  )
  return list.map((r) => {
    const money = summarizeBookingCharges({
      priceSnapshot: r.priceSnapshot,
      depositAmount: r.depositAmount,
      depositStatus: r.depositStatus,
      chargesTotal: charges.get(r.id)?.total ?? 0,
      writtenOff: charges.get(r.id)?.writtenOff ?? 0,
      settlementId: r.settlementId,
    })
    const { settlementId: _settlementId, ...row } = r
    return {
      ...row,
      pending: money.pending,
      totalPaid: money.totalPaid,
      writtenOff: money.writtenOff,
    }
  })
}

/**
 * Cuántas reservas tiene el historial de esta persona: el total del paginador
 * de la ficha. Mismo WHERE que `getPlayerBookingHistory`, en un COUNT aparte
 * — acá no hay un UNION de CTEs que valga la pena no repetir (es una sola
 * tabla con dos condiciones), mismo patrón que `countCashFlows`.
 */
export async function countPlayerBookingHistory(
  tenantId: string,
  playerId: string,
  tx: DbTx,
): Promise<number> {
  const rows = await tx.execute<{ n: number }>(sql`
    SELECT COUNT(*)::int AS n
    FROM bookings
    WHERE tenant_id = ${tenantId} AND player_id = ${playerId}
  `)
  return [...rows][0]?.n ?? 0
}
