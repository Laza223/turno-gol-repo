import { and, eq, inArray, lt, gte, sql } from 'drizzle-orm'
import { activeCashFlowSql } from '@/modules/cashflow/cashflow.service'
import { withTenantContext, type DbTx } from '@/shared/db/client'
import { cashFlows, bookings, bookingSettlements, courts } from '@/shared/db/schema'
import type { OpeningHours } from '@/modules/tenants/tenant.types'
import type { CancelReason } from '@/shared/cancel-reasons'
import type {
  RevenueReport,
  CourtReport,
  MethodReport,
  PeriodTotals,
  CashFlowExportRow,
  WeekRevenue,
} from './report.types'
import {
  aggregateByMethod,
  calcAvailableMinutes,
  calcOccupancyPct,
  getMonthBounds,
  getWeekBounds,
  occupancyEndDate,
  prevMonthStr,
  type MonthBounds,
} from './report.utils'
import { addDays } from '@/shared/dates/art'
import { nightCutoffMins, operatingDateOf } from '@/shared/time/operating-day'

const ACTIVE_STATUSES = ['confirmed', 'completed', 'no_show'] as Array<
  'confirmed' | 'completed' | 'no_show'
>

/** Fila sintética de "Por cancha" para los cobros que no son de una cancha sola. */
const MULTI_COURT_ID = 'varias-canchas'
const MULTI_COURT_NAME = 'Varias canchas'

type PeriodAgg = {
  income: number
  adjustment: number
  byMethod: MethodReport[]
  byCourt: {
    courtId: string
    courtName: string
    /** Cobros de un saldado de varias canchas (`booking_settlements.court_id` NULL). */
    multiCourt?: boolean
    income: number
    bookingCount: number
    bookedMinutes: number
  }[]
  bookingCount: number
  courtCount: number
}

/**
 * Recibe el período ya resuelto en sus DOS formas en vez de derivar una de la
 * otra: `cash_flows.occurred_at` es un instante y `bookings.date` ya es un día
 * operativo. Antes esto hacía `from.toISOString().split('T')[0]`, que en ART
 * corre el día para todo lo que caiga después de las 21:00.
 */
async function fetchPeriodAgg(
  tenantId: string,
  bounds: MonthBounds,
  occupancyToDate: string,
): Promise<PeriodAgg> {
  const { fromUtc: from, toUtc: to, fromDate: fromStr, toDate: toStr } = bounds

  return withTenantContext(tenantId, async (tx) => {
    const [typeRows, courtIncomeRows, courtMinuteRows, bookingCountRows, courtCountRows] =
      await Promise.all([
        // Q1: sum amounts grouped by cashflow type + payment method
        tx
          .select({
            type: cashFlows.type,
            method: cashFlows.method,
            total: sql<string>`CAST(COALESCE(SUM(${cashFlows.amount}), 0) AS BIGINT)`,
          })
          .from(cashFlows)
          .where(
            and(
              eq(cashFlows.tenantId, tenantId),
              gte(cashFlows.occurredAt, from),
              lt(cashFlows.occurredAt, to),
            ),
          )
          .groupBy(cashFlows.type, cashFlows.method),

        // Q2a: income + booking count per court (from cash_flows linked to bookings).
        // `category = 'booking'` no es decorativo: desde Fase 3 una venta de
        // cantina puede llevar `booking_id` (consumo cargado al turno). Sin el
        // filtro, la cerveza se sumaría a "lo que facturó la cancha".
        tx
          .select({
            courtId: courts.id,
            courtName: courts.name,
            income: sql<string>`CAST(COALESCE(SUM(${cashFlows.amount}), 0) AS BIGINT)`,
            // Un turno con solo un cobro anulado no cuenta como turno cobrado (migr. 125);
            // el ingreso ya se netea solo con la anulación negativa.
            bookingCount: sql<string>`CAST(COUNT(DISTINCT ${cashFlows.bookingId}) FILTER (WHERE ${activeCashFlowSql('cash_flows')}) AS BIGINT)`,
          })
          .from(cashFlows)
          .leftJoin(
            bookings,
            and(eq(cashFlows.bookingId, bookings.id), eq(cashFlows.tenantId, bookings.tenantId)),
          )
          .leftJoin(
            bookingSettlements,
            and(
              eq(cashFlows.settlementId, bookingSettlements.id),
              eq(cashFlows.tenantId, bookingSettlements.tenantId),
            ),
          )
          // leftJoin a propósito: un saldado de varias canchas no tiene cancha
          // (`court_id` NULL) y con innerJoin su plata entraba al total pero
          // desaparecía de "Por cancha". Esas filas caen en un solo grupo (courts.id NULL).
          .leftJoin(
            courts,
            sql`${courts.id} = COALESCE(${bookings.courtId}, ${bookingSettlements.courtId})`,
          )
          .where(
            and(
              eq(cashFlows.tenantId, tenantId),
              gte(cashFlows.occurredAt, from),
              lt(cashFlows.occurredAt, to),
              sql`(${cashFlows.bookingId} IS NOT NULL OR ${cashFlows.settlementId} IS NOT NULL)`,
              eq(cashFlows.category, 'booking'),
            ),
          )
          .groupBy(courts.id, courts.name),

        // Q2b: booked minutes per court — queried from bookings directly to avoid
        // double-counting when a booking has multiple cash flows. Corta en
        // `occupancyToDate`, el mismo fin que el denominador (ver occupancyEndDate).
        tx
          .select({
            courtId: bookings.courtId,
            bookedMinutes: sql<string>`CAST(COALESCE(
              SUM(EXTRACT(EPOCH FROM (${bookings.timeEnd}::time - ${bookings.timeStart}::time)) / 60),
              0
            ) AS BIGINT)`,
          })
          .from(bookings)
          .where(
            and(
              eq(bookings.tenantId, tenantId),
              sql`${bookings.date} >= ${fromStr}::date AND ${bookings.date} < ${occupancyToDate}::date`,
              inArray(bookings.status, ACTIVE_STATUSES),
            ),
          )
          .groupBy(bookings.courtId),

        // Q3: total booking count (non-canceled statuses) in the period
        tx
          .select({ count: sql<string>`CAST(COUNT(*) AS BIGINT)` })
          .from(bookings)
          .where(
            and(
              eq(bookings.tenantId, tenantId),
              sql`${bookings.date} >= ${fromStr}::date AND ${bookings.date} < ${toStr}::date`,
              inArray(bookings.status, ACTIVE_STATUSES),
            ),
          ),

        // Q4: number of online courts (occupancy denominator)
        tx
          .select({ count: sql<string>`CAST(COUNT(*) AS BIGINT)` })
          .from(courts)
          .where(and(eq(courts.tenantId, tenantId), eq(courts.status, 'online'))),
      ])

    const income = typeRows
      .filter((r) => r.type === 'income')
      .reduce((acc, r) => acc + Number(r.total), 0)

    const adjustment = typeRows
      .filter((r) => r.type === 'adjustment')
      .reduce((acc, r) => acc + Number(r.total), 0)

    // Solo income por método: los adjustment no inflan la tabla por método (#43).
    const byMethod = aggregateByMethod(typeRows)

    const minutesByCourtId = new Map(
      courtMinuteRows.map((r) => [r.courtId, Number(r.bookedMinutes)]),
    )

    return {
      income,
      adjustment,
      byMethod,
      byCourt: courtIncomeRows.map((r) =>
        r.courtId === null
          ? {
              courtId: MULTI_COURT_ID,
              courtName: MULTI_COURT_NAME,
              multiCourt: true,
              income: Number(r.income),
              bookingCount: Number(r.bookingCount),
              bookedMinutes: 0,
            }
          : {
              courtId: r.courtId,
              courtName: r.courtName ?? '',
              income: Number(r.income),
              bookingCount: Number(r.bookingCount),
              bookedMinutes: minutesByCourtId.get(r.courtId) ?? 0,
            },
      ),
      bookingCount: Number(bookingCountRows[0]?.count ?? 0),
      courtCount: Number(courtCountRows[0]?.count ?? 0),
    }
  })
}

/**
 * Returns a full revenue report for the period [from, to).
 * Current + previous period run in parallel (two independent read transactions).
 * `prevPeriod` is null when the previous period has zero activity.
 */
export async function getRevenueReport(
  tenantId: string,
  month: string,
  openingHours: OpeningHours,
  closedDates?: string[] | null,
  closesNextDay = false,
  now: Date = new Date(),
): Promise<RevenueReport> {
  // El período se resuelve ACÁ, no en el caller. Antes la firma pedía cuatro
  // `Date` sueltos (from/to/prevFrom/prevTo) y el caller los armaba con
  // medianoche UTC: bastaba con que uno estuviera mal para que el reporte
  // contara un mes distinto que /caja, sin que nada fallara.
  const cutoffMins = nightCutoffMins(openingHours, closesNextDay)
  const bounds = getMonthBounds(month, cutoffMins)
  const prevBounds = getMonthBounds(prevMonthStr(month), cutoffMins)
  const occupancyToDate = occupancyEndDate(bounds, operatingDateOf(now, cutoffMins))

  const [current, prev] = await Promise.all([
    fetchPeriodAgg(tenantId, bounds, occupancyToDate),
    // Del mes anterior solo se usan los totales de plata: la ocupación no se compara.
    fetchPeriodAgg(tenantId, prevBounds, prevBounds.toDate),
  ])

  const totalAvailable = calcAvailableMinutes(
    bounds.fromDate,
    occupancyToDate,
    openingHours,
    current.courtCount,
    closedDates,
    closesNextDay,
  )
  const perCourtAvailable = current.courtCount > 0 ? totalAvailable / current.courtCount : 0

  const byCourt: CourtReport[] = current.byCourt.map((c) => ({
    courtId: c.courtId,
    courtName: c.courtName,
    ...(c.multiCourt ? { multiCourt: true } : {}),
    income: c.income,
    bookingCount: c.bookingCount,
    occupancyPct: calcOccupancyPct(c.bookedMinutes, perCourtAvailable),
  }))

  const prevPeriod: PeriodTotals | null =
    prev.income === 0 && prev.adjustment === 0
      ? null
      : {
          income: prev.income,
          adjustment: prev.adjustment,
          balance: prev.income + prev.adjustment,
        }

  return {
    period: { from: bounds.fromUtc, to: bounds.toUtc },
    income: current.income,
    adjustment: current.adjustment,
    balance: current.income + current.adjustment,
    bookingCount: current.bookingCount,
    byCourt,
    byMethod: current.byMethod,
    prevPeriod,
  }
}

/**
 * Lo dado por perdido en el mes (`booking_write_offs.created_at`), con el MISMO
 * período que `getRevenueReport` (`getMonthBounds`). Aparte de `income`: lo
 * perdido no es plata cobrada. Solo turnos que siguen `completed`.
 */
export async function getWrittenOffForMonth(
  tenantId: string,
  month: string,
  cutoffMins: number,
): Promise<{ totalCents: number; count: number }> {
  const { fromUtc, toUtc } = getMonthBounds(month, cutoffMins)
  return withTenantContext(tenantId, async (tx) => {
    const rows = await tx.execute<{ totalCents: number; count: number }>(
      sql`SELECT COALESCE(SUM(w.amount), 0)::int AS "totalCents", COUNT(*)::int AS count
          FROM booking_write_offs w
          JOIN bookings b ON b.id = w.booking_id AND b.tenant_id = w.tenant_id
          WHERE w.tenant_id = ${tenantId}
            AND b.status = 'completed'
            AND w.created_at >= ${fromUtc.toISOString()}
            AND w.created_at < ${toUtc.toISOString()}`,
    )
    const row = [...rows][0]
    return { totalCents: row?.totalCents ?? 0, count: row?.count ?? 0 }
  })
}

/**
 * Por qué se cayeron los turnos en el mes: cancelaciones con motivo cerrado
 * (`canceled_reason_code`, migr. 109), por `canceled_at` y con el MISMO período
 * que `getRevenueReport`. Las anteriores a la 109 y las del bot no tienen código
 * y no entran. De mayor a menor.
 */
export async function getCancelReasonsForMonth(
  tenantId: string,
  month: string,
  cutoffMins: number,
): Promise<{ total: number; byReason: Array<{ reason: CancelReason; count: number }> }> {
  const { fromUtc, toUtc } = getMonthBounds(month, cutoffMins)
  return withTenantContext(tenantId, async (tx) => {
    const rows = await tx.execute<{ reason: CancelReason; count: number }>(
      sql`SELECT canceled_reason_code AS reason, COUNT(*)::int AS count
          FROM bookings
          WHERE tenant_id = ${tenantId}
            AND status IN ('canceled_refunded', 'canceled_no_refund')
            AND canceled_reason_code IS NOT NULL
            AND canceled_at >= ${fromUtc.toISOString()}
            AND canceled_at < ${toUtc.toISOString()}
          GROUP BY canceled_reason_code
          ORDER BY count DESC, canceled_reason_code`,
    )
    const byReason = [...rows]
    return { total: byReason.reduce((sum, r) => sum + r.count, 0), byReason }
  })
}

/**
 * Lo que entró en la semana operativa que arranca en `weekStart` y en la
 * anterior, para el resumen semanal por mail. Sale de `fetchPeriodAgg`, la
 * misma agregación que Métricas: el mail y la pantalla no pueden contar
 * distinto.
 */
export async function getWeekRevenue(
  tenantId: string,
  weekStart: string,
  cutoffMins: number,
): Promise<WeekRevenue> {
  const bounds = getWeekBounds(weekStart, cutoffMins)
  const prevBounds = getWeekBounds(addDays(weekStart, -7), cutoffMins)
  const [current, prev] = await Promise.all([
    fetchPeriodAgg(tenantId, bounds, bounds.toDate),
    fetchPeriodAgg(tenantId, prevBounds, prevBounds.toDate),
  ])
  return { income: current.income, byMethod: current.byMethod, prevIncome: prev.income }
}

/**
 * Cash flows en `[from, to)` con el nombre de cancha resuelto por el join.
 *
 * `cutoffMins` no es opcional por comodidad: la columna Fecha del CSV salía
 * de `occurredAt.toISOString().split('T')[0]`, o sea UTC crudo. Un cobro de las
 * 22:00 ART del día 5 se exportaba con fecha 6 — el mismo movimiento que
 * `/caja` muestra en el día 5. Dos papeles con fechas distintas para el mismo
 * hecho económico es exactamente lo que P2 prohíbe.
 */
export async function getCashFlowsForExport(
  tenantId: string,
  from: Date,
  to: Date,
  cutoffMins: number,
  tx: DbTx,
): Promise<CashFlowExportRow[]> {
  const rows = await tx
    .select({
      occurredAt: cashFlows.occurredAt,
      type: cashFlows.type,
      category: cashFlows.category,
      amount: cashFlows.amount,
      method: cashFlows.method,
      description: cashFlows.description,
      courtName: courts.name,
    })
    .from(cashFlows)
    .leftJoin(
      bookings,
      and(eq(cashFlows.bookingId, bookings.id), eq(cashFlows.tenantId, bookings.tenantId)),
    )
    .leftJoin(
      bookingSettlements,
      and(
        eq(cashFlows.settlementId, bookingSettlements.id),
        eq(cashFlows.tenantId, bookingSettlements.tenantId),
      ),
    )
    .leftJoin(
      courts,
      sql`${courts.id} = COALESCE(${bookings.courtId}, ${bookingSettlements.courtId})`,
    )
    .where(
      and(
        eq(cashFlows.tenantId, tenantId),
        gte(cashFlows.occurredAt, from),
        lt(cashFlows.occurredAt, to),
      ),
    )
    .orderBy(cashFlows.occurredAt)

  return rows.map((r) => ({
    date: operatingDateOf(r.occurredAt, cutoffMins),
    type: r.type,
    category: r.category,
    amount: r.amount,
    method: r.method,
    description: r.description,
    courtName: r.courtName ?? '',
  }))
}
