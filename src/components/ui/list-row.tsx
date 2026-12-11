import Link from 'next/link'
import { useId, type ReactNode } from 'react'
import { CaretRightIcon } from '@phosphor-icons/react/ssr'
import { cn } from '@/lib/utils'
import { TONE_BORDER, TONE_TEXT, type StatusTone } from '@/lib/status-tone'
import { ScrollRegion } from './scroll-region'

export interface ListRowText {
  text: string
  /** Sin tono: el monto va en `foreground` y el estado en gris. */
  tone?: StatusTone
}

/**
 * La franja de 3 px de un renglón (tarjetas y listas, decisión del dueño del 2026-12-05): el
 * color del estado, el mismo idioma que el borde de los turnos en la grilla y que los avisos.
 * Sin tono queda el lugar en transparente, para que todos los renglones arranquen igual.
 */
export function rowStripe(tone?: StatusTone | null): string {
  return cn('border-l-[3px]', tone ? TONE_BORDER[tone] : 'border-l-transparent')
}

/**
 * Los márgenes del renglón con la franja ya descontada: 16 px a los costados (20 desde la
 * compu), 12 arriba y abajo. Lo usan también las filas que se arman a mano (Hoy, las columnas
 * de la compu) para que todo arranque a la misma altura.
 */
export const LIST_ROW_PAD = 'py-3 pl-[13px] pr-4 lg:pl-[17px] lg:pr-5'
/** Lo mismo, sin el alto: el renglón de los botones de una fila con acciones propias. */
const ACTIONS_PAD = 'pb-3 pl-[13px] pr-4 lg:pl-[17px] lg:pr-5'

const HOVER =
  'transition-colors hover:bg-accent/50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring'

/** El texto de la izquierda: quién o qué, la línea gris y, si hay, una tercera línea. */
function RowText({
  title,
  titleAside,
  subtitle,
  below,
}: {
  title: ReactNode
  titleAside?: ReactNode
  subtitle?: ReactNode
  below?: ReactNode
}) {
  return (
    <span className="min-w-0 flex-1">
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="line-clamp-2 min-w-0 break-words text-sm font-semibold text-foreground">
          {title}
        </span>
        {titleAside}
      </span>
      {subtitle && (
        <span className="mt-0.5 line-clamp-2 break-words text-xs tabular-nums text-muted-foreground">
          {subtitle}
        </span>
      )}
      {below && <span className="mt-1.5 block">{below}</span>}
    </span>
  )
}

/** La derecha: el monto (en su color y negrita si tiene tono) y, abajo, la palabra de estado. */
function RowEnd({ amount, status }: { amount?: ListRowText; status?: ListRowText }) {
  if (!amount?.text && !status?.text) return null
  return (
    <span className="flex shrink-0 flex-col items-end gap-0.5 text-right">
      {amount?.text && (
        <span
          className={cn(
            'whitespace-nowrap text-sm tabular-nums',
            amount.tone ? cn(TONE_TEXT[amount.tone], 'font-semibold') : 'text-foreground',
          )}
        >
          {amount.text}
        </span>
      )}
      {status?.text && (
        <span
          className={cn(
            'whitespace-nowrap text-xs font-medium',
            status.tone ? TONE_TEXT[status.tone] : 'text-muted-foreground',
          )}
        >
          {status.text}
        </span>
      )}
    </span>
  )
}

const ROW_CLASS = cn('flex min-h-14 w-full items-start gap-3 text-left', LIST_ROW_PAD)

/** La fila en sí: un link (`href`), un botón (`onClick`) o nada que se toque. */
function RowMain({
  href,
  onClick,
  ariaLabel,
  ariaHaspopup,
  children,
}: {
  href?: string
  onClick?: () => void
  ariaLabel?: string
  ariaHaspopup?: 'dialog'
  children: ReactNode
}) {
  if (href) {
    return (
      <Link href={href} aria-label={ariaLabel} className={cn(ROW_CLASS, HOVER)}>
        {children}
      </Link>
    )
  }
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={ariaLabel}
        aria-haspopup={ariaHaspopup}
        className={cn(ROW_CLASS, HOVER)}
      >
        {children}
      </button>
    )
  }
  return <div className={ROW_CLASS}>{children}</div>
}

/**
 * El renglón de lista del panel (tarjetas y listas, 2026-12-05; antes, auditoría mobile P7).
 * A la izquierda quién o qué en negrita (hasta dos renglones) y una línea gris con el cuándo y
 * el dónde; a la derecha el monto y, abajo, UNA palabra de estado en su color. El estado se
 * repite en la franja de la izquierda: la franja y la palabra lo dicen sin depender del color.
 *
 * Qué se toca:
 * - Con `href` (lleva a otra pantalla) u `onClick` (abre una lista o un detalle), la fila entera
 *   se toca y lleva la flecha.
 * - Con `actions` (los botones de la fila), la fila no se toca y los botones van abajo, en su
 *   renglón; en la compu, en fila a la derecha.
 * - `aside` es lo que va a la derecha de todo (el ⋯ de Equipo).
 *
 * Va dentro de un `<ul>` con `divide-y` (`ListCard` lo arma); el `<li>` lo pone este
 * componente, salvo con `item={false}`.
 */
export function ListRow({
  href,
  onClick,
  title,
  titleAside,
  subtitle,
  amount,
  status,
  tone,
  leading,
  below,
  actions,
  aside,
  ariaLabel,
  ariaHaspopup,
  className,
  item = true,
}: {
  href?: string
  onClick?: () => void
  title: ReactNode
  /** Algo chico al lado del nombre que no es un estado ("Sin cuenta", la marca Plus). */
  titleAside?: ReactNode
  subtitle?: ReactNode
  amount?: ListRowText
  status?: ListRowText
  /** El color de la franja. Sin esto, el del estado; `null`, sin franja. */
  tone?: StatusTone | null
  /** Ícono chico a la izquierda (el tipo de movimiento, un bloqueo). */
  leading?: ReactNode
  /** Una tercera línea que no es texto (las etiquetas de una persona, "Ver el turno"). */
  below?: ReactNode
  /** Los botones propios de la fila: la fila deja de tocarse. */
  actions?: ReactNode
  /** Lo que va a la derecha de todo, en la fila (un menú ⋯). */
  aside?: ReactNode
  ariaLabel?: string
  ariaHaspopup?: 'dialog'
  className?: string
  item?: boolean
}) {
  const Wrapper = item ? 'li' : 'div'
  const stripe = tone === undefined ? status?.tone : tone
  return (
    <Wrapper className={cn(rowStripe(stripe), className)}>
      <RowMain href={href} onClick={onClick} ariaLabel={ariaLabel} ariaHaspopup={ariaHaspopup}>
        {leading && <span className="mt-0.5 shrink-0 text-muted-foreground">{leading}</span>}
        <RowText title={title} titleAside={titleAside} subtitle={subtitle} below={below} />
        <RowEnd amount={amount} status={status} />
        {aside}
        {(href || onClick) && (
          <CaretRightIcon
            aria-hidden
            className="size-5 shrink-0 self-center text-muted-foreground/70"
          />
        )}
      </RowMain>
      {actions && (
        <div className={cn('grid gap-2 lg:flex lg:flex-wrap lg:justify-end', ACTIONS_PAD)}>
          {actions}
        </div>
      )}
    </Wrapper>
  )
}

/** La tarjeta de una lista (tarjetas y listas, 2026-12-05): tarjeta de trabajo, sin `.card-premium`. */
export const LIST_CARD = 'overflow-hidden rounded-xl border border-border bg-card shadow-xs'

/**
 * La tarjeta que contiene una lista: el título adentro, arriba (Inter 600, 16 px), con el dato
 * chico a la derecha y una línea fina debajo; las filas separadas por una línea fina. Con
 * `scrollLabel` la lista se recorre adentro (`ScrollRegion`).
 *
 * `children` son los renglones (`ListRow`): van dentro del `<ul>`. Con `bare`, se dibujan tal
 * cual (una lista agrupada, una tabla de la compu).
 */
export function ListCard({
  title,
  meta,
  action,
  toolbar,
  scrollLabel,
  bare,
  headingAs: Heading = 'h2',
  className,
  children,
}: {
  title?: ReactNode
  meta?: ReactNode
  /** Un botón chico a la derecha del título. */
  action?: ReactNode
  /** Lo que va entre el título y la lista (filtros). */
  toolbar?: ReactNode
  scrollLabel?: string
  bare?: boolean
  headingAs?: 'h2' | 'h3'
  className?: string
  children: ReactNode
}) {
  const id = useId()
  const list = bare ? children : <ul className="divide-y divide-border">{children}</ul>
  return (
    <section aria-labelledby={title ? id : undefined} className={cn(LIST_CARD, className)}>
      {title && (
        <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border px-4 py-3 lg:px-5">
          <Heading id={id} className="text-base font-semibold text-foreground">
            {title}
          </Heading>
          {(meta || action) && (
            <span className="flex items-center gap-3">
              {meta && <span className="text-sm tabular-nums text-muted-foreground">{meta}</span>}
              {action}
            </span>
          )}
        </header>
      )}
      {toolbar && <div className="border-b border-border px-4 py-3 lg:px-5">{toolbar}</div>}
      {scrollLabel ? <ScrollRegion label={scrollLabel}>{list}</ScrollRegion> : list}
    </section>
  )
}
