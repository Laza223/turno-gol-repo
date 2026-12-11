'use client'

import type { ActionResult } from '@/shared/types/action-result'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { formatArs } from '@/lib/format'
import { METHOD_LABELS } from '@/lib/payment-method'
import type { BookingChargeEntry } from './actions'
import { chargeRowLabel } from './quick-charge'

/**
 * "¿Anular este pago?" (la × de un pago, Caja Rápida, docs/decisions/2026-12-04-caja-rapida.md).
 * La misma confirmación en el modal de cobro y en el detalle de la reserva: dice qué pago
 * es y qué pasa después. Anular no borra nada: queda un asiento en contra y en Caja el
 * pago se ve tachado.
 */
export function VoidChargeDialog({
  target,
  ended,
  onClose,
  onConfirm,
}: {
  /** El pago a anular; `null` = cerrado. */
  target: BookingChargeEntry | null
  /** El turno ya se jugó: lo que vuelve a faltar se acredita solo a las 24 h si nadie lo cobra. */
  ended: boolean
  onClose: () => void
  onConfirm: (entry: BookingChargeEntry) => Promise<ActionResult>
}) {
  const method = target ? METHOD_LABELS[target.method].toLowerCase() : ''
  const tag = target ? chargeRowLabel(target) : null
  return (
    <ConfirmDialog
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title="¿Anular este pago?"
      description={
        target ? `${formatArs(target.amount)} en ${method}${tag ? ` · ${tag}` : ''}.` : undefined
      }
      consequences={[
        'Vuelve a figurar en lo que falta cobrar.',
        'En Caja queda a la vista como anulado.',
        ...(ended
          ? ['Si no se vuelve a cobrar, se anota solo como efectivo a las 24 h de terminado.']
          : []),
      ]}
      confirmLabel="Anular pago"
      cancelLabel="Volver"
      variant="destructive"
      onConfirm={() =>
        target
          ? onConfirm(target)
          : Promise.resolve({ success: false, error: 'Elegí qué pago anular.' })
      }
    />
  )
}
