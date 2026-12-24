'use client'

import { useState } from 'react'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { RadioChip, RadioChipGroup } from '@/components/ui/radio-chip'
import type { SuspensionDays, SuspensionReason } from '@/modules/rival/suspension.types'
import type { ActionResult } from '@/shared/types/action-result'
import { SUSPENSION_REASON_LABELS } from './suspension-labels'

const DAYS: { value: string; days: SuspensionDays; label: string }[] = [
  { value: '7', days: 7, label: '7 días' },
  { value: '30', days: 30, label: '30 días' },
  { value: 'open', days: null, label: 'Hasta que la levantes' },
]

/** Suspender en RIVAL: por cuánto y por qué. Nada viene elegido, para que no salga de memoria. */
export function SuspendDialog({
  name,
  onClose,
  onSuspend,
}: {
  name: string
  onClose: () => void
  onSuspend: (days: SuspensionDays, reason: SuspensionReason) => Promise<ActionResult>
}) {
  const [days, setDays] = useState('')
  const [reason, setReason] = useState<SuspensionReason | ''>('')
  const chosen = DAYS.find((d) => d.value === days)

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={`Suspender a ${name} en RIVAL`}
      consequences={[
        'No puede armar, sumarse, publicar ni postularse.',
        'Sus avisos dejan de verse y sus pedidos sin contestar se cancelan. Lo ya armado sigue y se puede bajar.',
        'Sus reservas no cambian.',
        'Ve el motivo y hasta cuándo.',
      ]}
      confirmLabel="Suspender"
      variant="destructive"
      disableConfirm={!chosen || reason === ''}
      onConfirm={async () => {
        if (!chosen || reason === '')
          return { success: false, error: 'Elegí por cuánto y por qué.' }
        const res = await onSuspend(chosen.days, reason)
        if (res.success) onClose()
        return res
      }}
    >
      <div className="space-y-4">
        <div className="space-y-2">
          <p id="suspend-days" className="text-sm font-medium text-foreground">
            Por cuánto
          </p>
          <RadioChipGroup aria-labelledby="suspend-days" value={days} onValueChange={setDays}>
            {DAYS.map((d) => (
              <RadioChip key={d.value} value={d.value}>
                {d.label}
              </RadioChip>
            ))}
          </RadioChipGroup>
        </div>
        <div className="space-y-2">
          <p id="suspend-reason" className="text-sm font-medium text-foreground">
            Por qué
          </p>
          <RadioChipGroup
            aria-labelledby="suspend-reason"
            value={reason}
            onValueChange={(v) => setReason(v as SuspensionReason)}
          >
            {Object.entries(SUSPENSION_REASON_LABELS).map(([value, label]) => (
              <RadioChip key={value} value={value}>
                {label}
              </RadioChip>
            ))}
          </RadioChipGroup>
        </div>
      </div>
    </ConfirmDialog>
  )
}
