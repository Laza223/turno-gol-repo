'use client'

import type { ReactNode } from 'react'
import { buttonVariants } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import { formatArs } from '@/lib/format'
import { cn } from '@/lib/utils'

/**
 * El precio en una línea ("Precio $ 40.000 · Cambiar") con un lugar a la derecha para
 * "+ Cobrar ahora". "Cambiar" lo abre en el lugar. Sin precio cargado en la grilla, el campo
 * arranca abierto y es obligatorio. Lo comparten Turno, Turno fijo y Evento: antes eran tres
 * copias del mismo bloque.
 */
export function PriceLine({
  inputId,
  inputLabel,
  prefix,
  unit,
  suggestedCents,
  manualCents,
  onManualChange,
  editing,
  onEditingChange,
  minCents = 0,
  missingHint = 'Este horario no tiene precio cargado. Ingresalo para seguir.',
  aside,
  compact = false,
  extra,
}: {
  inputId: string
  /** Rótulo del campo al editar ("Precio del turno"). */
  inputLabel: string
  /** Lo que va antes del monto en la línea ("Precio"); nada si el monto se explica solo. */
  prefix?: string
  /** Lo que va después del monto ("por turno", "por mes"). */
  unit?: string
  /** El de la grilla, o `null` si ese horario no tiene precio. */
  suggestedCents: number | null
  manualCents: number | null
  onManualChange: (cents: number | null) => void
  editing: boolean
  onEditingChange: (editing: boolean) => void
  minCents?: number
  missingHint?: string
  aside?: ReactNode
  /** Renglón secundario ("Después del pack"): sin el alto de un botón al lado. */
  compact?: boolean
  /** Un link más al lado de "Cambiar" ("Sin costo" en Evento). */
  extra?: ReactNode
}) {
  if (suggestedCents == null || editing) {
    const missing = suggestedCents == null
    return (
      <div className="space-y-1.5">
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <Label htmlFor={inputId}>{inputLabel}</Label>
              {extra}
            </div>
            <MoneyInput
              id={inputId}
              valueCents={missing ? manualCents : (manualCents ?? suggestedCents)}
              onValueChange={onManualChange}
              minCents={missing ? Math.max(1, minCents) : minCents}
              required={missing}
              aria-describedby={missing ? `${inputId}-ayuda` : undefined}
            />
          </div>
          {aside}
        </div>
        {missing && (
          <p id={`${inputId}-ayuda`} className="text-[13px] leading-snug text-muted-foreground">
            {missingHint}
          </p>
        )}
      </div>
    )
  }

  return (
    <div
      className={cn('flex items-center justify-between gap-2', compact ? 'min-h-0' : 'min-h-10')}
    >
      <p className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm">
        {prefix && <span className="text-muted-foreground">{prefix}</span>}
        <span className="text-base font-semibold tabular-nums text-foreground">
          {formatArs(manualCents ?? suggestedCents)}
        </span>
        {unit && <span className="text-[13px] text-muted-foreground">{unit}</span>}
        <button
          type="button"
          onClick={() => onEditingChange(true)}
          className={buttonVariants({ variant: 'link', size: 'sm' })}
        >
          Cambiar
        </button>
        {extra}
      </p>
      {aside}
    </div>
  )
}
