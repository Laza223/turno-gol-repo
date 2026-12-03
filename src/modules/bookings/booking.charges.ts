import { sql, type SQL, type SQLWrapper } from 'drizzle-orm'

// `summarizeBookingCharges` y el texto del reflejo de seña viven en
// `booking-balance.ts` (puro, sin DB). Se re-exportan para no cambiar los imports.
export {
  DEPOSIT_CASHFLOW_DESCRIPTION_PREFIX,
  depositCashFlowDescription,
  summarizeBookingCharges,
} from './booking-balance'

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
 * Qué saldado muestra una pantalla; va en el JOIN a `booking_settlements`. Un
 * ausente o cancelado sigue atado a un saldado anulado (`voidSettlement` no lo
 * puede soltar) y no debe figurar saldado. En uno confirmado o jugado ese vínculo
 * no se genera; si quedó uno viejo, se muestra como lo leen los cobros: saldado.
 */
export function shownSettlementSql(voidedAtCol: SQLWrapper, bookingStatusCol: SQLWrapper): SQL {
  return sql`(${voidedAtCol} IS NULL OR ${bookingStatusCol} IN ('confirmed', 'completed'))`
}
