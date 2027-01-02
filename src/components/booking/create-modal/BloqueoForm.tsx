'use client'

import { useRef, useState, useTransition } from 'react'
import { captureClientException } from '@/lib/sentry-client'
import { ProhibitIcon } from '@phosphor-icons/react/ssr'
import { toast } from '@/hooks/use-toast'
import { DialogBody } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { cn } from '@/lib/utils'
import { tickChip } from './styles'
import { FormFooter } from './FormFooter'
import { TimeRangeRow } from './TimeRangeRow'
import { endTimeOptions, freeRunsOfDay } from './time-options'
import type { TypeFormProps } from './types'

const REASONS = ['Lluvia', 'Mantenimiento', 'Cancha cerrada', 'Otro'] as const
type Reason = (typeof REASONS)[number]

/** "18:00", "18:00 y 20:00", "18:00, 20:00 y 22:00". */
function joinTimes(times: string[]): string {
  if (times.length <= 1) return times[0] ?? ''
  return `${times.slice(0, -1).join(', ')} y ${times[times.length - 1]}`
}

/**
 * Bloquear cancha — nadie puede usarla: NUNCA carga plata ni datos de contacto. "Lluvia" viene
 * elegido para que bloquear sea un toque. "Todo el día" bloquea las horas libres de la cancha hasta
 * el cierre y deja los turnos agendados como están (decisión del dueño, 2026-12-06).
 */
export function BloqueoForm({
  slot,
  timeStart,
  onTimeStartChange,
  startOptions,
  onWholeDayChange,
  courtBookings,
  daySlots,
  isSlotPast,
  createBookingAction,
  createDayBlockAction,
  onClose,
  onSuccess,
  trackConfirmed,
}: TypeFormProps) {
  const endOptions = endTimeOptions({ slots: daySlots, startTime: timeStart, courtBookings })
  const [timeEnd, setTimeEnd] = useState(endOptions[0]!)

  const [reason, setReason] = useState<Reason>('Lluvia')
  const [customReason, setCustomReason] = useState('')
  const customInputRef = useRef<HTMLInputElement>(null)

  const [wholeDay, setWholeDay] = useState(false)
  const day = freeRunsOfDay({ slots: daySlots, courtBookings, isPast: isSlotPast })
  const firstRun = day.runs[0]
  const lastRun = day.runs[day.runs.length - 1]

  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  function pickReason(next: Reason) {
    setReason(next)
    if (next === 'Otro') setTimeout(() => customInputRef.current?.focus(), 0)
  }

  function handleStartChange(next: string) {
    onTimeStartChange(next)
    const nextEnds = endTimeOptions({ slots: daySlots, startTime: next, courtBookings })
    setTimeEnd(nextEnds[0]!)
  }

  function toggleWholeDay() {
    const next = !wholeDay
    setWholeDay(next)
    onWholeDayChange(next)
    setError(null)
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (isPending) return
    const guestName = reason === 'Otro' ? customReason.trim() : reason
    if (!guestName) {
      setError('Escribí el motivo del bloqueo.')
      return
    }

    if (wholeDay) {
      if (!createDayBlockAction) return
      if (day.runs.length === 0) {
        setError('Esa cancha ya no tiene horas libres ese día.')
        return
      }
      setError(null)
      startTransition(async () => {
        try {
          const result = await createDayBlockAction({
            courtId: slot.courtId,
            date: slot.date,
            reason: guestName,
            runs: day.runs,
          })
          if (!result.success) {
            startTransition(() => setError(result.error))
            return
          }
          trackConfirmed()
          toast({
            title: 'Cancha bloqueada todo el día',
            description: `${slot.courtName} · de ${firstRun!.timeStart} a ${lastRun!.timeEnd}`,
            variant: 'success',
          })
          onSuccess(result.bookings[0])
        } catch (err) {
          captureClientException(err)
          startTransition(() =>
            setError('No pudimos bloquear la cancha. Revisá tu internet y probá de nuevo.'),
          )
        }
      })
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
        captureClientException(err)
        startTransition(() =>
          setError('No pudimos bloquear la cancha. Revisá tu internet y probá de nuevo.'),
        )
      }
    })
  }

  return (
    <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
      <DialogBody className="gap-3.5">
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-foreground">Motivo</p>
          <SegmentedControl
            className="flex flex-wrap gap-1.5"
            aria-label="Motivo"
            value={reason}
            onValueChange={pickReason}
            itemClassName={tickChip}
            options={REASONS.map((r) => ({ value: r, label: r }))}
          />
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
              placeholder="Ej: Arreglo de luces"
            />
          </div>
        )}

        <div className="space-y-1.5">
          <div className="flex min-h-10 items-center justify-between gap-2">
            <p className="text-sm font-medium text-foreground">Horario</p>
            {createDayBlockAction && (
              <button
                type="button"
                aria-pressed={wholeDay}
                onClick={toggleWholeDay}
                className={cn(tickChip(wholeDay), 'shrink-0')}
              >
                Todo el día
              </button>
            )}
          </div>
          {wholeDay ? (
            <>
              <p className="flex h-10 items-center text-sm font-semibold text-foreground tabular-nums">
                {firstRun && lastRun
                  ? `De ${firstRun.timeStart} a ${lastRun.timeEnd}`
                  : 'No quedan horas libres ese día.'}
              </p>
              {day.kept.length > 0 && (
                <p className="text-[13px] leading-snug text-muted-foreground">
                  {day.kept.length === 1
                    ? `El turno de las ${day.kept[0]} queda como está.`
                    : `Los turnos de las ${joinTimes(day.kept)} quedan como están.`}
                </p>
              )}
            </>
          ) : (
            <TimeRangeRow
              idBase="bloqueo"
              timeStart={timeStart}
              startOptions={startOptions}
              onStartChange={handleStartChange}
              timeEnd={timeEnd}
              endOptions={endOptions}
              onEndChange={setTimeEnd}
            />
          )}
        </div>
      </DialogBody>

      <FormFooter
        label={wholeDay ? 'Bloquear todo el día' : 'Bloquear cancha'}
        icon={<ProhibitIcon aria-hidden />}
        tone="neutral"
        onCancel={onClose}
        isPending={isPending}
        disabled={isPending || (wholeDay && day.runs.length === 0)}
        error={error}
      />
    </form>
  )
}
