'use client'

import { cn } from '@/lib/utils'
import { selectClass } from './styles'
import { durationHours } from './time-options'

/**
 * "Desde [17:00] hasta [18:00 · 1 h]" en una fila (Turno fijo, Evento y Bloquear). La hora de
 * inicio arranca en la del cuadrado tocado y se puede cambiar sin cerrar el modal (pedido del
 * dueño, 2026-12-06): ofrece las horas libres de esa cancha ese día.
 */
export function TimeRangeRow({
  idBase,
  timeStart,
  startOptions,
  onStartChange,
  timeEnd,
  endOptions,
  onEndChange,
}: {
  idBase: string
  timeStart: string
  startOptions: string[]
  onStartChange: (t: string) => void
  timeEnd: string
  endOptions: string[]
  onEndChange: (t: string) => void
}) {
  return (
    <div className="flex items-center gap-1.5 sm:gap-2">
      <label htmlFor={`${idBase}-start`} className="shrink-0 text-sm text-foreground">
        Desde
      </label>
      <select
        id={`${idBase}-start`}
        className={cn(selectClass, 'w-[5.75rem] shrink-0 px-2.5 sm:w-28 sm:px-3')}
        value={timeStart}
        onChange={(e) => onStartChange(e.target.value)}
      >
        {startOptions.map((t) => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
      </select>
      <label htmlFor={`${idBase}-end`} className="shrink-0 text-sm text-foreground">
        hasta
      </label>
      <select
        id={`${idBase}-end`}
        className={cn(selectClass, 'min-w-0 flex-1 px-2.5 sm:px-3')}
        value={timeEnd}
        onChange={(e) => onEndChange(e.target.value)}
      >
        {endOptions.map((t) => (
          <option key={t} value={t}>
            {t} · {durationHours(timeStart, t)} h
          </option>
        ))}
      </select>
    </div>
  )
}
