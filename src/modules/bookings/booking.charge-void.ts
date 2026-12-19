import { sql } from 'drizzle-orm'
import type { DbTx } from '@/shared/db/client'
import { insertAuditLog } from '@/shared/db/audit'
import {
  insertCashFlowReversal,
  isCashFlowReversed,
  lockCashFlow,
} from '@/modules/cashflow/cashflow.service'
import type { CashFlowRow } from '@/modules/cashflow/cashflow.types'
import { BookingValidationError } from './booking.errors'
import { depositCashFlowDescription } from './booking.charges'
import { hasAutoCredit } from './booking.auto-credit'

/**
 * Anular un pago de un turno (Caja Rápida, docs/producto/caja-y-cantina.md).
 *
 * Decisión del dueño: el pago no se borra; se anula con un ASIENTO EN CONTRA (fila
 * negativa que apunta a la original, migr. 125), solo los pagos de la misma noche
 * operativa de caja, con confirmación, y pueden hacerlo el dueño y el encargado.
 *
 * Lo que NO se anula desde acá:
 * - la seña (la pagó el jugador por Mercado Pago, TurnoGol no reembolsa por API);
 * - un turno saldado (su cobro es del acuerdo, no del turno);
 * - un turno con "No pagó" (el perdido se calculó con estos pagos);
 * - un turno que ya se acreditó solo a las 24 h: la clave de esa acreditación es
 *   fija, y reabrir el saldo haría que el cron choque con ella cada hora;
 * - un pago de otra noche: la caja de esa noche ya se contó.
 */

export type VoidWindow = { fromUtc: Date; toUtc: Date }

export type VoidBlockReason =
  | 'no_es_cobro'
  | 'sena'
  | 'saldado'
  | 'no_pago'
  | 'acreditado_solo'
  | 'estado'
  | 'otra_noche'

const VOID_BLOCK_MESSAGE: Record<VoidBlockReason, string> = {
  no_es_cobro: 'Ese pago no se puede anular desde acá.',
  sena: 'La seña no se anula desde acá.',
  saldado: 'Este turno ya está saldado. Sus pagos no se anulan desde acá.',
  no_pago: 'Este turno se cerró con No pagó. Sus pagos no se anulan desde acá.',
  acreditado_solo: 'Este turno ya se acreditó solo a las 24 h. Sus pagos no se anulan desde acá.',
  estado: 'Los pagos de este turno ya no se pueden anular.',
  otra_noche: 'Solo se pueden anular los pagos de esta noche.',
}

type VoidableCharge = Pick<
  CashFlowRow,
  'type' | 'category' | 'description' | 'reversesCashFlowId' | 'settlementId' | 'occurredAt'
> & { bookingId: string | null }

type VoidableBooking = {
  id: string
  status: string
  settlementId: string | null
  writtenOff: boolean
  autoCredited: boolean
}

/**
 * Por qué no se puede anular este pago, o `null` si se puede. Pura: la usan la
 * lectura del historial (para mostrar o no la ×) y la escritura (bajo lock).
 */
export function chargeVoidBlock(
  charge: VoidableCharge,
  booking: VoidableBooking,
  night: VoidWindow,
): VoidBlockReason | null {
  if (
    charge.type !== 'income' ||
    charge.category !== 'booking' ||
    charge.reversesCashFlowId !== null ||
    charge.bookingId !== booking.id
  ) {
    return 'no_es_cobro'
  }
  if (charge.description === depositCashFlowDescription(booking.id)) return 'sena'
  if (charge.settlementId !== null || booking.settlementId !== null) return 'saldado'
  if (booking.writtenOff) return 'no_pago'
  if (booking.autoCredited) return 'acreditado_solo'
  if (booking.status !== 'confirmed' && booking.status !== 'completed') return 'estado'
  const at = charge.occurredAt.getTime()
  if (at < night.fromUtc.getTime() || at >= night.toUtc.getTime()) return 'otra_noche'
  return null
}

/** Si el turno tiene "No pagó". Sentencia aparte, después del lock (ver auto-credit). */
export async function hasWriteOff(tenantId: string, bookingId: string, tx: DbTx): Promise<boolean> {
  const rows = await tx.execute(sql`
    SELECT COUNT(*)::int AS n FROM booking_write_offs
    WHERE tenant_id = ${tenantId} AND booking_id = ${bookingId}
  `)
  return ((rows as unknown as Array<{ n: number }>)[0]?.n ?? 0) > 0
}

/**
 * Anula un pago del turno. Los errores son `BookingValidationError` y se TIRAN: la
 * Server Action los atrapa afuera de `withTenantContext` (rollback real).
 *
 * Orden de locks: primero el turno (el mismo que los cobros y la acreditación
 * automática), después el pago. Lo que no vive en `bookings` ("No pagó", la
 * acreditación, la anulación previa) se relee en sentencias aparte después de los
 * locks: un subselect en el mismo SELECT FOR UPDATE se evalúa con la foto de antes
 * de esperar el lock.
 */
export async function voidBookingCharge(
  tenantId: string,
  staffUserId: string,
  input: { bookingId: string; cashFlowId: string; night: VoidWindow },
  tx: DbTx,
): Promise<{ amount: number; alreadyVoided: boolean }> {
  const { bookingId, cashFlowId, night } = input
  const locked = await tx.execute(sql`
    SELECT id, status, settlement_id AS "settlementId"
    FROM bookings
    WHERE id = ${bookingId} AND tenant_id = ${tenantId}
    FOR UPDATE
  `)
  const booking = (
    locked as unknown as Array<{ id: string; status: string; settlementId: string | null }>
  )[0]
  if (!booking) throw new BookingValidationError('No se encontró la reserva.')

  const charge = await lockCashFlow(tenantId, cashFlowId, tx)
  if (!charge || charge.bookingId !== bookingId) {
    throw new BookingValidationError('No se encontró ese pago.')
  }

  // Ya anulado (doble toque, reintento o dos puestos a la vez): éxito sin hacer nada.
  if (await isCashFlowReversed(tenantId, cashFlowId, tx)) {
    return { amount: charge.amount, alreadyVoided: true }
  }

  const block = chargeVoidBlock(
    charge,
    {
      ...booking,
      writtenOff: await hasWriteOff(tenantId, bookingId, tx),
      autoCredited: await hasAutoCredit(tenantId, bookingId, tx),
    },
    night,
  )
  if (block) throw new BookingValidationError(VOID_BLOCK_MESSAGE[block])

  const reversalId = await insertCashFlowReversal(charge, staffUserId, tx)
  // Otro pedido ganó entre el chequeo y el insert (no debería pasar con el lock del pago).
  if (!reversalId) return { amount: charge.amount, alreadyVoided: true }

  await insertAuditLog(tx, {
    tenantId,
    actorId: staffUserId,
    actorType: 'staff',
    action: 'booking.charge_voided',
    resourceType: 'booking',
    resourceId: bookingId,
    metadata: {
      cashFlowId,
      reversalId,
      amountCents: charge.amount,
      method: charge.method,
      team: charge.bookingTeam,
      playerCount: charge.bookingPlayerCount,
    },
  })
  return { amount: charge.amount, alreadyVoided: false }
}
