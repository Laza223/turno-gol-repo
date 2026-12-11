'use client'

import { cn } from '@/lib/utils'
import { FIELD_BOX } from '@/components/ui/form-field'
import { SelectMenu } from '@/components/ui/select-menu'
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
      <SelectMenu
        id={`${idBase}-start`}
        className={cn(FIELD_BOX, 'w-[6.25rem] shrink-0 pl-3 pr-7 tabular-nums sm:w-28')}
        value={timeStart}
        onChange={onStartChange}
        options={startOptions.map((t) => ({ value: t, label: t }))}
      />
      <label htmlFor={`${idBase}-end`} className="shrink-0 text-sm text-foreground">
        hasta
      </label>
      <SelectMenu
        id={`${idBase}-end`}
        className={cn(FIELD_BOX, 'min-w-0 flex-1 pl-3 pr-8 tabular-nums')}
        value={timeEnd}
        onChange={onEndChange}
        options={endOptions.map((t) => ({
          value: t,
          label: `${t} · ${durationHours(timeStart, t)} h`,
        }))}
      />
    </div>
  )
}
