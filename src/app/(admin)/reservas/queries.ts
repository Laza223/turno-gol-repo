import { and, eq, sql, type SQL } from 'drizzle-orm'
import { activeCashFlowSql } from '@/modules/cashflow/cashflow.service'
import type { DbTx } from '@/shared/db/client'
import { abonados, bookings, bookingSettlements, players } from '@/shared/db/schema'
import type {
  AbonadoBillingMode,
  SettlementKind,
  SettlementPaymentOrigin,
} from '@/modules/settlements/settlement.types'
import {
  DEPOSIT_CASHFLOW_DESCRIPTION_PREFIX,
  depositCashFlowDescription,
  summarizeBookingCharges,
  shownSettlementSql,
  writtenOffCentsSql,
} from '@/modules/bookings/booking.charges'
import type {
  BookingStatus,
  BookingType,
  DepositStatus,
  PaymentMethodValue,
} from '@/modules/bookings/booking.types'
import { openMatchCallsByBooking } from '@/modules/match-calls/match-call.service'
import type { GridBooking } from '@/lib/booking/grid-cells'
import {
  DEFAULT_STREET_MONEY_WINDOW,
  streetMoneyCutoffDate,
} from '@/modules/cashflow/street-money-window'
import { DEFAULT_CANCELLATION_HOURS_BEFORE } from '@/shared/constants'
import type { RefundState } from './deposit-display'

export type ReservaListRow = {
  id: string
  date: string
  timeStart: string
  timeEnd: string
  status: string
  type: string
  courtName: string
  playerName: string | null
  guestName: string | null
  priceSnapshot: number
  depositAmount: number
  depositStatus: string
  /**
   * Qué dice `payments` sobre la devolución de esta reserva. NO es columna de
   * `bookings`: `deposit_status` se congela apenas la reserva pasa a un estado
   * terminal (el trigger de la migr. 070 rechaza el UPDATE), así que
   * `refunded` ahí significa "corresponde devolución", no "ya se devolvió".
   * Solo para MOSTRAR — ver `deposit-display.ts`. Opcional por el mismo motivo
   * que `endsAt`: no rompe consumidores/stories que arman la fila a mano.
   */
  refundState?: RefundState
  paymentMethod: string | null
  /**
   * Instante físico absoluto del FIN del turno (TIMESTAMPTZ, migraciones
   * 040/041) — fuente de verdad del guard "turno ya jugado" en el preview de
   * reembolso (BookingActions/QuickActions, clase de B3): backend
   * (`decideAdminRefund`) nunca reembolsa un turno terminado, ni para
   * 'complejo'. Opcional/nullable a propósito: la query siempre lo trae
   * (columna NOT NULL post-backfill), pero no rompe consumidores/stories que
   * arman un `ReservaListRow` a mano sin este campo.
   */
  endsAt?: string | null
  /**
   * Instante físico absoluto del INICIO del turno (TIMESTAMPTZ, migraciones
   * 040/041) — fuente de verdad para que QuickActions calcule si ESTA reserva
   * está dentro o fuera del plazo de cancelación (mismo criterio que
   * BookingActions.tsx/`ReservaDetail.startsAt`, cluster F bug 2). Opcional
   * por el mismo motivo que `endsAt`.
   */
  startsAt?: string | null
  /**
   * Saldo pendiente y total cobrado, en centavos. NO son columnas del SELECT:
   * los DERIVA la page con `summarizeBookingCharges` a partir de
   * `sumBookingChargesByBooking`. Ya no son insumo exclusivo de "Por cobrar"
   * (`isPendingCharge` en slot-visual.ts hoy solo dispara para `completed` —
   * un `no_show` nunca queda por cobrar, veto "No-show NO es deuda").
   * Opcionales por el mismo motivo que `startsAt`/`endsAt`: sin ellos el badge
   * degrada al comportamiento previo en vez de inventar un "Por cobrar" que no
   * puede justificar.
   */
  pending?: number | null
  totalPaid?: number | null
  /** Lo dado por perdido del turno ("Dar por perdido"); ya está restado de `pending`. */
  writtenOff?: number | null
  /**
   * `COALESCE(guest_name teléfono, jugador teléfono)`, texto plano (ninguno
   * cifrado) — mismo par de columnas que ya usa `searchCond` para buscar por
   * teléfono. Solo para MOSTRAR en la fila de la Agenda.
   */
  phone?: string | null
  abonadoId?: string | null
  abonadoBillingMode?: AbonadoBillingMode | null
  settlementId?: string | null
  settlementKind?: SettlementKind | null
  settlementOrigin?: SettlementPaymentOrigin | null
  settlementAmount?: number | null
}

/**
 * Rango de la Agenda, por INSTANTE FÍSICO (`ends_at`), no por día operativo:
 * un turno que arrancó y todavía se está jugando es "próximo" (se sigue
 * viendo hasta que termina), y uno que ya terminó hoy es "pasado" aunque sea
 * el mismo día operativo que "hoy" — la pregunta que resuelve la Agenda es
 * "¿qué viene?"/"¿qué pasó?", no "¿qué día es?". Reemplaza al viejo scope de
 * tres pestañas por día calendario (`hoy`/`proximas`/`historial`, Fase 4).
 */
export type ReservaScope = 'proximos' | 'pasados'

export type ReservaListFilters = {
  scope: ReservaScope
  /** Instante físico "ahora" — parámetro (no `Date.now()` adentro) para poder testear el corte sin depender del reloj real. */
  now: Date
  /** booking_status puntual, o 'canceladas' que agrupa ambos enums canceled_* + expired. */
  status?: string
  /** Búsqueda por nombre del cliente, teléfono o prefijo del número de reserva (UUID). */
  q?: string
  /** H110 — filtra por cancha (courts.id). La page valida contra las canchas reales del tenant antes de llegar acá. */
  courtId?: string
}

function scopeCond(scope: ReservaScope, now: Date): SQL {
  // ISO string, no el `Date` pelado: `tx.execute(sql\`\`)` bypassea el mapeo de
  // tipos de Drizzle (mismo gotcha que la LECTURA de timestamptz, al revés) —
  // un `Date` como parámetro revienta con "argument must be of type string...
  // Received an instance of Date". El resto del archivo (`streetMoneyCutoffDate`)
  // ya pasa string por el mismo motivo.
  const iso = now.toISOString()
  if (scope === 'proximos') return sql`AND b.ends_at > ${iso}::timestamptz`
  return sql`AND b.ends_at <= ${iso}::timestamptz`
}

/**
 * `''` ("Todos") deja AFUERA cancelados y expirados: una cancelada mezclada
 * entre los próximos se lee como un turno tomado. 'canceladas' es el único
 * filtro que los muestra, y agrupa los dos enums `canceled_*` MÁS `expired`
 * (mismo destino de producto: la reserva no se jugó).
 */
function statusCond(status: string | undefined): SQL {
  if (!status) {
    return sql`AND b.status NOT IN ('canceled_refunded', 'canceled_no_refund', 'expired')`
  }
  if (status === 'canceladas') {
    return sql`AND b.status IN ('canceled_refunded', 'canceled_no_refund', 'expired')`
  }
  return sql`AND b.status = ${status}::booking_status`
}

/** H110 — el valor ya viene validado contra las canchas reales del tenant (page.tsx), no confiamos en el UUID crudo de la URL más que en eso. */
function courtCond(courtId: string | undefined): SQL {
  if (!courtId) return sql``
  return sql`AND b.court_id = ${courtId}::uuid`
}

function searchCond(q: string | undefined): SQL {
  if (!q) return sql``
  // Escapamos los metacaracteres de LIKE para que "100%" o "_" busquen literal.
  const escaped = q.replace(/[\\%_]/g, (m) => `\\${m}`)
  const nameLike = `%${escaped}%`
  const idPrefix = `${escaped}%`
  // Búsqueda por teléfono (lo que llega del WhatsApp es el número): con 6+
  // dígitos, sacando espacios/guiones/+/paréntesis, comparamos contra los
  // dígitos de guest_phone/players.phone (texto plano, ninguno cifrado). Menos
  // de 6 no distingue nada y solo ensuciaría la búsqueda por nombre.
  const digits = escaped.replace(/[\s\-+()]/g, '')
  const phoneCond =
    digits.length >= 6
      ? sql`OR regexp_replace(b.guest_phone, '\\D', '', 'g') LIKE '%' || ${digits} || '%'
            OR regexp_replace(p.phone, '\\D', '', 'g') LIKE '%' || ${digits} || '%'`
      : sql``
  return sql`AND (
    b.guest_name ILIKE ${nameLike}
    OR (p.first_name || ' ' || p.last_name) ILIKE ${nameLike}
    OR b.id::text ILIKE ${idPrefix}
    ${phoneCond}
  )`
}

/** Columnas del SELECT de una fila de reserva. */
function bookingSelectColumns(): SQL {
  return sql`b.id, b.date::text AS date, b.time_start::text AS "timeStart", b.time_end::text AS "timeEnd",
           b.status, b.type, b.price_snapshot AS "priceSnapshot",
           b.deposit_amount AS "depositAmount", b.deposit_status AS "depositStatus",
           (
             -- COUNT(*) primero y no un COALESCE afuera: un subselect con
             -- agregado SIEMPRE devuelve una fila, y bool_or sobre el conjunto
             -- vacío da NULL, que caía en el ELSE y marcaba como devuelta una
             -- reserva sin ninguna devolución.
             SELECT CASE
                      WHEN COUNT(*) = 0 THEN 'none'
                      WHEN bool_or(pr.status = 'pending') THEN 'pending'
                      ELSE 'settled'
                    END
             FROM payments pr
             WHERE pr.booking_id = b.id AND pr.type = 'refund'
               AND pr.status IN ('approved', 'pending')
           ) AS "refundState",
           b.payment_method AS "paymentMethod", b.starts_at AS "startsAt", b.ends_at AS "endsAt",
           c.name AS "courtName",
           CASE WHEN p.id IS NULL THEN NULL ELSE (p.first_name || ' ' || p.last_name) END AS "playerName",
           b.guest_name AS "guestName",
           -- Teléfono para la fila de la Agenda (mismas dos columnas que ya
           -- usa searchCond para buscar por teléfono).
           COALESCE(b.guest_phone, p.phone) AS phone,
           b.abonado_id AS "abonadoId",
           a.billing_mode AS "abonadoBillingMode",
           -- El id sale del JOIN y no de bookings: ver shownSettlementSql.
           bs.id AS "settlementId",
           bs.kind AS "settlementKind",
           bs.payment_origin AS "settlementOrigin",
           bs.amount AS "settlementAmount"`
}

/** Cuántas reservas entran en una página de la lista. */
export const RESERVAS_PAGE_SIZE = 50

export type ReservaListPage = {
  rows: ReservaListRow[]
  /** Hay al menos una fila más después de esta página. */
  hasMore: boolean
}

/**
 * Una página de la Agenda (lista de reservas).
 *
 * B10 — antes esto era un `LIMIT 200` pelado, y el defecto no era el techo sino
 * el SILENCIO: `countTenantBookingsByStatus` cuenta sin techo, así que la
 * píldora podía decir "Completadas (740)" mientras la lista mostraba 200, sin
 * nada en pantalla que dijera que faltaban 540 ni forma de llegar a ellas. En
 * el scope `pasados`, que crece para siempre, eso es la vista normal de
 * cualquier complejo con unos meses de uso.
 *
 * Paginación por OFFSET y no keyset, a sabiendas: el orden cambia según el
 * scope (dos `ORDER BY` distintos), y un cursor por scope serían dos
 * codificadores de cursor con dos oportunidades de perder una fila en un
 * empate. Sobre el historial de UN complejo el offset no es un problema de
 * performance, y "página 3" es además el modelo mental correcto para revisar
 * lo pasado. El costo real del offset —que una reserva creada entre dos páginas
 * corra el borde— es intrascendente en una lista que se scrollea, no se procesa.
 *
 * `LIMIT n+1` en vez de un `COUNT` extra: alcanza para saber si hay otra página
 * y no paga una segunda pasada por la tabla.
 */
export async function listTenantBookings(
  tenantId: string,
  filters: ReservaListFilters,
  tx: DbTx,
  page = 0,
): Promise<ReservaListPage> {
  // b.starts_at (no b.time_start): en un complejo `closes_next_day` el turno de
  // 00:00 se guarda con la hora de pared más chica pero es FÍSICAMENTE
  // posterior al de las 23:00 de la misma cancha; `starts_at` es el instante
  // real. Próximos: lo más cercano primero (lo que se juega ahora, primero de
  // todos). Pasados: lo más reciente primero. `c.created_at` y `b.id` desempatan:
  // dos turnos a la misma hora en canchas distintas, o una reserva cancelada y
  // la que reocupó su lugar, comparten `starts_at`, y sin un orden total el
  // OFFSET puede repetir una fila entre dos páginas y saltear otra.
  const orderBy =
    filters.scope === 'proximos'
      ? sql`ORDER BY b.starts_at ASC, c.created_at ASC, b.id ASC`
      : sql`ORDER BY b.starts_at DESC, c.created_at ASC, b.id ASC`
  const safePage = Number.isFinite(page) && page > 0 ? Math.floor(page) : 0
  const rows = await tx.execute(sql`
    SELECT ${bookingSelectColumns()}
    FROM bookings b
    JOIN courts c ON c.id = b.court_id
    LEFT JOIN players p ON p.id = b.player_id
    LEFT JOIN abonados a ON a.id = b.abonado_id AND a.tenant_id = b.tenant_id
    LEFT JOIN booking_settlements bs
      ON bs.id = b.settlement_id AND bs.tenant_id = b.tenant_id
      AND ${shownSettlementSql(sql`bs.voided_at`, sql`b.status`)}
    WHERE b.tenant_id = ${tenantId}
      ${scopeCond(filters.scope, filters.now)}
      ${statusCond(filters.status)}
      ${searchCond(filters.q)}
      ${courtCond(filters.courtId)}
    ${orderBy}
    LIMIT ${RESERVAS_PAGE_SIZE + 1} OFFSET ${safePage * RESERVAS_PAGE_SIZE}
  `)
  const list = rows as unknown as ReservaListRow[]
  const hasMore = list.length > RESERVAS_PAGE_SIZE
  return { rows: hasMore ? list.slice(0, RESERVAS_PAGE_SIZE) : list, hasMore }
}

/**
 * Contadores por estado para el scope/búsqueda actuales, SIN aplicar el filtro
 * de estado: los chips muestran "Ausentes (12)" aunque estés parado en
 * "Cancelados" — si no, los números desaparecerían al filtrar. Sin techo por
 * `canceled_*`/`expired`: el chip "Cancelados" los necesita, y "Todos" los
 * resta en `countFor` (reservas-filters.ts), no acá.
 */
export async function countTenantBookingsByStatus(
  tenantId: string,
  filters: Omit<ReservaListFilters, 'status'>,
  tx: DbTx,
): Promise<Record<string, number>> {
  const rows = await tx.execute(sql`
    SELECT
      -- H075: un bloqueo manual (type='block') va a su propio balde 'block' en
      -- vez de mezclarse con el status real ('confirmed' casi siempre) — si no,
      -- un chip de estado contaba mantenimiento como si fuera un cliente.
      CASE WHEN b.type = 'block' THEN 'block' ELSE b.status::text END AS status,
      count(*)::int AS count
    FROM bookings b
    LEFT JOIN players p ON p.id = b.player_id
    WHERE b.tenant_id = ${tenantId}
      ${scopeCond(filters.scope, filters.now)}
      ${searchCond(filters.q)}
      ${courtCond(filters.courtId)}
    GROUP BY 1
  `)
  const counts: Record<string, number> = {}
  for (const r of rows as unknown as Array<{ status: string; count: number }>) {
    counts[r.status] = r.count
  }
  return counts
}

export type ReservaDetail = ReservaListRow & {
  /** Jugadores de la cancha (formato x 2): el contador de jugadores del cobro. */
  courtCapacity?: number
  notesPlayer: string | null
  notesInternal: string | null
  playerPhone: string | null
  guestPhone: string | null
  canceledReason: string | null
  /** Horas de anticipación de la política de cancelación del complejo (Tarea #3). */
  cancellationPolicyHours: number
  lateCancelHours?: number
  /** Tarea #4 — id del abonado si el turno es de tipo fixed (NULL en otro caso). */
  abonadoId: string | null
  /**
   * Instante físico absoluto (TIMESTAMPTZ, migraciones 040/041) — fuente de
   * verdad para el preview de plazo de cancelación en BookingActions (R3-1),
   * evita el cálculo manual con offset fijo -3 que erraba en turnos de
   * madrugada de complejos closes_next_day. Opcional/nullable a propósito:
   * `getBookingDetail` siempre lo trae (columna NOT NULL post-backfill), pero
   * BookingActions cae al cálculo manual si por algún motivo llegara ausente
   * (y así no rompe consumidores/stories que arman un `ReservaDetail` a mano
   * sin este campo).
   */
  startsAt?: string | null
  /**
   * Última modificación del turno (TIMESTAMPTZ). Para un turno en `no_show` es
   * el instante en que se marcó la ausencia: BookingActions lo usa para saber
   * si la ventana de corrección de 24h (RI #1) sigue abierta y mostrar u
   * ocultar "Deshacer ausente". Opcional por el mismo motivo que `startsAt`:
   * consumidores/stories que arman un `ReservaDetail` a mano no lo tienen.
   */
  updatedAt?: string | null
}

export async function getBookingDetail(
  tenantId: string,
  bookingId: string,
  tx: DbTx,
): Promise<ReservaDetail | null> {
  const rows = await tx.execute(sql`
    SELECT b.id, b.date::text AS date, b.time_start::text AS "timeStart", b.time_end::text AS "timeEnd",
           b.status, b.type, b.price_snapshot AS "priceSnapshot",
           b.deposit_amount AS "depositAmount", b.deposit_status AS "depositStatus",
           (
             -- COUNT(*) primero y no un COALESCE afuera: un subselect con
             -- agregado SIEMPRE devuelve una fila, y bool_or sobre el conjunto
             -- vacío da NULL, que caía en el ELSE y marcaba como devuelta una
             -- reserva sin ninguna devolución.
             SELECT CASE
                      WHEN COUNT(*) = 0 THEN 'none'
                      WHEN bool_or(pr.status = 'pending') THEN 'pending'
                      ELSE 'settled'
                    END
             FROM payments pr
             WHERE pr.booking_id = b.id AND pr.type = 'refund'
               AND pr.status IN ('approved', 'pending')
           ) AS "refundState",
           b.payment_method AS "paymentMethod", b.notes_player AS "notesPlayer",
           b.notes_internal AS "notesInternal", b.guest_name AS "guestName", b.guest_phone AS "guestPhone",
           b.canceled_reason AS "canceledReason",
           COALESCE((t.settings->'cancellation_policy'->>'hours_before')::int, ${DEFAULT_CANCELLATION_HOURS_BEFORE}::int) AS "cancellationPolicyHours",
           COALESCE((t.settings->>'late_cancel_hours')::int, 0) AS "lateCancelHours",
           b.abonado_id AS "abonadoId",
           a.billing_mode AS "abonadoBillingMode",
           bs.id AS "settlementId",
           bs.kind AS "settlementKind",
           bs.payment_origin AS "settlementOrigin",
           bs.amount AS "settlementAmount",
           b.starts_at AS "startsAt", b.ends_at AS "endsAt", b.updated_at AS "updatedAt",
           c.name AS "courtName",
           c.capacity AS "courtCapacity",
           CASE WHEN p.id IS NULL THEN NULL ELSE (p.first_name || ' ' || p.last_name) END AS "playerName",
           p.phone AS "playerPhone"
    FROM bookings b
    JOIN courts c ON c.id = b.court_id
    JOIN tenants t ON t.id = b.tenant_id
    LEFT JOIN players p ON p.id = b.player_id
    LEFT JOIN abonados a ON a.id = b.abonado_id AND a.tenant_id = b.tenant_id
    LEFT JOIN booking_settlements bs
      ON bs.id = b.settlement_id AND bs.tenant_id = b.tenant_id
      AND ${shownSettlementSql(sql`bs.voided_at`, sql`b.status`)}
    WHERE b.tenant_id = ${tenantId} AND b.id = ${bookingId}
    LIMIT 1
  `)
  const list = rows as unknown as ReservaDetail[]
  return list[0] ?? null
}

export type BookingChargeRow = {
  id: string
  amount: number
  method: string
  description: string
  occurredAt: string
  /** Migr. 092. Equipo (1/2) al que se atribuyó este cobro; null/ausente sin atribuir. */
  bookingTeam?: 1 | 2 | null
  /** Migr. 125. Cuántos jugadores pagó este cobro; null/ausente si no fue por jugador. */
  bookingPlayerCount?: number | null
}

export type BookingCharges = {
  charges: BookingChargeRow[]
  /** Suma de los cobros de mostrador (cash_flows income) del turno, en centavos. */
  chargesTotal: number
  /** Lo dado por perdido del turno (`booking_write_offs`), 0 si no hay. */
  writtenOff: number
}

/**
 * Tarea #8 — cobros de mostrador del turno: cash_flows income vinculados al
 * booking_id. NO incluye la seña (que se trackea aparte en deposit_amount), así
 * el resumen suma seña + cobros sin doble-contar.
 *
 * ENS-21: desde que `handleApproved` (payment.service.ts) inserta un cash_flow
 * automático para la seña confirmada por MP (mismo category='booking' que un
 * cobro de mostrador, para que el reporte de caja la vea), esa fila EXISTE en
 * `cash_flows` con `booking_id` seteado — sin excluirla acá se sumaría de
 * nuevo sobre `depositCounted` (que ya la cuenta vía deposit_status) y además
 * aparecería duplicada en la lista de "cobros" de la UI. Se excluye por match
 * exacto de `description` (depositCashFlowDescription, booking.charges.ts).
 *
 * `category = 'booking'` (Fase 3): hoy es redundante — todo `createCashFlow`
 * con `bookingId` pasa esa categoría. Es el guard para la venta de cantina
 * asociada a un turno, que entra como `product_sale` con el mismo `booking_id`:
 * sin este filtro, comprarse una gaseosa bajaría el saldo pendiente del turno.
 * `sumBookingChargesByBooking` (grilla) usa el mismo predicado a propósito —
 * si uno cambia, cambian los dos o el saldo de la grilla miente respecto del
 * detalle.
 */
export async function getBookingCharges(
  tenantId: string,
  bookingId: string,
  tx: DbTx,
): Promise<BookingCharges> {
  const rows = await tx.execute(sql`
    SELECT id, amount, method, description, occurred_at::text AS "occurredAt",
           booking_team AS "bookingTeam", booking_player_count AS "bookingPlayerCount"
    FROM cash_flows
    WHERE tenant_id = ${tenantId} AND booking_id = ${bookingId} AND type = 'income'
      AND category = 'booking'
      AND description <> ${depositCashFlowDescription(bookingId)}
      -- Un cobro anulado y su anulación no son renglones (el par suma 0, migr. 125).
      AND ${activeCashFlowSql('cash_flows')}
    ORDER BY occurred_at ASC
  `)
  const charges = rows as unknown as BookingChargeRow[]
  const chargesTotal = charges.reduce((sum, c) => sum + c.amount, 0)
  const lostRows = await tx.execute(sql`
    SELECT ${writtenOffCentsSql(sql`${bookingId}::uuid`)}::int AS "writtenOff"
  `)
  const writtenOff = (lostRows as unknown as Array<{ writtenOff: number }>)[0]?.writtenOff ?? 0
  return { charges, chargesTotal, writtenOff }
}

/**
 * La versión batch de `getBookingCharges` para la grilla: cobros de mostrador
 * de MUCHOS turnos en una sola query.
 *
 * La grilla necesita el saldo de cada turno del día para decidir cuáles quedaron
 * sin cobrar ("Por cobrar", Fase 3). Llamar `getBookingCharges` por celda sería
 * un N+1 sobre la vista donde el admin vive 8h/día.
 *
 * El predicado es el MISMO que el de `getBookingCharges` (income + category
 * 'booking' + excluir la fila de la seña) — si divergen, el saldo que pinta la
 * grilla deja de coincidir con el que muestra el detalle del turno.
 *
 * Devuelve un Map en centavos con el total y lo atribuido a cada equipo
 * (`booking_team`, decisión del dueño 2026-09-25) y lo dado por perdido. Un
 * booking sin cobros NI perdido no aparece; uno perdido con $0 cobrado SÍ (por
 * eso parte de `wanted` con LEFT JOIN a cash_flows, no al revés): sin eso su
 * `writtenOff` se perdía y el turno volvía a verse en rojo.
 */
export type BookingChargesSum = { total: number; team1: number; team2: number; writtenOff: number }

export async function sumBookingChargesByBooking(
  tenantId: string,
  bookingIds: string[],
  tx: DbTx,
): Promise<Map<string, BookingChargesSum>> {
  if (bookingIds.length === 0) return new Map()
  // La descripción de la seña se excluye pasándola como PARÁMETRO por booking,
  // no reconstruyendo el formato en SQL: así el literal sigue viviendo en un
  // solo lugar (depositCashFlowDescription) y cambiarlo no puede desincronizar
  // esta query en silencio.
  //
  // ANY(ARRAY[...]) con sql.join (patrón de canteen-sale/abonado.service):
  // interpolar el array de JS directo rompe con drizzle+postgres-js.
  const pairs = bookingIds.map((id) => sql`(${id}::uuid, ${depositCashFlowDescription(id)}::text)`)
  const rows = await tx.execute(sql`
    WITH wanted (booking_id, deposit_desc) AS (
      VALUES ${sql.join(pairs, sql`, `)}
    )
    SELECT w.booking_id AS "bookingId",
           COALESCE(SUM(cf.amount), 0)::int AS total,
           COALESCE(SUM(cf.amount) FILTER (WHERE cf.booking_team = 1), 0)::int AS team1,
           COALESCE(SUM(cf.amount) FILTER (WHERE cf.booking_team = 2), 0)::int AS team2,
           ${writtenOffCentsSql(sql`w.booking_id`)}::int AS "writtenOff"
    FROM wanted w
    JOIN bookings b ON b.id = w.booking_id AND b.tenant_id = ${tenantId}
    LEFT JOIN cash_flows cf ON cf.booking_id = w.booking_id
      AND cf.tenant_id = ${tenantId}
      AND cf.type = 'income'
      AND cf.category = 'booking'
      AND cf.description <> w.deposit_desc
    GROUP BY w.booking_id
    HAVING COUNT(cf.id) > 0 OR ${writtenOffCentsSql(sql`w.booking_id`)} > 0
  `)
  const list = rows as unknown as Array<{ bookingId: string } & BookingChargesSum>
  return new Map(
    list.map((r) => [
      r.bookingId,
      { total: r.total, team1: r.team1, team2: r.team2, writtenOff: r.writtenOff },
    ]),
  )
}

/** Un turno del día tal como lo dibujan la grilla y Hoy, más sus instantes físicos. */
export type DayGridBooking = GridBooking & {
  /** `bookings.starts_at` — fuente de "ya empezó / falta X". */
  startsAt: Date
  /** `bookings.ends_at` — fuente de "ya terminó": el mismo instante que valida el servidor. */
  endsAt: Date
}

/**
 * Núcleo compartido de `listDayGridBookings`/`listUnpaidGridBookingsBefore`:
 * el SELECT de turnos + el saldo (misma `sumBookingChargesByBooking` +
 * `summarizeBookingCharges`) para que las dos pantallas nunca discrepen ni
 * dupliquen el cálculo. `extraWhere` es lo único que cambia entre una y otra.
 */
async function selectGridBookingsWithBalance(
  tenantId: string,
  extraWhere: SQL,
  tx: DbTx,
): Promise<DayGridBooking[]> {
  const rows = await tx
    .select({
      id: bookings.id,
      courtId: bookings.courtId,
      date: bookings.date,
      timeStart: bookings.timeStart,
      timeEnd: bookings.timeEnd,
      startsAt: bookings.startsAt,
      endsAt: bookings.endsAt,
      status: bookings.status,
      type: bookings.type,
      tournamentId: bookings.tournamentId,
      guestName: bookings.guestName,
      priceSnapshot: bookings.priceSnapshot,
      paymentMethod: bookings.paymentMethod,
      depositStatus: bookings.depositStatus,
      depositAmount: bookings.depositAmount,
      abonadoId: bookings.abonadoId,
      abonadoBillingMode: abonados.billingMode,
      // Del JOIN y no de `bookings`: ver `shownSettlementSql`.
      settlementId: bookingSettlements.id,
      settlementKind: bookingSettlements.kind,
      settlementOrigin: bookingSettlements.paymentOrigin,
      settlementAmount: bookingSettlements.amount,
      // B15: sin created_at la grilla no puede decir cuánto le queda al hold.
      createdAt: bookings.createdAt,
      playerFirstName: players.firstName,
      playerLastName: players.lastName,
      createdByStaff: bookings.createdByStaff,
    })
    .from(bookings)
    .leftJoin(players, eq(bookings.playerId, players.id))
    .leftJoin(
      abonados,
      and(eq(bookings.abonadoId, abonados.id), eq(bookings.tenantId, abonados.tenantId)),
    )
    .leftJoin(
      bookingSettlements,
      and(
        eq(bookings.settlementId, bookingSettlements.id),
        eq(bookings.tenantId, bookingSettlements.tenantId),
        shownSettlementSql(bookingSettlements.voidedAt, bookings.status),
      ),
    )
    .where(and(eq(bookings.tenantId, tenantId), extraWhere))

  // Los cobros de mostrador se piden DESPUÉS de saber qué turnos hay: es una
  // sola query agregada, no una por celda.
  const charges = await sumBookingChargesByBooking(
    tenantId,
    rows.map((r) => r.id),
    tx,
  )

  const matchCalls = await openMatchCallsByBooking(
    tenantId,
    rows.map((r) => r.id),
    tx,
  )

  return rows.map((r) => {
    const sum = charges.get(r.id)
    const { totalPaid, pending, writtenOff } = summarizeBookingCharges({
      priceSnapshot: r.priceSnapshot,
      depositAmount: r.depositAmount,
      depositStatus: r.depositStatus,
      chargesTotal: sum?.total ?? 0,
      writtenOff: sum?.writtenOff ?? 0,
      settlementId: r.settlementId,
    })
    return {
      id: r.id,
      courtId: r.courtId,
      date: (r.date as Date).toISOString().slice(0, 10),
      timeStart: r.timeStart.slice(0, 5),
      timeEnd: r.timeEnd.slice(0, 5),
      startsAt: r.startsAt,
      endsAt: r.endsAt,
      status: r.status as BookingStatus,
      type: r.type as BookingType,
      tournamentId: r.tournamentId ?? null,
      guestName: r.guestName ?? null,
      playerFirstName: r.playerFirstName ?? null,
      playerLastName: r.playerLastName ?? null,
      priceSnapshot: r.priceSnapshot,
      paymentMethod: r.paymentMethod as PaymentMethodValue | null,
      depositStatus: r.depositStatus as DepositStatus,
      depositAmount: r.depositAmount,
      createdAt: r.createdAt,
      totalPaid,
      pending,
      writtenOff,
      team1Paid: sum?.team1 ?? 0,
      team2Paid: sum?.team2 ?? 0,
      abonadoId: r.abonadoId ?? null,
      abonadoBillingMode: (r.abonadoBillingMode as AbonadoBillingMode | null) ?? null,
      settlementId: r.settlementId ?? null,
      settlementKind: (r.settlementKind as SettlementKind | null) ?? null,
      settlementOrigin: (r.settlementOrigin as SettlementPaymentOrigin | null) ?? null,
      settlementAmount: r.settlementAmount ?? null,
      matchCall: matchCalls.get(r.id) ?? null,
    }
  })
}

/**
 * Todos los turnos del día operativo `date` con su saldo, para la Grilla y para
 * Hoy. Una sola definición: los dos números de "falta cobrar" salen de
 * `summarizeBookingCharges` sobre la misma query agregada de cobros, así que no
 * pueden discrepar entre pantallas ni con el detalle (`/reservas/[id]`) o Deudas.
 *
 * La Grilla descarta `startsAt`/`endsAt` (su payload queda idéntico al de antes);
 * Hoy los necesita para decidir qué turno terminó sin adivinar con la hora de
 * pared (`slotHasPassed` se equivoca con `24:00` y con los slots de madrugada).
 */
export async function listDayGridBookings(
  tenantId: string,
  date: string,
  tx: DbTx,
): Promise<DayGridBooking[]> {
  return selectGridBookingsWithBalance(
    tenantId,
    sql`${bookings.date} = ${date}::date AND ${bookings.status} IN ('confirmed', 'pending_payment', 'completed', 'no_show')`,
    tx,
  )
}

/**
 * Los turnos de UNA cancha entre `from` y `to` (inclusive, días operativos),
 * para la vista por semana de la Grilla. Misma definición de saldo y de
 * estados que `listDayGridBookings`: solo cambia el rango y que sea una cancha.
 */
export async function listCourtRangeGridBookings(
  tenantId: string,
  courtId: string,
  from: string,
  to: string,
  tx: DbTx,
): Promise<DayGridBooking[]> {
  return selectGridBookingsWithBalance(
    tenantId,
    sql`${bookings.courtId} = ${courtId}::uuid AND ${bookings.date} BETWEEN ${from}::date AND ${to}::date AND ${bookings.status} IN ('confirmed', 'pending_payment', 'completed', 'no_show')`,
    tx,
  )
}

/**
 * Turnos JUGADOS y no cobrados de días ANTERIORES a `date`, para que Hoy los
 * pueda seguir mostrando después del cambio de día operativo (en vez de que se
 * pierdan de vista).
 *
 * Jugado es `completed`, o `confirmed` con el horario cumplido en `opts.now`
 * (`ends_at`): sin esto el último turno de la noche salía del tablero de Hoy y
 * no aparecía acá hasta que corría el worker que lo da por jugado, 30 a 60 min
 * después (decisión del dueño, 2026-12-01). Las horas de torneo quedan afuera
 * con el mismo criterio que ese worker: siguen `confirmed` para siempre. Hasta
 * que el worker corre, ese turno está acá y todavía no en Caja › Cuentas.
 *
 * Misma ventana que `getDebts`/`getStreetMoney` (`street-money-window.ts`, 12
 * meses): el dueño no persigue deuda de más de 6 meses en la práctica, así que
 * acotar ahí ya muestra el 100% de la deuda real con el doble de margen — y
 * usar la MISMA constante es lo que garantiza que el saldo acá sea el mismo
 * número que muestra Caja › Cuentas.
 *
 * El filtro "todavía debe" es el de `getDebts`, en SQL: Hoy se refresca cada
 * minuto, y traer a Node todos los turnos jugados de la ventana para quedarse con
 * los que deben es la forma de B11. Postgres filtra, ordena, cuenta y suma, y solo
 * los `opts.limit` que se muestran pasan por el núcleo compartido
 * (`selectGridBookingsWithBalance`): el saldo de cada fila es el de la Grilla.
 *
 * Orden: el instante físico (`starts_at`), el más reciente primero, y el id para
 * desempatar. Con `date` + `time_start` el turno de las 00:00 de un complejo que
 * cierra pasada la medianoche quedaba último siendo el más reciente, y sin
 * desempate dos canchas a la misma hora podían cambiar de lugar entre dos
 * lecturas (y un turno salirse de la lista sin haberse cobrado).
 *
 * `count`/`pendingCents` son sobre TODOS los turnos de la ventana, no solo los
 * que entran en `limit`.
 */
export async function listUnpaidGridBookingsBefore(
  tenantId: string,
  date: string,
  tx: DbTx,
  opts: {
    limit: number
    /** El reloj del render: el que decidió `date`, y contra el que se mira `ends_at`. */
    now: Date
  },
): Promise<{ bookings: DayGridBooking[]; count: number; pendingCents: number }> {
  const cutoff = streetMoneyCutoffDate(DEFAULT_STREET_MONEY_WINDOW, opts.now)
  const dateBound = cutoff ? sql`AND b.date >= ${cutoff}::date` : sql``

  // El prefijo de la seña va como parámetro (patrón de INV9): el literal sigue
  // viviendo en `booking.charges.ts`.
  const owed = (await tx.execute(sql`
    WITH owed AS (
      SELECT b.id,
             b.starts_at,
             b.price_snapshot
               - CASE WHEN b.deposit_status IN ('paid', 'captured') THEN b.deposit_amount ELSE 0 END
               - COALESCE(
                   SUM(cf.amount) FILTER (
                     WHERE cf.type = 'income'
                       AND cf.category = 'booking'
                       AND cf.description <> (${DEPOSIT_CASHFLOW_DESCRIPTION_PREFIX}::text || b.id::text)
                   ), 0
                 )
               - ${writtenOffCentsSql(sql`b.id`)} AS pending
      FROM bookings b
      LEFT JOIN cash_flows cf ON cf.booking_id = b.id AND cf.tenant_id = b.tenant_id
      WHERE b.tenant_id = ${tenantId}
        AND (
          b.status = 'completed'
          OR (
            b.status = 'confirmed'
            AND b.tournament_id IS NULL
            AND b.ends_at <= ${opts.now.toISOString()}::timestamptz
          )
        )
        AND b.settlement_id IS NULL
        AND b.date < ${date}::date
        ${dateBound}
      GROUP BY b.id
    )
    SELECT id,
           (COUNT(*) OVER ())::int AS count,
           (SUM(pending) OVER ())::bigint AS "pendingCents"
    FROM owed
    WHERE pending > 0
    ORDER BY starts_at DESC, id DESC
    LIMIT ${opts.limit}
  `)) as unknown as Array<{ id: string; count: number; pendingCents: string | number }>

  const first = owed[0]
  if (!first) return { bookings: [], count: 0, pendingCents: 0 }

  const ids = owed.map((r) => r.id)
  const rows = await selectGridBookingsWithBalance(
    tenantId,
    sql`${bookings.id} IN (${sql.join(
      ids.map((id) => sql`${id}::uuid`),
      sql`, `,
    )})`,
    tx,
  )
  const byId = new Map(rows.map((r) => [r.id, r]))
  // En el orden de la primera lectura. Uno que se terminó de cobrar entre las dos
  // lecturas ya no se muestra (el total se corrige en el próximo refresco).
  const shown = ids.flatMap((id) => {
    const booking = byId.get(id)
    return booking && (booking.pending ?? 0) > 0 ? [booking] : []
  })
  return { bookings: shown, count: first.count, pendingCents: Number(first.pendingCents) }
}
