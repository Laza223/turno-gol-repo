import { SealCheckIcon } from '@phosphor-icons/react/ssr'
import type { Icon } from '@phosphor-icons/react'
import type { CSSProperties, ReactNode } from 'react'
import { cn } from '@/lib/utils'
import '@/components/booking/reserva.css'
import '@/components/world/portal-app.css'
import './rival.css'

/** El sello "Reservada en TurnoGol": la etiqueta verde de lugar (`.tag`), no un botón. */
export function StampBadge({ className }: { className?: string }) {
  return (
    <span className={cn('pa-tag gap-1', className)}>
      <SealCheckIcon className="size-3.5" aria-hidden />
      Reservada en TurnoGol
    </span>
  )
}

/**
 * La barra del cupo: crece una vez al entrar en pantalla (`.ri-bar`). Decorativa (`aria-hidden`):
 * quien la usa dice "Ya son X de Y" en texto.
 */
export function CupoBar({
  filled,
  capacity,
  className,
}: {
  filled: number
  capacity: number
  className?: string
}) {
  const fill = capacity > 0 ? Math.min(filled, capacity) / capacity : 0
  return (
    <span aria-hidden className={cn('ri-bar', className)}>
      <i style={{ '--fill': fill } as CSSProperties} />
    </span>
  )
}

/**
 * El callejón sin salida DENTRO de una página: el vacío de vidrio (`.empty`) con la insignia
 * neutra, una línea y la salida. Un solo tratamiento para todos los vacíos.
 */
export function RivalDeadEnd({
  icon: Icon,
  title,
  children,
  actions,
}: {
  icon: Icon
  title: string
  children?: ReactNode
  actions: ReactNode
}) {
  return (
    <section className="rv-empty glass-painted rv-rise">
      <span className="rv-badge rv-badge--neutral" aria-hidden>
        <Icon className="size-8" />
      </span>
      <h2 className="rv-h2">{title}</h2>
      {children && <div className="rv-sub max-w-[36ch]">{children}</div>}
      <div className="mt-3 grid w-full max-w-sm gap-3">{actions}</div>
    </section>
  )
}
