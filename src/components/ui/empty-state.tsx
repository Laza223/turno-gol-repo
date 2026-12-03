import { cn } from '@/lib/utils'
import type { LucideIcon } from 'lucide-react'

export interface EmptyStateProps {
  icon?: LucideIcon
  illustration?: React.ReactNode // decorative inline SVG; takes precedence over icon
  title: string
  description?: string
  action?: React.ReactNode // typically <Link> or <Button>
  /**
   * "No hay resultados" (una búsqueda o un filtro que no encontró nada): una línea
   * y la salida al lado ("Borrar búsqueda"), sin recuadro ni ícono. La grande es
   * para cuando todavía no hay nada cargado y hay que explicar cómo empezar.
   */
  compact?: boolean
  className?: string
}

/**
 * Pantalla vacía del panel. Desde la auditoría mobile 2026-12 (P11) hay dos
 * tamaños y ninguno lleva el ícono adentro de un cuadradito de color con
 * resplandor: el ícono, si hay, va suelto y en gris. Antes convivían tres
 * recetas (con dibujo, texto pelado sin salida y la de Notificaciones).
 */
export function EmptyState({
  icon: Icon,
  illustration,
  title,
  description,
  action,
  compact = false,
  className,
}: EmptyStateProps) {
  if (compact) {
    return (
      <div
        className={cn(
          'flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm text-muted-foreground',
          className,
        )}
      >
        <p>{title}</p>
        {action}
      </div>
    )
  }

  return (
    <div
      className={cn(
        'card-entrance flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card px-4 py-8 text-center lg:px-6 lg:py-14',
        className,
      )}
    >
      {illustration ? (
        <div className="mb-4" aria-hidden="true">
          {illustration}
        </div>
      ) : Icon ? (
        <Icon className="mb-3 h-8 w-8 text-muted-foreground" aria-hidden="true" />
      ) : null}
      {/* Vive dentro de páginas con un <h1> de PageHeader y sin h2 intermedio
          (courts, abonados, staff, reservas, caja): h2 es el nivel correcto,
          no h3 (heading-order). Donde ya hay un h2 hermano (ej. caja/page.tsx
          "Movimientos del día"), repetir nivel es válido para axe. */}
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
      {description ? (
        <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted-foreground">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-4 lg:mt-6">{action}</div> : null}
    </div>
  )
}
