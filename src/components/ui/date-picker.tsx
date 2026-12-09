'use client'

import { useState, useMemo } from 'react'
import { CalendarBlankIcon, XIcon } from '@phosphor-icons/react/ssr'
import { cn } from '@/lib/utils'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { MonthGrid } from '@/components/ui/month-grid'

type Props = {
  id?: string
  value: string // YYYY-MM-DD
  onChange: (value: string) => void
  min?: string // YYYY-MM-DD
  allowedDayOfWeek?: number // 0=Domingo, 1=Lunes, ..., 6=Sábado
  placeholder?: string
  className?: string
  'aria-invalid'?: boolean
  'aria-describedby'?: string
}

export default function DatePicker({
  id,
  value,
  onChange,
  min,
  allowedDayOfWeek,
  placeholder = 'Seleccionar fecha',
  className,
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedBy,
}: Props) {
  const [open, setOpen] = useState(false)

  function selectDay(dateStr: string) {
    onChange(dateStr)
    setOpen(false)
  }

  const formattedDisplay = useMemo(() => {
    if (!value) return ''
    const [y, m, d] = value.split('-')
    return `${d}/${m}/${y}`
  }, [value])

  // Deshabilitar días menores que 'min' o que no coincidan con allowedDayOfWeek (0=Domingo, 1=Lunes, etc.)
  const isDateDisabled = (dateStr: string) => {
    if (min && dateStr < min) return true
    if (allowedDayOfWeek !== undefined && allowedDayOfWeek !== null && allowedDayOfWeek >= 0) {
      const [y, m, d] = dateStr.split('-').map(Number)
      if (new Date(y, m - 1, d).getDay() !== allowedDayOfWeek) return true
    }
    return false
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <div className="relative w-full">
        <PopoverTrigger asChild>
          <button
            type="button"
            id={id}
            // `aria-invalid` no vale en un botón (jsx-a11y): el rojo sale de `data-invalid` y el
            // lector de pantalla lee el error por `aria-describedby`.
            data-invalid={ariaInvalid || undefined}
            aria-describedby={ariaDescribedBy}
            className={cn(
              // La caja de un campo del panel (formularios, 2026-12-04): blanca, 44/40 px, esquina de 8 px.
              'h-11 w-full rounded-lg border border-input bg-card text-base text-foreground text-left flex items-center justify-between transition-colors md:h-10 md:text-sm focus-visible:outline-hidden focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring data-invalid:border-destructive',
              className,
              // Paddings de íconos: pr-8 (no 10) para que "dd/mm/aaaa" quepa en
              // columnas angostas de mobile sin truncar (§13.5).
              'pl-10 pr-8',
              // Sin /70: esa opacidad extra sobre --muted-foreground baja el contraste de AA
              // (color-contrast). Full opacity pasa sobre bg-card.
              !value && 'text-muted-foreground',
            )}
          >
            <CalendarBlankIcon
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-primary z-10"
              aria-hidden
            />
            <span className="truncate">{formattedDisplay || placeholder}</span>
          </button>
        </PopoverTrigger>
        {/* Fuera del trigger: <button> dentro de <button> es HTML inválido y
            rompía la hidratación (el "1 error" del dev overlay en la landing). */}
        {value && (
          <button
            type="button"
            onClick={() => onChange('')}
            className="absolute right-1.5 top-1/2 z-10 -translate-y-1/2 flex items-center justify-center min-h-11 min-w-11 md:min-h-9 md:min-w-9 rounded-full text-muted-foreground/60 transition-colors hover:bg-muted/40 hover:text-foreground"
            aria-label="Limpiar fecha"
          >
            <XIcon className="h-3.5 w-3.5" />
          </button>
        )}

        {/* Panel Radix (portaled + collision detection): ya no se clipea bajo
            contenedores con overflow. */}
        <PopoverContent
          align="start"
          sideOffset={6}
          // Radix rinde el Content con role="dialog"; sin nombre accesible axe lo
          // marca (aria-dialog-name) y el lector solo anuncia "diálogo".
          aria-label="Elegir fecha"
          className="w-[280px] rounded-2xl border border-border bg-popover/95 p-4 text-popover-foreground shadow-2xl backdrop-blur-md"
        >
          <MonthGrid value={value} onSelect={selectDay} isDisabled={isDateDisabled} />

          {/* Acciones del pie */}
          <div className="flex items-center justify-between border-t border-border/40 mt-3 pt-3">
            <button
              type="button"
              onClick={() => {
                onChange('')
                setOpen(false)
              }}
              className="min-h-11 md:min-h-8 px-3 text-sm md:text-xs font-semibold text-red-600 dark:text-red-400 hover:underline"
            >
              Borrar
            </button>
            <button
              type="button"
              onClick={() => {
                const today = new Date()
                let y = today.getFullYear()
                let m = today.getMonth()
                let d = today.getDate()

                if (
                  allowedDayOfWeek !== undefined &&
                  allowedDayOfWeek !== null &&
                  allowedDayOfWeek >= 0
                ) {
                  const target = new Date(y, m, d)
                  while (target.getDay() !== allowedDayOfWeek) {
                    target.setDate(target.getDate() + 1)
                  }
                  y = target.getFullYear()
                  m = target.getMonth()
                  d = target.getDate()
                }

                const formatted = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
                onChange(formatted)
                setOpen(false)
              }}
              className="min-h-11 md:min-h-8 px-3 text-sm md:text-xs font-semibold text-primary hover:underline"
            >
              Hoy
            </button>
          </div>
        </PopoverContent>
      </div>
    </Popover>
  )
}
