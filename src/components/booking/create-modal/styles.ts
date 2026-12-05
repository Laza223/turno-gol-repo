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
 * Una parte de los formularios de la Nueva reserva (modal A, formularios 2026-12-04): `ModalSection`
 * sin el margen negativo, porque el cuerpo de estos forms no tiene relleno propio (scrollea y deja
 * el resumen al costado en la compu). Queda alineado con la cabecera del molde.
 */
export const flushSection = 'mx-0 md:mx-0'
