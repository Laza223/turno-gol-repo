'use client'

import { useState } from 'react'
import { buttonVariants } from '@/components/ui/button'
import { artTodayStr } from '@/shared/dates/art'
import { DateRangeFields } from './DateRangeFields'
import { toDdMm } from './time-options'

/**
 * El renglón "Todos los lunes · desde hoy, sin fecha de fin" del turno fijo y del evento semanal.
 * La vigencia va en el mismo renglón que el día porque se leen juntos y casi siempre arranca hoy y
 * no termina: no ocupa lugar propio hasta que hace falta. "Cambiar" abre las dos fechas.
 */
export function VigenciaLine({
  heading,
  idPrefix,
  startsOn,
  onStartsOnChange,
  endsOn,
  onEndsOnChange,
  min,
  dayOfWeek,
}: {
  /** "Todos los lunes". */
  heading: string
  idPrefix: string
  startsOn: string
  onStartsOnChange: (v: string) => void
  endsOn: string
  onEndsOnChange: (v: string) => void
  min: string
  dayOfWeek: number
}) {
  const [open, setOpen] = useState(false)
  const title = <span className="font-medium text-foreground">{heading}</span>

  if (open) {
    return (
      <div className="space-y-2">
        <p className="text-sm">{title}</p>
        <DateRangeFields
          idPrefix={idPrefix}
          startsOn={startsOn}
          onStartsOnChange={onStartsOnChange}
          endsOn={endsOn}
          onEndsOnChange={onEndsOnChange}
          min={min}
          dayOfWeek={dayOfWeek}
        />
      </div>
    )
  }

  const from = startsOn === artTodayStr() ? 'desde hoy' : `desde el ${toDdMm(startsOn)}`
  const to = endsOn ? `hasta el ${toDdMm(endsOn)}` : 'sin fecha de fin'
  return (
    <div className="flex items-baseline justify-between gap-2 text-sm">
      <p className="min-w-0">
        {title}
        <span className="text-muted-foreground">
          {' · '}
          {from}, {to}
        </span>
      </p>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={buttonVariants({ variant: 'link', size: 'sm' })}
        aria-label="Cambiar desde cuándo y hasta cuándo"
      >
        Cambiar
      </button>
    </div>
  )
}
