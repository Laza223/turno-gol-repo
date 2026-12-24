'use client'

import { useState, type ReactNode } from 'react'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { isPriceFarAbove } from '@/lib/booking/pricing'
import { formatArs } from '@/lib/format'
import type { AbonadoBillingMode } from '@/modules/settlements/settlement.types'

export type PriceCheck = {
  /** Lo que escribió el staff. `null` = no tocó el precio. */
  cents: number | null
  /** Lo que sale según la cancha y el horario. `null` = no se puede calcular. */
  referenceCents: number | null
  /** Lo que sigue al monto escrito (" por turno", " por mes"). */
  unit?: string
  /** Lo que va antes del monto de referencia ("este horario sale"). */
  subject: string
  /** Una oración más al final. */
  note?: string
}

export function slotsSubject(hours: number): string {
  return hours === 1 ? 'este horario sale' : `estas ${hours} horas salen`
}

/** Los precios a revisar de un turno fijo, según cómo paga. */
export function abonadoPriceChecks({
  billingMode,
  sessionCents,
  agreedCents,
  referenceCents,
  packCredits,
  hours,
}: {
  billingMode: AbonadoBillingMode
  sessionCents: number | null
  /** Precio del mes o total del pack. */
  agreedCents: number | null
  /** Lo que sale UN turno en esa cancha, ese día y horario. */
  referenceCents: number | null
  packCredits: number
  hours: number
}): PriceCheck[] {
  const times = (n: number) => (referenceCents == null ? null : referenceCents * n)
  const session: PriceCheck = {
    cents: sessionCents,
    referenceCents,
    unit: ' por turno',
    subject: slotsSubject(hours),
  }
  if (billingMode === 'per_session') return [session]
  if (billingMode === 'monthly') {
    // El mes se compara contra 4 turnos, que es lo que el formulario propone.
    return [
      {
        cents: agreedCents,
        referenceCents: times(4),
        unit: ' por mes',
        subject: '4 turnos de este horario salen',
      },
    ]
  }
  return [
    {
      cents: agreedCents,
      referenceCents: times(packCredits),
      unit: ' el pack',
      subject: `${packCredits} turnos de este horario salen`,
    },
    session,
  ]
}

/**
 * Pregunta antes de guardar un precio muy por encima del de la cancha. No bloquea: al confirmar
 * sigue con el guardado. El `highPriceDialog` se renderiza fuera del `<form>`.
 */
export function useHighPriceConfirm(): {
  confirmIfHigh: (checks: PriceCheck[], proceed: () => void) => void
  highPriceDialog: ReactNode
} {
  const [pending, setPending] = useState<{ check: PriceCheck; proceed: () => void } | null>(null)

  function confirmIfHigh(checks: PriceCheck[], proceed: () => void) {
    const check = checks.find((c) => isPriceFarAbove(c.cents, c.referenceCents))
    if (check) setPending({ check, proceed })
    else proceed()
  }

  const highPriceDialog = pending ? (
    <ConfirmDialog
      open
      onOpenChange={(open) => {
        if (!open) setPending(null)
      }}
      title="¿Está bien el precio?"
      description={`Pusiste ${formatArs(pending.check.cents ?? 0)}${pending.check.unit ?? ''} y ${pending.check.subject} ${formatArs(pending.check.referenceCents ?? 0)}.${pending.check.note ? ` ${pending.check.note}` : ''}`}
      cancelLabel="Corregir"
      confirmLabel="Sí, está bien"
      onConfirm={async () => pending.proceed()}
    />
  ) : null

  return { confirmIfHigh, highPriceDialog }
}
