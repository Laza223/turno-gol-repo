'use client'

import type { ActionResult } from '@/shared/types/action-result'
import { useState } from 'react'
import { ProhibitIcon } from '@phosphor-icons/react/ssr'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { RadioChip, RadioChipGroup } from '@/components/ui/radio-chip'
import type { ManualBanDuration } from '@/modules/bans/ban.schema'
import { BAN_REASONS, BAN_REASON_LABELS, type BanReason } from '@/shared/ban-reasons'

export type BanPlayerFn = (
  playerId: string,
  reasonCode: BanReason,
  duration: ManualBanDuration,
) => Promise<ActionResult>

const DURATION_LABELS: Record<ManualBanDuration, string> = {
  '7d': '7 días',
  '30d': '30 días',
  indefinite: 'Permanente',
}

const DURATIONS: ManualBanDuration[] = ['7d', '30d', 'indefinite']

/**
 * Diálogo de ban manual — ÚNICA superficie del producto (🔴 auditoría
 * 2026-08-01 §4.11): usado desde `/jugadores/[playerId]`
 * (`BanPlayerControls`) y desde `/deudas` (`ManualBanDialog`, que antes tenía
 * su propia action sin audit log y precargaba "Deuda incobrable de reserva" +
 * 30 días — reintroducía con un click el modelo no-show=deuda revertido el
 * 2026-07-11). Decisión del dueño 2026-08-01: motivo vacío obligatorio +
 * default 7 días; "Permanente" sigue disponible, nunca sugerido. Desde el
 * 2026-12-01 el motivo es una lista cerrada, sin ninguno preelegido.
 */
export function BanPlayerDialog({
  open,
  onOpenChange,
  playerId,
  playerName,
  banPlayerAction,
  onBanned,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  playerId: string
  playerName?: string
  banPlayerAction: BanPlayerFn
  onBanned?: () => void
}) {
  const [reasonCode, setReasonCode] = useState<BanReason | ''>('')
  const [duration, setDuration] = useState<ManualBanDuration>('7d')

  // El reset vivía en el handler que Radix invoca cuando el DIÁLOGO cambia su
  // propio estado (ESC, click afuera, sus botones) — nunca cuando el padre hace
  // setOpen(true). Abriendo desde afuera reaparecía el motivo y la duración del
  // intento que se había cancelado (🟡 QA 2026-08-13). Reaccionar a la
  // transición de `open` cubre a cualquier caller, no solo al de esta pantalla
  // (el precedente de LinkContactDialog resetea en su botón disparador, y eso
  // deja el bug latente para el próximo que monte el diálogo).
  // Ajuste durante el render (no en un efecto: `react-hooks/set-state-in-effect`
  // lo prohíbe, y con razón — un efecto pintaría un frame con los valores viejos).
  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setReasonCode('')
      setDuration('7d')
    }
  }

  async function handleConfirm(): Promise<ActionResult> {
    if (!reasonCode) return { success: false, error: 'Elegí un motivo.' }
    const res = await banPlayerAction(playerId, reasonCode, duration)
    if (res.success) onBanned?.()
    return res
  }

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Bloquear jugador"
      description={
        playerName ? (
          <>
            <strong className="text-foreground">{playerName}</strong> no va a poder reservar online
            en tu complejo mientras dure el bloqueo.
          </>
        ) : (
          'Este jugador no va a poder reservar online en tu complejo mientras dure el bloqueo.'
        )
      }
      variant="destructive"
      confirmLabel="Bloquear jugador"
      confirmIcon={<ProhibitIcon className="size-4.5" aria-hidden />}
      cancelLabel="Volver"
      onConfirm={handleConfirm}
    >
      <div className="space-y-3">
        <fieldset className="space-y-1.5">
          <legend className="text-xs font-medium text-foreground">Duración</legend>
          <RadioChipGroup
            value={duration}
            onValueChange={(v) => setDuration(v as ManualBanDuration)}
          >
            {DURATIONS.map((d) => (
              <RadioChip key={d} value={d}>
                {DURATION_LABELS[d]}
              </RadioChip>
            ))}
          </RadioChipGroup>
        </fieldset>

        <fieldset className="space-y-1.5">
          <legend className="text-xs font-medium text-foreground">Motivo</legend>
          <RadioChipGroup
            aria-label="Motivo"
            value={reasonCode}
            onValueChange={(v) => setReasonCode(v as BanReason)}
            // Dos columnas también en el celular: en una sola, el diálogo queda más
            // alto que la pantalla.
            className="grid grid-cols-2 gap-1.5 space-y-0"
          >
            {BAN_REASONS.map((r) => (
              <RadioChip key={r} value={r}>
                {BAN_REASON_LABELS[r]}
              </RadioChip>
            ))}
          </RadioChipGroup>
          <p className="text-xs text-muted-foreground">
            Si intenta reservar online, ve este motivo. “Otro motivo” no se muestra.
          </p>
        </fieldset>
      </div>
    </ConfirmDialog>
  )
}
