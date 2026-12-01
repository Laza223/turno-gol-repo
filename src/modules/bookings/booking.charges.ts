import { sql, type SQL } from 'drizzle-orm'

/**
 * Tarea #8 — "Cobros de turno": resume cuánto se pagó de un booking y cuánto
 * falta. Lógica pura para poder testearla sin DB; el wiring (query + action)
 * la consume con los totales reales.
 *
 * Dinero ya cobrado = seña efectivamente en poder del complejo + cobros de
 * mostrador (cash_flows income vinculados al booking_id). La seña solo cuenta
 * si está `paid` (retenida) o `captured` (quedó para el complejo); `refunded`
 * o `not_required` no son dinero cobrado.
 */
export function summarizeBookingCharges(opts: {
  priceSnapshot: number
  depositAmount: number
  depositStatus: string
  chargesTotal: number
  /** Lo que el staff resignó con "Dar por perdido" (`booking_write_offs`); 0 si no hay. */
  writtenOff: number
  /** Si el turno pertenece a un acuerdo o saldado (`booking_settlements`), el saldo del turno es $ 0. */
  settlementId?: string | null
}): { depositCounted: number; totalPaid: number; pending: number; writtenOff: number } {
  const depositCounted =
    opts.depositStatus === 'paid' || opts.depositStatus === 'captured' ? opts.depositAmount : 0
  const totalPaid = depositCounted + opts.chargesTotal
  // Lo perdido NO es plata cobrada: totalPaid no lo incluye, solo baja lo que falta.
  const pending = opts.settlementId
    ? 0
    : Math.max(0, opts.priceSnapshot - totalPaid - opts.writtenOff)
  return { depositCounted, totalPaid, pending, writtenOff: opts.writtenOff }
}

/**
 * Fragmento SQL del monto dado por perdido de un turno (subquery escalar, 0 si
 * no hay fila). Es EL espejo SQL de `writtenOff` en `summarizeBookingCharges`:
 * todo SQL de saldo lo usa, así el predicado no diverge entre pantallas.
 * `bookingIdCol` es la columna del booking en la query externa (`b.id`).
 *
 * `wo` es un alias reservado de este fragmento: si la query externa usa el mismo,
 * el interno lo tapa, `bookingIdCol` apunta a `booking_write_offs` y la condición
 * queda siempre verdadera (pasó con `w`: el perdido de un turno se restaba a todos).
 */
export function writtenOffCentsSql(bookingIdCol: SQL): SQL {
  return sql`COALESCE((SELECT wo.amount FROM booking_write_offs wo WHERE wo.booking_id = ${bookingIdCol}), 0)`
}

/**
 * ENS-21: marcador determinístico y único por booking para el cash_flow que
 * se inserta al confirmarse un depósito (seña), sea por MP (`handleApproved`,
 * payment.service.ts) o confirmado a mano por el staff en efectivo/transferencia/
 * otro (`confirmManualDepositPayment`, mismo archivo). `getBookingCharges`
 * (reservas/queries.ts) lo usa para EXCLUIR esa fila de "cobros de mostrador":
 * la seña ya se cuenta vía `deposit_status`/`deposit_amount` en
 * `summarizeBookingCharges` de arriba, así que dejarla entrar en `chargesTotal`
 * la duplicaría (contrato exige category='booking' para esa fila, igual que un
 * cobro manual — no hay una columna/categoría propia para diferenciarla sin
 * migración de schema, así que el match exacto de `description`, con el
 * bookingId completo embebido, es la vía de exclusión: mismo idiom que
 * `prepareRefund`'s `description = 'Refund of ' + original.id`, Fix #53).
 * Método-agnóstico a propósito: el `method` real de la fila ya se muestra
 * aparte en la UI (/caja), así que el texto no debe asumir MercadoPago.
 */
/**
 * Prefijo del `description` del reflejo de seña. Exportado aparte para que la
 * reconciliación (INV9) pueda filtrar EN SQL sin duplicar el literal: si el
 * texto cambia, cambian juntos el que se escribe y el que se busca.
 */
export const DEPOSIT_CASHFLOW_DESCRIPTION_PREFIX = 'Seña — turno '

export function depositCashFlowDescription(bookingId: string): string {
  return `${DEPOSIT_CASHFLOW_DESCRIPTION_PREFIX}${bookingId}`
}
