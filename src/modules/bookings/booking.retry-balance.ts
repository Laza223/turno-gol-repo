import { moneyCents } from '@/shared/validation/primitives'
import { rejectChangedBalance } from '@/shared/types/action-result'
import { formatArs } from '@/lib/format'
import { WRITTEN_OFF_CHARGE_ERROR } from './booking.write-off'

/**
 * Lo que suma un reintento de cobro de turno a su acción: la plata del turno cuando
 * se mandó por primera vez. En un primer envío no va.
 */
export const retryBalanceFields = {
  expectedPendingCents: moneyCents.optional(),
  expectedPaidCents: moneyCents.optional(),
}

/**
 * Un reintento que nunca había entrado solo se anota si la plata del turno sigue como
 * cuando salió el primer envío: su clave no ve lo que se cobró con OTRA desde otro
 * dispositivo en el medio, y quedaba anotado dos veces. Se llama con la fila del turno
 * bloqueada y la clave ya mirada (sin líneas registradas).
 *
 * Se compara lo que falta Y lo que ya había entrado: lo que falta puede volver al mismo
 * número (otro cobra todo y después sube el precio), lo cobrado no.
 *
 * `null`: no es un reintento o nada cambió, el cobro sigue su camino. Los textos los
 * aprobó el dueño (2026-12-03).
 */
export function rejectIfBalanceChanged(
  retry: { expectedPendingCents?: number; expectedPaidCents?: number },
  now: { pending: number; totalPaid: number; writtenOff: number },
) {
  const { expectedPendingCents, expectedPaidCents = now.totalPaid } = retry
  if (expectedPendingCents === undefined) return null
  if (expectedPendingCents === now.pending && expectedPaidCents === now.totalPaid) return null
  // Dado por perdido no es pago: tiene su propio aviso.
  if (now.pending <= 0 && now.writtenOff > 0) return rejectChangedBalance(WRITTEN_OFF_CHARGE_ERROR)
  const left = now.pending > 0 ? `faltan ${formatArs(now.pending)}` : 'el turno ya está pago'
  return rejectChangedBalance(
    `No anotamos este reintento: el saldo del turno cambió y ahora ${left}. Fijate en Caja si ese cobro ya figura antes de cobrar de nuevo.`,
  )
}
