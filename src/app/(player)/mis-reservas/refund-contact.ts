import { bookingCode } from '@/lib/booking-code'
import { refundStateFor } from '@/modules/bookings/booking.player-card'
import type { RefundContactInfo } from './actions'

/** Lo que `refundContactFor` lee de una fila de la query de `/mis-reservas`. */
export type RefundContactSource = {
  id: string
  /** Día calendario ART en que arranca el turno (≠ `date` si el complejo cierra pasada la medianoche). */
  starts_on: string
  time_start: string
  deposit_amount: number
  refund_status: 'approved' | 'pending' | null
  refund_method: 'mercadopago' | 'cash' | 'transfer' | 'other' | null
  refund_processed_at: Date | string | null
  tenant_name: string
  tenant_whatsapp: string | null
  tenant_phone: string
  tenant_email: string
}

/**
 * Recordatorio de devolución de una reserva ya cancelada. El estado sale de `refundStateFor`
 * (compartido con la app): pendiente mientras la plata no se movió, y confirmada cuando alguien la
 * salda (el complejo tildando, o MercadoPago avisando por webhook que devolvió).
 */
export function refundContactFor(r: RefundContactSource): RefundContactInfo | undefined {
  const refund = refundStateFor(r)
  if (!refund) return undefined
  return {
    amountCents: refund.amountCents,
    state: refund.state,
    settledMethod: refund.method,
    settledAt: refund.settledAt,
    bookingCode: bookingCode(r.id),
    // Día físico (`starts_on`), no el operativo: con `closes_next_day` el turno de 00:00 es del día siguiente.
    dateLabel: r.starts_on.split('-').reverse().slice(0, 2).join('/'),
    timeLabel: r.time_start.slice(0, 5),
    tenantName: r.tenant_name,
    tenantWhatsapp: r.tenant_whatsapp,
    tenantPhone: r.tenant_phone,
    tenantEmail: r.tenant_email,
  }
}
