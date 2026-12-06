'use client'

import { ModalSection } from '@/components/ui/form-field'
import { useRef, useState, useTransition } from 'react'
import * as Sentry from '@sentry/nextjs'
import { ProhibitIcon } from '@phosphor-icons/react/ssr'
import { toast } from '@/hooks/use-toast'
import { formatDateLong } from '@/lib/format'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { choiceChipClass } from '@/components/ui/segmented-control'
import { Summary } from './Summary'
import { durationHours, endTimeOptions } from './time-options'
import { readOnlyFieldClass, selectClass, flushSection } from './styles'
import type { TypeFormProps } from './types'

const REASONS = ['Mantenimiento', 'Cancha cerrada', 'Otro'] as const
type Reason = (typeof REASONS)[number]

/**
 * Bloquear cancha — nadie puede usarla: NUNCA carga plata ni datos de contacto.
 */
export function BloqueoForm({
  slot,
  courtBookings,
  daySlots,
  createBookingAction,
  onClose,
  onSuccess,
  trackConfirmed,
}: TypeFormProps) {
  const reasons: readonly Reason[] = REASONS
  const timeStart = slot.timeStart
  const endOptions = endTimeOptions({ slots: daySlots, startTime: timeStart, courtBookings })
  const [timeEnd, setTimeEnd] = useState(endOptions[0]!)

  const [reason, setReason] = useState<Reason>('Mantenimiento')
  const [customReason, setCustomReason] = useState('')
  const customInputRef = useRef<HTMLInputElement>(null)

  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  function pickReason(next: Reason) {
    setReason(next)
    if (next === 'Otro') setTimeout(() => customInputRef.current?.focus(), 0)
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (isPending) return
    const guestName = reason === 'Otro' ? customReason.trim() : reason
    if (!guestName) {
      setError('Escribí el motivo del bloqueo.')
      return
    }

    const data = {
      courtId: slot.courtId,
      date: slot.date,
      timeStart,
      timeEnd,
      type: 'block' as const,
      guestName,
    }

    setError(null)
    startTransition(async () => {
      try {
        const result = await createBookingAction(data)
        if (!result.success) {
          // Después del await, un set* suelto ya no es parte de la transición: se pintaba un
          // render antes de que `pending` bajara, con los controles todavía deshabilitados.
          startTransition(() => setError(result.error))
          return
        }
        trackConfirmed()
        toast({
          title: 'Cancha bloqueada',
          description: `${slot.courtName} · ${timeStart}–${timeEnd}`,
          variant: 'success',
        })
        onSuccess(result.booking)
      } catch (err) {
        Sentry.captureException(err)
        startTransition(() =>
          setError('No pudimos bloquear la cancha. Revisá tu internet y probá de nuevo.'),
        )
      }
    })
  }

  const durationLabel = `${durationHours(timeStart, timeEnd)} h`

  return (
    <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden lg:flex-row">
      {/* Modal A (formularios, 2026-12-04): cada parte con su título y una línea de lado a lado. */}
      <div className="flex-1 overflow-y-auto">
        <ModalSection title="Motivo" className={flushSection}>
          <div className="flex flex-wrap gap-1.5">
            {reasons.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => pickReason(r)}
                // El mismo chip que "Repetición" y "Precio": un solo lenguaje de
                // "elegido" en todo el modal.
                className={choiceChipClass(reason === r, { dot: false })}
              >
                {r}
              </button>
            ))}
          </div>
          {reason === 'Otro' && (
            <div className="space-y-1.5">
              <Label htmlFor="bloqueo-motivo">Motivo del bloqueo</Label>
              <Input
                ref={customInputRef}
                id="bloqueo-motivo"
                value={customReason}
                onChange={(e) => setCustomReason(e.target.value)}
                maxLength={200}
                placeholder="Ej: Lluvia, arreglo de luces"
              />
            </div>
          )}
        </ModalSection>

        <ModalSection title="Horario" className={flushSection}>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Empieza</Label>
              <p className={readOnlyFieldClass}>{timeStart}</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bloqueo-end">Hasta</Label>
              <select
                id="bloqueo-end"
                className={selectClass}
                value={timeEnd}
                onChange={(e) => setTimeEnd(e.target.value)}
              >
                {endOptions.map((t) => (
                  <option key={t} value={t}>
                    {t} · {durationHours(timeStart, t)} h
                  </option>
                ))}
              </select>
            </div>
          </div>
        </ModalSection>
      </div>

      <Summary
        courtName={slot.courtName}
        dateLabel={formatDateLong(slot.date)}
        timeStart={timeStart}
        timeEnd={timeEnd}
        durationLabel={durationLabel}
        totalCents={null}
        collectedCents={0}
        primaryLabel="Bloquear cancha"
        primaryIcon={<ProhibitIcon aria-hidden />}
        onCancel={onClose}
        isPending={isPending}
        disabled={isPending}
        error={error}
      />
    </form>
  )
}
