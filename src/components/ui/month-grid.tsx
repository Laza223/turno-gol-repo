'use client'

import { useMemo, useState } from 'react'
import { CaretLeftIcon, CaretRightIcon } from '@phosphor-icons/react/ssr'
import { cn } from '@/lib/utils'
import { capitalizeFirst } from '@/lib/format'
import { artTodayStr } from '@/shared/dates/art'

const MONTH_NAMES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
]

/** Lunes primero, convención AR. */
const WEEKDAYS = ['L', 'M', 'X', 'J', 'V', 'S', 'D']

/**
 * Primer día del mes de un `YYYY-MM-DD`, o del mes en curso (en Argentina, no el del aparato) si
 * no hay valor. Fuera del componente: adentro sería una lectura del reloj en scope de render.
 */
function monthStartOf(value: string | undefined): Date {
  if (value) {
    const [y, m] = value.split('-').map(Number)
    return new Date(y, m - 1, 1)
  }
  const [y, m] = artTodayStr().split('-').map(Number)
  return new Date(y, m - 1, 1)
}

const pad = (n: number) => String(n).padStart(2, '0')

/**
 * El calendario de un mes: flechas de mes, los días de la semana y los días. Lo comparten el
 * campo de fecha (`DatePicker`) y el selector de la barra (`PeriodPicker`, encabezados
 * 2026-12-06). Las fechas entran y salen como `YYYY-MM-DD`, sin zona horaria.
 */
export function MonthGrid({
  value,
  onSelect,
  isDisabled,
}: {
  value: string
  onSelect: (date: string) => void
  isDisabled?: (date: string) => boolean
}) {
  // Mes visible: estado propio porque se navega con las flechas, pero sigue al `value` cuando
  // cambia desde afuera. El ajuste va durante el render comparando con el valor anterior, no en
  // un efecto: con el efecto, React pintaba un frame con el mes viejo en cada cambio externo.
  const [viewDate, setViewDate] = useState(() => monthStartOf(value))
  const [lastValue, setLastValue] = useState(value)
  if (value !== lastValue) {
    setLastValue(value)
    if (value) setViewDate(monthStartOf(value))
  }

  const year = viewDate.getFullYear()
  const month = viewDate.getMonth()

  const { days, prevEmptySlots } = useMemo(() => {
    // El getDay() de JS cuenta desde el domingo; acá el lunes es el índice 0.
    const firstDayIndex = (new Date(year, month, 1).getDay() + 6) % 7
    const totalDays = new Date(year, month + 1, 0).getDate()
    return {
      prevEmptySlots: Array.from({ length: firstDayIndex }),
      days: Array.from({ length: totalDays }, (_, i) => i + 1),
    }
  }, [year, month])

  const navButton =
    'flex items-center justify-center min-h-11 min-w-11 md:min-h-9 md:min-w-9 rounded-lg border border-border/40 hover:bg-accent hover:text-accent-foreground transition-colors'

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <button
          type="button"
          onClick={() => setViewDate(new Date(year, month - 1, 1))}
          className={navButton}
          aria-label="Mes anterior"
        >
          <CaretLeftIcon className="h-4 w-4" />
        </button>
        {/* Mayúscula solo en el mes: el `capitalize` de CSS ponía "Septiembre De 2026". */}
        <span className="text-sm font-semibold">{`${capitalizeFirst(MONTH_NAMES[month] ?? '')} de ${year}`}</span>
        <button
          type="button"
          onClick={() => setViewDate(new Date(year, month + 1, 1))}
          className={navButton}
          aria-label="Mes siguiente"
        >
          <CaretRightIcon className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center mb-1">
        {WEEKDAYS.map((d) => (
          <span key={d} className="text-xs font-semibold text-muted-foreground/75 py-1">
            {d}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1 text-center">
        {prevEmptySlots.map((_, idx) => (
          <span key={`empty-${idx}`} className="py-1.5" />
        ))}
        {days.map((day) => {
          const dateStr = `${year}-${pad(month + 1)}-${pad(day)}`
          const isSelected = value === dateStr
          const disabled = isDisabled?.(dateStr) ?? false
          return (
            <button
              key={day}
              type="button"
              onClick={() => onSelect(dateStr)}
              disabled={disabled}
              className={cn(
                'text-xs min-h-11 md:min-h-9 flex items-center justify-center font-medium rounded-lg transition-all duration-150',
                isSelected
                  ? 'bg-primary text-primary-foreground shadow-xs font-semibold'
                  : 'hover:bg-accent hover:text-accent-foreground text-foreground/90',
                disabled && 'opacity-25 pointer-events-none',
              )}
            >
              {day}
            </button>
          )
        })}
      </div>
    </div>
  )
}
