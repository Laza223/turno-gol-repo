import Link from 'next/link'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { TONE_TEXT, type StatusTone } from '@/lib/status-tone'

export interface ListRowText {
  text: string
  /** Sin tono: el monto va en `foreground` y el estado en gris. */
  tone?: StatusTone
}

/**
 * El renglón de lista del panel en el teléfono (auditoría mobile 2026-12, P7).
 * Es el de los movimientos de Caja, que el dueño eligió como modelo: a la
 * izquierda quién o qué en negrita y una línea gris con el cuándo y el dónde; a
 * la derecha el monto y, abajo, UNA palabra de estado. Toda la fila se toca.
 *
 * Antes había seis renglones distintos contando lo mismo (quién, cuándo, cuánta
 * plata) en otro orden: la Agenda en dos renglones con medio vacío, el historial
 * de la ficha con precio, estado y cobro apilados a la derecha.
 *
 * Va dentro de un `<ul>` con `divide-y`; el `<li>` lo pone este componente, salvo
 * con `item={false}` (cuando la misma fila tiene otra forma en la notebook).
 */
export function ListRow({
  href,
  title,
  subtitle,
  amount,
  status,
  leading,
  below,
  ariaLabel,
  className,
  item = true,
}: {
  href: string
  title: ReactNode
  subtitle?: ReactNode
  amount?: ListRowText
  status?: ListRowText
  /** Ícono chico a la izquierda (el tipo de movimiento, un bloqueo). */
  leading?: ReactNode
  /** Una tercera línea que no es texto (las etiquetas de una persona). */
  below?: ReactNode
  ariaLabel?: string
  className?: string
  item?: boolean
}) {
  const hasRight = Boolean(amount?.text || status?.text)
  const row = (
    <Link
      href={href}
      aria-label={ariaLabel}
      className={cn(
        'flex min-h-14 items-start gap-3 px-4 py-2.5 transition-colors hover:bg-accent/50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
        className,
      )}
    >
      {leading && <span className="mt-0.5 shrink-0 text-muted-foreground">{leading}</span>}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-foreground">{title}</span>
        {subtitle && (
          <span className="block truncate text-xs tabular-nums text-muted-foreground">
            {subtitle}
          </span>
        )}
        {below && <span className="mt-1.5 block">{below}</span>}
      </span>
      {hasRight && (
        <span className="flex shrink-0 flex-col items-end text-right">
          {amount?.text && (
            <span
              className={cn(
                'text-sm tabular-nums',
                amount.tone ? TONE_TEXT[amount.tone] : 'text-foreground',
              )}
            >
              {amount.text}
            </span>
          )}
          {status?.text && (
            <span
              className={cn(
                'text-xs font-medium',
                status.tone ? TONE_TEXT[status.tone] : 'text-muted-foreground',
              )}
            >
              {status.text}
            </span>
          )}
        </span>
      )}
    </Link>
  )
  return item ? <li>{row}</li> : row
}
