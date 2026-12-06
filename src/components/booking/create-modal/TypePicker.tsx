'use client'

import { useId } from 'react'
import * as RadioGroupPrimitive from '@radix-ui/react-radio-group'
import { ClockIcon, ProhibitIcon, RepeatIcon, UsersIcon } from '@phosphor-icons/react/ssr'
import type { Icon } from '@phosphor-icons/react'
import { choiceChipClass, SegmentedControl } from '@/components/ui/segmented-control'
import { cn } from '@/lib/utils'
import type { BookingKind } from './types'

const TYPES: Array<{ value: BookingKind; title: string; hint: string; icon: Icon }> = [
  { value: 'turno', title: 'Turno', hint: 'Una reserva suelta de 1 hora', icon: ClockIcon },
  {
    value: 'fijo',
    title: 'Turno fijo',
    hint: 'Todas las semanas, mismo día y hora',
    icon: RepeatIcon,
  },
  {
    value: 'evento',
    title: 'Evento',
    hint: 'Varias horas: escuelita, torneo, cumpleaños',
    icon: UsersIcon,
  },
  {
    value: 'bloqueo',
    title: 'Bloquear cancha',
    hint: 'Dejar sin uso: lluvia, mantenimiento o cierre',
    icon: ProhibitIcon,
  },
]

/**
 * "¿Qué vas a agendar?" — los 4 tipos del modal único (pages/grilla.md §3bis).
 * Escritorio: columna a la izquierda con ícono + título + una línea. Teléfono:
 * fila de chips arriba (mismo estado, resuelto por CSS — no por un hook).
 */
export function TypePicker({
  value,
  onChange,
}: {
  value: BookingKind
  onChange: (v: BookingKind) => void
}) {
  const hintId = useId()
  const types = TYPES
  return (
    <>
      {/* El mismo margen de 16 px que el formulario de abajo (12 + el `p-1` del
          scroll): pegados al borde de la pantalla, los chips no se leían como
          parte del modal. El `p-1` deja lugar al anillo de foco, que el
          `overflow-x-auto` recortaría. */}
      <div className="px-3 pt-2 lg:hidden">
        <SegmentedControl
          className="flex gap-1.5 overflow-x-auto p-1"
          aria-label="¿Qué vas a agendar?"
          value={value}
          onValueChange={onChange}
          // Píldoras con su ícono; la elegida se tiñe de verde, sin circulito ni tilde: el ícono ya
          // está (rediseño de botones 2026-12-03). 48 px también en tablet: hasta `lg` se toca
          // con el dedo.
          itemClassName={(active) =>
            cn(
              choiceChipClass(active, { dot: false }),
              'flex shrink-0 items-center gap-1.5 whitespace-nowrap before:content-none md:h-12',
            )
          }
          options={types.map((t) => ({
            value: t.value,
            label: (
              <span className="flex items-center gap-1.5">
                <t.icon className="size-4 shrink-0" aria-hidden />
                {t.title}
              </span>
            ),
          }))}
        />
      </div>

      <RadioGroupPrimitive.Root
        value={value}
        onValueChange={(v) => onChange(v as BookingKind)}
        aria-label="¿Qué vas a agendar?"
        className="hidden w-60 shrink-0 flex-col gap-2 border-r border-border p-4 lg:flex"
      >
        <h3 className="px-1 text-sm font-semibold text-foreground">¿Qué vas a agendar?</h3>
        {types.map((t) => (
          <RadioGroupPrimitive.Item
            key={t.value}
            value={t.value}
            // El nombre accesible es solo el título; la línea de ayuda va como
            // descripción (si no, el radio se llama "Turno fijo Todas las…").
            aria-label={t.title}
            aria-describedby={`${hintId}-${t.value}`}
            // Solo la elegida lleva caja (borde `primary` + tinte); las otras son
            // renglones sin borde: cuatro cajas iguales eran ruido alrededor de la
            // única que importa.
            className={cn(
              'group flex items-start gap-2.5 rounded-lg border border-transparent px-3 py-2.5 text-left transition-colors hover:bg-accent',
              'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
              'data-[state=checked]:border-primary data-[state=checked]:bg-primary/5 data-[state=checked]:hover:bg-primary/5 dark:data-[state=checked]:bg-primary/10 dark:data-[state=checked]:hover:bg-primary/10',
            )}
          >
            <t.icon
              className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground group-data-[state=checked]:text-primary"
              aria-hidden
            />
            <span>
              <span className="block text-sm font-semibold text-foreground">{t.title}</span>
              <span id={`${hintId}-${t.value}`} className="block text-xs text-muted-foreground">
                {t.hint}
              </span>
            </span>
          </RadioGroupPrimitive.Item>
        ))}
      </RadioGroupPrimitive.Root>
    </>
  )
}
