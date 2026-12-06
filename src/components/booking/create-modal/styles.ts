import { choiceChipClass } from '@/components/ui/view-switch'
import { cn } from '@/lib/utils'

/**
 * Clases compartidas por los 4 forms de tipo (hallazgo #5, presupuesto de
 * líneas del rediseño 2026-09-14): el mismo `<select>`/campo de sólo lectura
 * de "Empieza"/"Hasta" se repetía literal en Turno, Turno fijo, Evento y
 * Bloqueo.
 */
export const selectClass =
  'h-11 w-full rounded-lg border border-border bg-card px-3 text-base text-foreground md:h-10 md:text-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring'

/**
 * El dato de sólo lectura al lado de un campo ("hasta 18:00 · 1 h"): el alto
 * del select de al lado, para que las dos columnas sigan alineadas, pero sin
 * borde ni fondo. Con la caja del select parecía un campo deshabilitado.
 */
export const readOnlyFieldClass =
  'flex h-11 items-center text-base text-muted-foreground tabular-nums md:h-10 md:text-sm'

/**
 * De a tres en fila: sin circulito y la elegida con tilde (rediseño de botones 2026-12-03). En
 * un tercio del modal "Ya estaba saldado" no entra en un renglón: pasa a dos, nunca se corta.
 */
export function threeInARow(active: boolean): string {
  return cn(
    choiceChipClass(active, { dot: false }),
    'h-auto min-h-12 px-2 text-center leading-tight whitespace-normal md:h-auto md:min-h-10',
  )
}

/**
 * Nombre y teléfono en una fila desde `sm`, con el nombre un poco más ancho ("Nombre o buscá un
 * jugador" entra entero en 480 px). La fila de horario del Turno usa la misma grilla para que las
 * columnas queden alineadas.
 */
export const WHO_GRID = 'grid grid-cols-1 gap-x-3 sm:grid-cols-[minmax(0,1.18fr)_minmax(0,1fr)]'
