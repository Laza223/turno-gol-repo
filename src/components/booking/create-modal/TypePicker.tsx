'use client'

import { SegmentedControl } from '@/components/ui/segmented-control'
import { VIEW_SWITCH_TRACK, viewSwitchItemClass } from '@/components/ui/view-switch'
import { cn } from '@/lib/utils'
import type { BookingKind } from './types'

const TYPES: Array<{ value: BookingKind; label: string }> = [
  { value: 'turno', label: 'Turno' },
  { value: 'fijo', label: 'Turno fijo' },
  { value: 'evento', label: 'Evento' },
  { value: 'bloqueo', label: 'Bloquear' },
]

/**
 * Qué se agenda: una barra de cuatro, sin descripciones (Nueva reserva en una columna, decisión
 * del dueño del 2026-12-06). Es el mismo segmento de "Día · Semana · Lista": cambiar de tipo es
 * cambiar de vista del mismo alta, no elegir un dato.
 */
export function TypePicker({
  value,
  onChange,
}: {
  value: BookingKind
  onChange: (v: BookingKind) => void
}) {
  return (
    <div className="shrink-0 px-5 pt-3 md:px-6">
      <SegmentedControl
        className={cn(VIEW_SWITCH_TRACK, 'w-full')}
        aria-label="Qué vas a agendar"
        value={value}
        onValueChange={onChange}
        itemClassName={(active) =>
          cn(viewSwitchItemClass(active), 'flex-1 justify-center px-2 lg:px-2')
        }
        options={TYPES}
      />
    </div>
  )
}
