import { and, eq, sql } from 'drizzle-orm'
import { activeCashFlowSql } from '@/modules/cashflow/cashflow.service'
import { bookingSettlements } from '@/shared/db/schema'
import type { DbTx } from '@/shared/db/client'
import { insertAuditLog } from '@/shared/db/audit'
import {
  chargeConflictMessage,
  chargeSplitPayment,
  resolveIdempotentCharges,
  type SplitCharge,
} from '@/modules/cashflow/cashflow.service'
import { summarizeBookingCharges } from '@/modules/bookings/booking.charges'
import { formatArs } from '@/lib/format'
import { formatYearMonthEs, resolveMonthlyCoverageBounds } from '@/lib/month-bounds'
import {
  SettlementBalanceChangedError,
  SettlementConflictError,
  SettlementNotFoundError,
  SettlementValidationError,
} from './settlement.errors'
import type {
  AbonadoBillingMode,
  AbonadoCoverageSummary,
  BatchBalance,
  SettleAbonadoPeriodInput,
  SettleBookingsBatchInput,
  SettlementOutcome,
  SettlementRow,
  SettlementVoidScope,
} from './settlement.types'

type SettlementRawRow = {
  id: string
  tenant_id: string
  abonado_id: string | null
  court_id: string | null
  kind: 'pack' | 'monthly' | 'bookings'
  payment_origin: 'caja' | 'already_settled'
  amount: number
  credits_total: number | null
  period_start: string | null
  period_end: string | null
  created_by_staff: string
  voided_at: string | null
  voided_by_staff: string | null
  created_at: string
}

function rawToSettlementRow(r: SettlementRawRow): SettlementRow {
  return {
    id: r.id,
    tenantId: r.tenant_id,
    abonadoId: r.abonado_id,
    courtId: r.court_id,
    kind: r.kind,
    paymentOrigin: r.payment_origin,
    amount: r.amount,
    creditsTotal: r.credits_total,
    periodStart: r.period_start,
    periodEnd: r.period_end,
    createdByStaff: r.created_by_staff,
    voidedAt: r.voided_at ? new Date(r.voided_at) : null,
    voidedByStaff: r.voided_by_staff,
    createdAt: new Date(r.created_at),
  }
}

function rowToSettlementRow(r: typeof bookingSettlements.$inferSelect): SettlementRow {
  return {
    id: r.id,
    tenantId: r.tenantId,
    abonadoId: r.abonadoId ?? null,
    courtId: r.courtId ?? null,
    kind: r.kind as SettlementRow['kind'],
    paymentOrigin: r.paymentOrigin as SettlementRow['paymentOrigin'],
    amount: r.amount,
    creditsTotal: r.creditsTotal ?? null,
    periodStart: r.periodStart ? r.periodStart.toISOString().slice(0, 10) : null,
    periodEnd: r.periodEnd ? r.periodEnd.toISOString().slice(0, 10) : null,
    createdByStaff: r.createdByStaff,
    voidedAt: r.voidedAt ?? null,
    voidedByStaff: r.voidedByStaff ?? null,
    createdAt: r.createdAt,
  }
}

async function enableBookingSettlementUpdate(tx: DbTx): Promise<void> {
  // SET LOCAL acotado a la transacción actual para destrabar únicamente
  // `settlement_id` sobre bookings `completed` en `enforce_booking_invariants_fn`.
  await tx.execute(sql`SET LOCAL app.booking_settlement = 'on'`)
}

function assertChargesMatchTotal(
  paymentOrigin: 'caja' | 'already_settled',
  amount: number,
  charges: readonly SplitCharge[] | undefined,
): SplitCharge[] {
  if (paymentOrigin === 'already_settled') return []
  const list = charges ?? []
  if (amount <= 0 || list.length === 0) {
    throw new SettlementValidationError('Ingresá un monto mayor a $ 0 y al menos un método.')
  }
  const sum = list.reduce((acc, c) => acc + c.amount, 0)
  if (sum !== amount) {
    throw new SettlementValidationError('La suma de los cobros no coincide con el total.')
  }
  return [...list]
}

/**
 * "Cobrar juntos en Caja" fija el monto al abrir la ventana, y el monto puede ser
 * cualquiera (un precio acordado, decisión del 2026-11-27): no se lo compara con lo
 * que falta. Lo que se compara es lo que el staff VIO (lo que faltaba y lo ya cobrado
 * de esos turnos) contra los turnos ya bloqueados: si otro puesto cobró, anuló un pago
 * o cambió el precio mientras tanto, el monto armado ya no responde a este saldo y se
 * anotaría de más. Va después de mirar la clave (un reenvío que ya entró contesta
 * éxito aunque el saldo haya cambiado por su propio cobro) y antes de escribir nada.
 * Se compara lo que falta Y lo cobrado: lo que falta puede volver al mismo número
 * (otro cobra todo y después sube el precio), lo cobrado no.
 *
 * Sin lo que el staff vio no hay con qué comparar: pasa. El texto lo aprobó el dueño
 * (2026-12-09).
 */
function assertBalanceUnchanged(
  seen: Pick<SettleBookingsBatchInput, 'expectedPendingCents' | 'expectedPaidCents'>,
  now: BatchBalance,
): void {
  const { expectedPendingCents = now.pendingCents, expectedPaidCents = now.paidCents } = seen
  if (expectedPendingCents === now.pendingCents && expectedPaidCents === now.paidCents) return
  const left = now.pendingCents > 0 ? `faltan ${formatArs(now.pendingCents)}` : 'no falta nada'
  throw new SettlementBalanceChangedError(
    `No anotamos el cobro. El saldo de estos turnos cambió y ahora ${left}. Fijate en Caja qué ya entró antes de cobrar de nuevo.`,
    now,
  )
}

type LockedAbonado = {
  id: string
  court_id: string
  contact_name: string
  status: string
  billing_mode: string
}

/**
 * ORDEN DE LOCKS de la cobertura de un abonado (único para todo el módulo y
 * para cancelaciones): PRIMERO la fila del abonado, DESPUÉS sus turnos,
 * siempre `ORDER BY starts_at, id`. Con un orden único no hay ciclo entre
 * saldar, rebalancear, el worker de fijos y cancelar un turno cubierto.
 */
export async function lockAbonadoForCoverage(
  tenantId: string,
  abonadoId: string,
  tx: DbTx,
): Promise<LockedAbonado | null> {
  const rows = (await tx.execute(sql`
    SELECT id, court_id, contact_name, status, billing_mode
    FROM abonados
    WHERE id = ${abonadoId} AND tenant_id = ${tenantId}
    FOR UPDATE
  `)) as unknown as LockedAbonado[]
  return rows[0] ?? null
}

/**
 * De estos turnos YA BLOQUEADOS, los que no tienen ningún cobro de turno ni
 * están dados por perdidos, en el mismo orden (`starts_at, id`).
 *
 * Va en una sentencia APARTE de la que bloquea, a propósito: un subselect dentro
 * del mismo `SELECT … FOR UPDATE` mira la foto de antes de esperar el lock, así
 * que un cobro o un "No pagó" que commiteó mientras tanto quedaba invisible.
 */
async function filterUnpaidBookings(
  tenantId: string,
  lockedIds: readonly string[],
  limit: number | null,
  tx: DbTx,
): Promise<string[]> {
  if (lockedIds.length === 0) return []
  const idList = sql.join(
    lockedIds.map((id) => sql`${id}::uuid`),
    sql`, `,
  )
  const rows = (await tx.execute(sql`
    SELECT b.id
    FROM bookings b
    WHERE b.tenant_id = ${tenantId}
      AND b.id IN (${idList})
      AND NOT EXISTS (
        SELECT 1 FROM cash_flows cf
        WHERE cf.booking_id = b.id
          AND cf.tenant_id = b.tenant_id
          AND cf.type = 'income'
          AND cf.category = 'booking'
          AND ${activeCashFlowSql('cf')}
      )
      AND NOT EXISTS (SELECT 1 FROM booking_write_offs w WHERE w.booking_id = b.id)
    ORDER BY b.starts_at ASC, b.id ASC
    ${limit != null ? sql`LIMIT ${limit}` : sql``}
  `)) as unknown as Array<{ id: string }>
  return rows.map((r) => r.id)
}

/**
 * Si ya existe un saldado cobrado en Caja con esta clave de idempotencia (la
 * clave de la línea 0 del cobro), devuelve su resultado. Sirve para reconocer
 * un reintento después de una respuesta perdida.
 */
async function findReplayOutcome(
  tenantId: string,
  clientIdempotencyKey: string,
  tx: DbTx,
): Promise<SettlementOutcome | null> {
  const firstLineKey = `${clientIdempotencyKey}-0`
  const cfRows = (await tx.execute(sql`
    SELECT settlement_id AS "settlementId"
    FROM cash_flows
    WHERE tenant_id = ${tenantId}
      AND client_idempotency_key = ${firstLineKey}
      AND settlement_id IS NOT NULL
    LIMIT 1
  `)) as unknown as Array<{ settlementId: string | null }>

  const settlementId = cfRows[0]?.settlementId
  return settlementId ? findSettlementOutcome(tenantId, settlementId, tx) : null
}

/** Un saldado del complejo con los turnos que cubre hoy, o `null` si no existe. */
async function findSettlementOutcome(
  tenantId: string,
  settlementId: string,
  tx: DbTx,
): Promise<SettlementOutcome | null> {
  const sRows = (await tx.execute(sql`
    SELECT id, tenant_id, abonado_id, court_id, kind, payment_origin, amount,
           credits_total, period_start::text AS period_start, period_end::text AS period_end,
           created_by_staff, voided_at, voided_by_staff, created_at
    FROM booking_settlements
    WHERE id = ${settlementId} AND tenant_id = ${tenantId}
    LIMIT 1
  `)) as unknown as SettlementRawRow[]

  const row = sRows[0]
  if (!row) return null

  const covered = (await tx.execute(sql`
    SELECT id FROM bookings
    WHERE tenant_id = ${tenantId} AND settlement_id = ${settlementId}
    ORDER BY starts_at ASC
  `)) as unknown as Array<{ id: string }>

  return {
    settlement: rawToSettlementRow(row),
    coveredBookingIds: covered.map((b) => b.id),
  }
}

/**
 * El saldado ya registrado si este pedido a Caja es un reenvío, o `null` si hay
 * que hacerlo. La misma clave con otro cobro (también con líneas de más o de
 * menos) es un conflicto.
 *
 * Un `null` solo vale con las filas YA BLOQUEADAS: antes del lock, un reenvío con
 * el primer pedido todavía en vuelo no ve su cobro y terminaba respondiendo error.
 */
export async function resolveCajaReplay(
  tenantId: string,
  input: { paymentOrigin: 'caja' | 'already_settled'; clientIdempotencyKey?: string | undefined },
  splitCharges: readonly SplitCharge[],
  tx: DbTx,
): Promise<SettlementOutcome | null> {
  if (input.paymentOrigin !== 'caja' || !input.clientIdempotencyKey) return null
  // El saldado se busca ANTES de comparar las líneas: son dos lecturas, y al revés
  // un commit entre ambas devolvía un saldado sin haberle comparado las líneas.
  // Por eso, y porque las dos corren sobre la misma `tx`, no van en paralelo.
  const replay = await findReplayOutcome(tenantId, input.clientIdempotencyKey, tx)
  // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
  const idempotent = await resolveIdempotentCharges(
    tenantId,
    splitCharges,
    input.clientIdempotencyKey,
    tx,
  )
  if (!replay) {
    if (!idempotent.ok) throw new SettlementConflictError(idempotent.error)
    return null
  }
  // El mensaje nombra el total del saldado, no la línea que no coincidió.
  const requested = splitCharges.reduce((acc, c) => acc + c.amount, 0)
  if (!idempotent.ok || requested !== replay.settlement.amount) {
    throw new SettlementConflictError(chargeConflictMessage(replay.settlement.amount))
  }
  return replay
}

async function linkBookingsToSettlement(
  tenantId: string,
  bookingIds: readonly string[],
  settlementId: string,
  tx: DbTx,
): Promise<string[]> {
  if (bookingIds.length === 0) return []
  await enableBookingSettlementUpdate(tx)
  const idList = sql.join(
    bookingIds.map((id) => sql`${id}::uuid`),
    sql`, `,
  )
  const updated = (await tx.execute(sql`
    UPDATE bookings
    SET settlement_id = ${settlementId}
    WHERE tenant_id = ${tenantId}
      AND id IN (${idList})
      AND status IN ('confirmed', 'completed')
      AND settlement_id IS NULL
    RETURNING id
  `)) as unknown as Array<{ id: string }>
  return updated.map((r) => r.id)
}

/**
 * `true` si el turno está atado a un saldado ya anulado. Pasa porque `voidSettlement`
 * no puede soltar un ausente (el trigger solo deja tocar `settlement_id` en
 * `completed`): quien lo devuelve a jugado tiene que soltarlo, o queda sin poder
 * cobrarse. El `FOR SHARE` espera una anulación en curso; llamarlo ANTES de escribir
 * el turno (mismo orden que la anulación: saldado y después turno).
 */
export async function lockBookingSettlementVoided(bookingId: string, tx: DbTx): Promise<boolean> {
  const rows = (await tx.execute(sql`
    SELECT bs.voided_at IS NOT NULL AS voided
    FROM bookings b
    JOIN booking_settlements bs ON bs.id = b.settlement_id AND bs.tenant_id = b.tenant_id
    WHERE b.id = ${bookingId}
    FOR SHARE OF bs
  `)) as unknown as Array<{ voided: boolean }>
  return rows[0]?.voided === true
}

/**
 * Cubre automáticamente los turnos `confirmed` sin saldar de un abonado que caen
 * dentro de períodos mensuales o packs con créditos disponibles.
 * Lo invocan: creación de abonado, worker rodante diario y rebalanceo por cancelación.
 */
export async function assignSettlementCoverageForAbonado(
  tenantId: string,
  abonadoId: string,
  tx: DbTx,
): Promise<string[]> {
  // Primero el abonado (ver `lockAbonadoForCoverage`), después los turnos.
  const abonado = await lockAbonadoForCoverage(tenantId, abonadoId, tx)
  if (!abonado || abonado.status !== 'active') return []

  // Turnos futuros/vigentes elegibles sin cobertura: primero se bloquean y
  // recién después se descartan los que tienen cobro directo o "No pagó".
  const candidates = (await tx.execute(sql`
    SELECT b.id, b.date::text AS date
    FROM bookings b
    WHERE b.tenant_id = ${tenantId}
      AND b.abonado_id = ${abonadoId}
      AND b.status = 'confirmed'
      AND b.settlement_id IS NULL
      AND b.deposit_status NOT IN ('paid', 'captured')
    ORDER BY b.starts_at ASC, b.id ASC
    FOR UPDATE OF b
  `)) as unknown as Array<{ id: string; date: string }>

  const candidateIds = candidates.map((c) => c.id)
  const unpaid = new Set(await filterUnpaidBookings(tenantId, candidateIds, null, tx))
  const openSlots = candidates.filter((c) => unpaid.has(c.id))

  if (openSlots.length === 0) return []

  const settlements = (await tx.execute(sql`
    SELECT bs.id, bs.kind, bs.credits_total,
           bs.period_start::text AS period_start,
           bs.period_end::text AS period_end,
           COUNT(b.id) FILTER (WHERE b.status IN ('confirmed', 'completed', 'no_show'))::int AS used_count
    FROM booking_settlements bs
    LEFT JOIN bookings b ON b.settlement_id = bs.id AND b.tenant_id = bs.tenant_id
    WHERE bs.tenant_id = ${tenantId}
      AND bs.abonado_id = ${abonadoId}
      AND bs.voided_at IS NULL
      AND bs.kind IN ('monthly', 'pack')
    GROUP BY bs.id
    ORDER BY bs.created_at ASC, bs.id ASC
  `)) as unknown as Array<{
    id: string
    kind: 'monthly' | 'pack'
    credits_total: number | null
    period_start: string | null
    period_end: string | null
    used_count: number
  }>

  if (settlements.length === 0) return []

  const assignmentsBySettlement = new Map<string, string[]>()
  const monthlyList = settlements.filter((s) => s.kind === 'monthly')
  const packList = settlements
    .filter((s) => s.kind === 'pack' && (s.credits_total ?? 0) > s.used_count)
    .map((s) => ({ id: s.id, remaining: (s.credits_total ?? 0) - s.used_count }))

  for (const slot of openSlots) {
    const monthly = monthlyList.find(
      (m) =>
        m.period_start && m.period_end && slot.date >= m.period_start && slot.date <= m.period_end,
    )
    if (monthly) {
      const list = assignmentsBySettlement.get(monthly.id) ?? []
      list.push(slot.id)
      assignmentsBySettlement.set(monthly.id, list)
      continue
    }

    const pack = packList.find((p) => p.remaining > 0)
    if (pack) {
      pack.remaining -= 1
      const list = assignmentsBySettlement.get(pack.id) ?? []
      list.push(slot.id)
      assignmentsBySettlement.set(pack.id, list)
    }
  }

  const assigned: string[] = []
  for (const [settlementId, ids] of assignmentsBySettlement) {
    const linked = await linkBookingsToSettlement(tenantId, ids, settlementId, tx)
    assigned.push(...linked)
  }
  return assigned
}

/**
 * Cuando se cancela un turno cubierto por un pack (`kind = 'pack'`), traslada el
 * crédito liberado al próximo turno confirmado disponible de la serie.
 */
export async function rebalanceAbonadoPackCoverage(
  tenantId: string,
  abonadoId: string,
  tx: DbTx,
): Promise<string[]> {
  return assignSettlementCoverageForAbonado(tenantId, abonadoId, tx)
}

/** Cómo se nombra, ante un pedido distinto bajo la misma clave, lo que ya está registrado. */
type ConflictMessage = (settlement: SettlementRow) => string

const registeredCharge: ConflictMessage = (settlement) => chargeConflictMessage(settlement.amount)

/**
 * Para un alta de turno fijo: si lo registrado es un "Ya estaba saldado" no hubo cobro, así
 * que no se habla de plata; si fue por Caja, sí.
 */
export const registeredAlta: ConflictMessage = (settlement) =>
  settlement.paymentOrigin === 'already_settled'
    ? 'Este turno fijo ya se había registrado antes del corte. Recargá la pantalla y revisalo en Turnos fijos.'
    : chargeConflictMessage(settlement.amount)

/**
 * Lo ya registrado con la clave de un saldado de turno fijo, venga de Caja (la
 * clave vive en el cobro) o de un "Ya estaba saldado" (sin cobro donde guardarla,
 * la clave es el id del saldado). La misma clave pidiendo la otra cosa, o sobre un
 * saldado que ya se anuló, es un conflicto.
 */
async function resolveAbonadoKeyReplay(
  tenantId: string,
  input: Omit<SettleAbonadoPeriodInput, 'abonadoId'>,
  tx: DbTx,
  conflict: ConflictMessage,
): Promise<SettlementOutcome | null> {
  const splitCharges = assertChargesMatchTotal(input.paymentOrigin, input.amount, input.charges)
  const key = input.clientIdempotencyKey
  if (!key) return null

  const marked = await findSettlementOutcome(tenantId, key, tx)
  if (marked) {
    const { voidedAt, amount } = marked.settlement
    if (voidedAt) throw new SettlementConflictError('Este saldado ya fue anulado.')
    if (input.paymentOrigin !== 'already_settled' || input.amount !== amount) {
      throw new SettlementConflictError(conflict(marked.settlement))
    }
    return marked
  }
  if (input.paymentOrigin === 'caja') return resolveCajaReplay(tenantId, input, splitCharges, tx)

  const charged = await findReplayOutcome(tenantId, key, tx)
  if (charged) throw new SettlementConflictError(conflict(charged.settlement))
  return null
}

/**
 * `resolveAbonadoKeyReplay` más el período: la misma clave con otro tipo, mes o
 * cantidad de turnos tampoco es un reenvío. De qué turno fijo es lo compara cada
 * llamador (en el alta todavía no hay uno que comparar por id). Un `null` solo
 * vale con el turno fijo (o la cancha, en el alta) ya bloqueado.
 */
export async function resolveAbonadoPeriodReplay(
  tenantId: string,
  input: Omit<SettleAbonadoPeriodInput, 'abonadoId'>,
  tx: DbTx,
  conflict: ConflictMessage = registeredCharge,
): Promise<SettlementOutcome | null> {
  const replay = await resolveAbonadoKeyReplay(tenantId, input, tx, conflict)
  if (!replay) return null

  const { settlement } = replay
  const bounds =
    input.kind === 'monthly' && input.month
      ? resolveMonthlyCoverageBounds(input.month, input.startsFromDate)
      : null
  const samePeriod =
    settlement.kind === input.kind &&
    settlement.periodStart === (bounds?.periodStart ?? null) &&
    settlement.periodEnd === (bounds?.periodEnd ?? null) &&
    settlement.creditsTotal === (input.kind === 'pack' ? (input.creditsTotal ?? null) : null)
  if (!samePeriod) {
    throw new SettlementConflictError(conflict(settlement))
  }
  return replay
}

/**
 * Registra un acuerdo pago en Caja o marcado como "Ya estaba saldado" para un turno fijo
 * (por mes calendario o por pack de N turnos).
 */
export async function settleAbonadoPeriod(
  tenantId: string,
  staffUserId: string,
  input: SettleAbonadoPeriodInput,
  tx: DbTx,
): Promise<SettlementOutcome> {
  const splitCharges = assertChargesMatchTotal(input.paymentOrigin, input.amount, input.charges)

  // Lock sobre abonados primero para serializar compras/modificaciones concurrentes.
  const abonado = await lockAbonadoForCoverage(tenantId, input.abonadoId, tx)
  if (!abonado) {
    throw new SettlementValidationError('No se encontró el turno fijo.')
  }
  const replay = await resolveAbonadoPeriodReplay(tenantId, input, tx)
  if (replay) {
    if (replay.settlement.abonadoId !== abonado.id) {
      throw new SettlementConflictError(chargeConflictMessage(replay.settlement.amount))
    }
    return replay
  }
  if (abonado.status === 'canceled') {
    throw new SettlementConflictError('Este turno fijo está cancelado.')
  }

  let periodStart: string | null = null
  let periodEnd: string | null = null
  let creditsTotal: number | null = null
  let ledgerLabel: string

  if (input.kind === 'monthly') {
    if (!input.month) throw new SettlementValidationError('Elegí el mes a cubrir.')
    const bounds = resolveMonthlyCoverageBounds(input.month, input.startsFromDate)
    periodStart = bounds.periodStart
    periodEnd = bounds.periodEnd

    const overlapping = (await tx.execute(sql`
      SELECT id FROM booking_settlements
      WHERE tenant_id = ${tenantId}
        AND abonado_id = ${abonado.id}
        AND kind = 'monthly'
        AND voided_at IS NULL
        AND period_start <= ${periodEnd}::date
        AND period_end >= ${periodStart}::date
      LIMIT 1
    `)) as unknown as Array<{ id: string }>
    if (overlapping.length > 0) {
      throw new SettlementConflictError('Ese mes ya está cubierto para este turno fijo.')
    }
    ledgerLabel = `Abono mensual ${formatYearMonthEs(input.month)}`
  } else {
    if (!input.creditsTotal || input.creditsTotal < 1) {
      throw new SettlementValidationError('Indicá cuántos turnos cubre el pack.')
    }
    creditsTotal = input.creditsTotal
    ledgerLabel = creditsTotal === 1 ? 'Pack de 1 turno' : `Pack de ${creditsTotal} turnos`
  }

  const inserted = await tx
    .insert(bookingSettlements)
    .values({
      // Ver `resolveAbonadoKeyReplay`. `undefined` = el id lo pone la base.
      id: input.paymentOrigin === 'already_settled' ? input.clientIdempotencyKey : undefined,
      tenantId,
      abonadoId: abonado.id,
      courtId: abonado.court_id,
      kind: input.kind,
      paymentOrigin: input.paymentOrigin,
      amount: input.amount,
      creditsTotal,
      periodStart: periodStart ? new Date(`${periodStart}T00:00:00Z`) : null,
      periodEnd: periodEnd ? new Date(`${periodEnd}T00:00:00Z`) : null,
      createdByStaff: staffUserId,
    })
    .returning()

  const settlement = rowToSettlementRow(inserted[0]!)

  if (input.paymentOrigin === 'caja') {
    await chargeSplitPayment(
      tenantId,
      staffUserId,
      splitCharges,
      (_c, i) => ({
        type: 'income',
        category: 'booking',
        description:
          splitCharges.length === 1
            ? ledgerLabel
            : `${ledgerLabel} (${i + 1}/${splitCharges.length})`,
        settlementId: settlement.id,
      }),
      input.clientIdempotencyKey,
      tx,
    )
  }

  // Vinculamos turnos confirmados o ya terminados aún sin cubrir ni cobrar aparte.
  const dateFilter =
    input.kind === 'monthly' && periodStart && periodEnd
      ? sql`AND b.date >= ${periodStart}::date AND b.date <= ${periodEnd}::date`
      : sql``

  const candidateRows = (await tx.execute(sql`
    SELECT b.id
    FROM bookings b
    WHERE b.tenant_id = ${tenantId}
      AND b.abonado_id = ${abonado.id}
      AND b.status IN ('confirmed', 'completed')
      AND b.settlement_id IS NULL
      AND b.deposit_status NOT IN ('paid', 'captured')
      ${dateFilter}
    ORDER BY b.starts_at ASC, b.id ASC
    FOR UPDATE OF b
  `)) as unknown as Array<{ id: string }>

  // El límite del pack va después de descartar los ya cobrados: antes, un turno
  // cobrado en el medio ocupaba un lugar del pack.
  const eligibleIds = await filterUnpaidBookings(
    tenantId,
    candidateRows.map((r) => r.id),
    input.kind === 'pack' ? creditsTotal : null,
    tx,
  )
  const coveredBookingIds = await linkBookingsToSettlement(tenantId, eligibleIds, settlement.id, tx)

  await insertAuditLog(tx, {
    tenantId,
    actorId: staffUserId,
    actorType: 'staff',
    action: 'booking_settlement.created',
    resourceType: 'booking_settlement',
    resourceId: settlement.id,
    metadata: {
      abonadoId: abonado.id,
      kind: settlement.kind,
      paymentOrigin: settlement.paymentOrigin,
      amount: settlement.amount,
      creditsTotal: settlement.creditsTotal,
      periodStart,
      periodEnd,
      coveredCount: coveredBookingIds.length,
    },
  })

  return { settlement, coveredBookingIds }
}

/**
 * Marca o cobra en un único acuerdo un grupo de turnos (1 turno marcado "Ya estaba saldado"
 * o múltiples turnos / fechas de un evento o torneo).
 */
export async function settleBookingsBatch(
  tenantId: string,
  staffUserId: string,
  input: SettleBookingsBatchInput,
  tx: DbTx,
): Promise<SettlementOutcome> {
  const uniqueIds = [...new Set(input.bookingIds)].sort()
  if (uniqueIds.length === 0) {
    throw new SettlementValidationError('Elegí al menos un turno.')
  }

  const splitCharges = assertChargesMatchTotal(input.paymentOrigin, input.amount, input.charges)

  const idList = sql.join(
    uniqueIds.map((id) => sql`${id}::uuid`),
    sql`, `,
  )

  // Si los turnos son de un abonado, primero se lockean esos abonados (en orden
  // de id) y recién después los turnos: el mismo orden que `settleAbonadoPeriod`,
  // el rebalanceo y la cancelación.
  const abonadoIdRows = (await tx.execute(sql`
    SELECT DISTINCT abonado_id AS "abonadoId"
    FROM bookings
    WHERE tenant_id = ${tenantId}
      AND id IN (${idList})
      AND abonado_id IS NOT NULL
    ORDER BY abonado_id
  `)) as unknown as Array<{ abonadoId: string }>
  for (const { abonadoId } of abonadoIdRows) {
    await lockAbonadoForCoverage(tenantId, abonadoId, tx)
  }

  // Mismo ORDER BY (`starts_at, id`) que el resto de los locks de turnos.
  const rows = (await tx.execute(sql`
    SELECT b.id, b.court_id, b.abonado_id, b.type, b.status,
           b.price_snapshot, b.deposit_amount, b.deposit_status, b.settlement_id
    FROM bookings b
    WHERE b.tenant_id = ${tenantId}
      AND b.id IN (${idList})
    ORDER BY b.starts_at ASC, b.id ASC
    FOR UPDATE OF b
  `)) as unknown as Array<{
    id: string
    court_id: string
    abonado_id: string | null
    type: string
    status: string
    price_snapshot: number
    deposit_amount: number
    deposit_status: string
    settlement_id: string | null
  }>

  const replay = await resolveCajaReplay(tenantId, input, splitCharges, tx)
  if (replay) {
    // La misma clave sobre otros turnos no es un reenvío: responder éxito daría
    // por cobrados turnos que no entraron en ese saldado.
    if ([...replay.coveredBookingIds].sort().join() !== uniqueIds.join()) {
      throw new SettlementConflictError(chargeConflictMessage(replay.settlement.amount))
    }
    return replay
  }

  if (rows.length !== uniqueIds.length) {
    throw new SettlementValidationError('Alguno de los turnos seleccionados no existe.')
  }

  // Con los turnos ya bloqueados y en una sentencia aparte (ver
  // `filterUnpaidBookings`): dentro del `FOR UPDATE` estas sumas no veían lo que
  // commiteó mientras se esperaba el lock.
  const moneyRows = (await tx.execute(sql`
    SELECT b.id,
           (SELECT w.amount FROM booking_write_offs w WHERE w.booking_id = b.id)::int AS written_off,
           COALESCE(
             (
               SELECT SUM(cf.amount)
               FROM cash_flows cf
               WHERE cf.booking_id = b.id
                 AND cf.tenant_id = b.tenant_id
                 AND cf.type = 'income'
                 AND cf.category = 'booking'
                 AND cf.description <> ('Seña — turno ' || b.id::text)
             ),
             0
           )::int AS charges_total
    FROM bookings b
    WHERE b.tenant_id = ${tenantId}
      AND b.id IN (${idList})
  `)) as unknown as Array<{ id: string; written_off: number | null; charges_total: number }>
  const money = new Map(moneyRows.map((m) => [m.id, m]))

  const courtIds = new Set<string>()
  const balance: BatchBalance = { pendingCents: 0, paidCents: 0 }
  for (const r of rows) {
    if (r.type === 'block') {
      throw new SettlementValidationError('Un bloqueo no se puede marcar como saldado.')
    }
    if (r.status !== 'confirmed' && r.status !== 'completed') {
      throw new SettlementConflictError('Solo se pueden saldar turnos confirmados o jugados.')
    }
    if (r.settlement_id) {
      throw new SettlementConflictError('Alguno de los turnos seleccionados ya estaba saldado.')
    }
    // Un turno dado por perdido no se salda: la plata ya se resignó (booking_write_offs).
    const { written_off: writtenOff, charges_total: chargesTotal } = money.get(r.id)!
    if (writtenOff != null) {
      throw new SettlementConflictError(
        'Alguno de los turnos seleccionados está marcado como "No pagó".',
      )
    }
    const { pending, totalPaid } = summarizeBookingCharges({
      priceSnapshot: r.price_snapshot,
      depositAmount: r.deposit_amount,
      depositStatus: r.deposit_status,
      chargesTotal,
      writtenOff: 0,
    })
    if (pending <= 0 && r.price_snapshot > 0) {
      throw new SettlementConflictError('Alguno de los turnos seleccionados ya está pago.')
    }
    balance.pendingCents += pending
    balance.paidCents += totalPaid
    courtIds.add(r.court_id)
  }
  if (input.paymentOrigin === 'caja') assertBalanceUnchanged(input, balance)

  const singleCourtId = courtIds.size === 1 ? ([...courtIds][0] ?? null) : null
  const ledgerLabel =
    uniqueIds.length === 1 ? 'Turno saldado' : `Saldado conjunto (${uniqueIds.length} turnos)`

  const inserted = await tx
    .insert(bookingSettlements)
    .values({
      tenantId,
      abonadoId: null,
      courtId: singleCourtId,
      kind: 'bookings',
      paymentOrigin: input.paymentOrigin,
      amount: input.amount,
      creditsTotal: null,
      periodStart: null,
      periodEnd: null,
      createdByStaff: staffUserId,
    })
    .returning()

  const settlement = rowToSettlementRow(inserted[0]!)

  if (input.paymentOrigin === 'caja') {
    await chargeSplitPayment(
      tenantId,
      staffUserId,
      splitCharges,
      (_c, i) => ({
        type: 'income',
        category: 'booking',
        description:
          splitCharges.length === 1
            ? ledgerLabel
            : `${ledgerLabel} (${i + 1}/${splitCharges.length})`,
        settlementId: settlement.id,
      }),
      input.clientIdempotencyKey,
      tx,
    )
  }

  const coveredBookingIds = await linkBookingsToSettlement(tenantId, uniqueIds, settlement.id, tx)

  await insertAuditLog(tx, {
    tenantId,
    actorId: staffUserId,
    actorType: 'staff',
    action: 'booking_settlement.created',
    resourceType: 'booking_settlement',
    resourceId: settlement.id,
    metadata: {
      kind: 'bookings',
      paymentOrigin: settlement.paymentOrigin,
      amount: settlement.amount,
      courtId: singleCourtId,
      coveredBookingIds,
    },
  })

  return { settlement, coveredBookingIds }
}

function assertVoidable<
  T extends { payment_origin: 'caja' | 'already_settled'; voided_at: string | null },
>(settlementId: string, row: T | undefined): asserts row is T {
  if (!row) throw new SettlementNotFoundError(settlementId)
  if (row.voided_at) throw new SettlementConflictError('Este saldado ya fue anulado.')
  if (row.payment_origin === 'caja') {
    throw new SettlementValidationError(
      'Este acuerdo tuvo un cobro en Caja y no se deshace desde acá.',
    )
  }
}

/**
 * Lectura previa a `voidSettlement`: cuántos turnos se lleva y de qué acuerdo son.
 * Rechaza lo mismo que la anulación. El filtro de `released_count` tiene que ser el
 * del UPDATE de abajo (lo compara `tests/integration/settlements.test.ts`).
 */
export async function getSettlementVoidScope(
  tenantId: string,
  settlementId: string,
  tx: DbTx,
): Promise<SettlementVoidScope> {
  const rows = (await tx.execute(sql`
    SELECT bs.kind, bs.payment_origin, bs.voided_at, bs.credits_total,
           bs.period_start::text AS period_start,
           COUNT(b.id)::int AS linked_count,
           COUNT(b.id) FILTER (WHERE b.status IN ('confirmed', 'completed'))::int
             AS released_count,
           COUNT(b.id) FILTER (WHERE b.status = 'confirmed' AND b.starts_at > NOW())::int
             AS upcoming_count
    FROM booking_settlements bs
    LEFT JOIN bookings b ON b.settlement_id = bs.id AND b.tenant_id = bs.tenant_id
    WHERE bs.id = ${settlementId} AND bs.tenant_id = ${tenantId}
    GROUP BY bs.id
  `)) as unknown as Array<{
    kind: SettlementVoidScope['kind']
    payment_origin: 'caja' | 'already_settled'
    voided_at: string | null
    credits_total: number | null
    period_start: string | null
    linked_count: number
    released_count: number
    upcoming_count: number
  }>

  const row = rows[0]
  assertVoidable(settlementId, row)

  return {
    kind: row.kind,
    periodStart: row.period_start,
    creditsTotal: row.credits_total,
    linkedCount: row.linked_count,
    releasedCount: row.released_count,
    upcomingCount: row.upcoming_count,
  }
}

/**
 * Deshace un saldado marcado con "Ya estaba saldado" (sin movimiento en Caja).
 * Los cobros reales registrados en Caja no se eliminan desde acá para mantener el arqueo.
 */
export async function voidSettlement(
  tenantId: string,
  settlementId: string,
  staffUserId: string,
  tx: DbTx,
): Promise<void> {
  // Saldado de un turno fijo: primero el abonado (ver `lockAbonadoForCoverage`). Sin
  // esto, la cobertura en curso puede atar un turno al saldado que se está anulando.
  const [owner] = (await tx.execute(sql`
    SELECT abonado_id AS "abonadoId"
    FROM booking_settlements
    WHERE id = ${settlementId} AND tenant_id = ${tenantId}
  `)) as unknown as Array<{ abonadoId: string | null }>
  if (owner?.abonadoId) await lockAbonadoForCoverage(tenantId, owner.abonadoId, tx)

  const rows = (await tx.execute(sql`
    SELECT id, payment_origin, voided_at
    FROM booking_settlements
    WHERE id = ${settlementId} AND tenant_id = ${tenantId}
    FOR UPDATE
  `)) as unknown as Array<{
    id: string
    payment_origin: 'caja' | 'already_settled'
    voided_at: string | null
  }>

  assertVoidable(settlementId, rows[0])

  await enableBookingSettlementUpdate(tx)
  const detached = (await tx.execute(sql`
    UPDATE bookings
    SET settlement_id = NULL
    WHERE tenant_id = ${tenantId}
      AND settlement_id = ${settlementId}
      AND status IN ('confirmed', 'completed')
    RETURNING id
  `)) as unknown as Array<{ id: string }>

  await tx
    .update(bookingSettlements)
    .set({ voidedAt: new Date(), voidedByStaff: staffUserId })
    .where(and(eq(bookingSettlements.id, settlementId), eq(bookingSettlements.tenantId, tenantId)))

  await insertAuditLog(tx, {
    tenantId,
    actorId: staffUserId,
    actorType: 'staff',
    action: 'booking_settlement.voided',
    resourceType: 'booking_settlement',
    resourceId: settlementId,
    metadata: { detachedBookingIds: detached.map((d) => d.id) },
  })
}

/** Resume la cobertura activa (meses saldados y packs con turnos por jugar) de N abonados. */
export async function listAbonadoCoverageByIds(
  tenantId: string,
  abonadoIds: readonly string[],
  tx: DbTx,
): Promise<Map<string, AbonadoCoverageSummary>> {
  const result = new Map<string, AbonadoCoverageSummary>()
  if (abonadoIds.length === 0) return result

  const idList = sql.join(
    abonadoIds.map((id) => sql`${id}::uuid`),
    sql`, `,
  )

  const abonadoRows = (await tx.execute(sql`
    SELECT id, billing_mode, agreed_amount
    FROM abonados
    WHERE tenant_id = ${tenantId} AND id IN (${idList})
  `)) as unknown as Array<{
    id: string
    billing_mode: AbonadoBillingMode
    agreed_amount: number
  }>

  for (const a of abonadoRows) {
    result.set(a.id, {
      abonadoId: a.id,
      billingMode: a.billing_mode,
      agreedAmount: a.agreed_amount,
      coveredMonths: [],
      remainingPackSessions: 0,
      activePackTotalCredits: 0,
      coveredUpcomingCount: 0,
    })
  }

  const settlementRows = (await tx.execute(sql`
    SELECT bs.id, bs.abonado_id, bs.kind, bs.credits_total,
           bs.period_start::text AS period_start,
           COUNT(b.id) FILTER (WHERE b.status IN ('completed', 'no_show'))::int AS consumed_played,
           COUNT(b.id) FILTER (WHERE b.status = 'confirmed')::int AS upcoming_covered
    FROM booking_settlements bs
    LEFT JOIN bookings b ON b.settlement_id = bs.id AND b.tenant_id = bs.tenant_id
    WHERE bs.tenant_id = ${tenantId}
      AND bs.abonado_id IN (${idList})
      AND bs.voided_at IS NULL
    GROUP BY bs.id
    ORDER BY bs.created_at ASC
  `)) as unknown as Array<{
    id: string
    abonado_id: string
    kind: 'monthly' | 'pack'
    credits_total: number | null
    period_start: string | null
    consumed_played: number
    upcoming_covered: number
  }>

  for (const s of settlementRows) {
    const summary = result.get(s.abonado_id)
    if (!summary) continue
    summary.coveredUpcomingCount += s.upcoming_covered

    if (s.kind === 'monthly' && s.period_start) {
      const ym = s.period_start.slice(0, 7)
      if (!summary.coveredMonths.includes(ym)) {
        summary.coveredMonths.push(ym)
      }
    } else if (s.kind === 'pack' && s.credits_total != null) {
      const remaining = Math.max(0, s.credits_total - s.consumed_played)
      if (remaining > 0) {
        summary.remainingPackSessions += remaining
        summary.activePackTotalCredits += s.credits_total
      }
    }
  }

  return result
}
