import Link from 'next/link'
import { CaretLeftIcon, CaretRightIcon } from '@phosphor-icons/react/ssr'
import { buttonVariants } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

/**
 * Flechas de día de Caja › Cuentas (decisión del dueño, 2026-09-25). El día de
 * caja cambia al corte del complejo (en el Vagón, a la 01:00, la misma hora en
 * que cierra): sin esto, a la 01:05 la noche que terminó ya no se veía desde
 * ningún lado. "Día siguiente" se apaga en el día de hoy.
 */
export function DayStepper({
  label,
  prevHref,
  nextHref,
  className,
}: {
  label: string
  prevHref: string
  nextHref: string | null
  className?: string
}) {
  // Círculo gris de 48 px (40 px desde `md`): rediseño de botones 2026-12-02, tipo 10A.
  const icon = buttonVariants({ variant: 'secondary', size: 'icon' })
  return (
    <nav aria-label="Día de caja" className={cn('flex items-center gap-1', className)}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Link href={prevHref} aria-label="Día anterior" className={icon}>
            <CaretLeftIcon aria-hidden className="size-5" />
          </Link>
        </TooltipTrigger>
        <TooltipContent>Día anterior</TooltipContent>
      </Tooltip>
      <span
        aria-current="date"
        className="min-w-[8.5rem] text-center text-sm font-medium tabular-nums text-foreground"
      >
        {label}
      </span>
      <Tooltip>
        <TooltipTrigger asChild>
          {nextHref ? (
            <Link href={nextHref} aria-label="Día siguiente" className={icon}>
              <CaretRightIcon aria-hidden className="size-5" />
            </Link>
          ) : (
            // `aria-disabled` y no `disabled`: un botón deshabilitado no recibe el
            // mouse y el tooltip que explica por qué no se abriría nunca. Sin
            // `onClick`, no hace nada.
            <button
              type="button"
              aria-disabled="true"
              aria-label="Día siguiente"
              className={cn(icon, 'cursor-not-allowed opacity-50 hover:bg-secondary')}
            >
              <CaretRightIcon aria-hidden className="size-5" />
            </button>
          )}
        </TooltipTrigger>
        <TooltipContent>{nextHref ? 'Día siguiente' : 'Ya estás en hoy'}</TooltipContent>
      </Tooltip>
    </nav>
  )
}
