import { sql, type SQL } from 'drizzle-orm'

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
 */
export function writtenOffCentsSql(bookingIdCol: SQL): SQL {
  return sql`COALESCE((SELECT w.amount FROM booking_write_offs w WHERE w.booking_id = ${bookingIdCol}), 0)`
}
