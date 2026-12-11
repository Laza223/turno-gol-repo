import type { HTMLAttributes, ReactNode } from 'react'
import {
  CheckCircleIcon,
  InfoIcon,
  WarningCircleIcon,
  WarningIcon,
} from '@phosphor-icons/react/ssr'
import type { Icon } from '@phosphor-icons/react'
import { TONE_ACCENT, TONE_ICON, type StatusTone } from '@/lib/status-tone'
import { cn } from '@/lib/utils'

/**
 * Aviso del panel (decisión del dueño, 2026-12-04, `docs/decisions/2026-12-04-avisos.md`).
 *
 * Un aviso es blanco: el color va en la franja de la izquierda y en el ícono, el mismo lenguaje
 * que el borde izquierdo de los turnos en la grilla. El fondo de color queda para los estados
 * (`StatusBadge`). No se arman recuadros de color a mano ni texto suelto de color.
 *
 * - `tone`: error (algo no se pudo hacer), warning (conviene saberlo antes de seguir), info (un
 *   dato que ayuda) o success (algo salió bien y conviene que quede a la vista).
 * - Un error se anuncia (`role="alert"`); los demás no interrumpen al lector de pantalla, salvo que
 *   el que lo usa pase otro `role` (por ejemplo `status` para un aviso que aparece solo). La banda
 *   no se anuncia sola aunque sea roja: está en cada pantalla.
 * - `band`: la banda de arriba del panel (pago vencido, confirmá tu mail…). Esquinas de 12 px,
 *   franja de 4 px, título y texto en una línea, y la acción a la derecha desde `sm`.
 */
type NoticeTone = 'error' | 'warning' | 'info' | 'success'

const STATUS: Record<NoticeTone, StatusTone> = {
  error: 'destructive',
  warning: 'warning',
  info: 'info',
  success: 'success',
}

const ICON: Record<NoticeTone, Icon> = {
  error: WarningCircleIcon,
  warning: WarningIcon,
  info: InfoIcon,
  success: CheckCircleIcon,
}

type NoticeProps = Omit<HTMLAttributes<HTMLDivElement>, 'title'> & {
  tone: NoticeTone
  title?: ReactNode
  /** Un link o un botón del rediseño. En la banda va a la derecha; si no, abajo del texto. */
  action?: ReactNode
  /** Un ícono propio cuando dice más que el del tono (el sobre en "Confirmá tu mail"). */
  icon?: Icon
  band?: boolean
}

/** Lo que va adentro del aviso, sin la tarjeta: el ícono, el texto y la acción. */
type NoticeContentProps = {
  glyph: ReactNode
  title?: ReactNode
  action?: ReactNode
  children?: ReactNode
}

/** Banda: título y texto en una línea; la acción a la derecha desde `sm`, abajo en el teléfono. */
function BandContent({ glyph, title, action, children }: NoticeContentProps) {
  return (
    <>
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        {glyph}
        <div className="min-w-0 text-muted-foreground">
          {title ? <span className="font-semibold text-foreground">{title}</span> : null}
          {title && children ? ' ' : null}
          {children}
        </div>
      </div>
      {action ? <div className="flex shrink-0 flex-wrap gap-2 pl-7 sm:pl-0">{action}</div> : null}
    </>
  )
}

/** Cartel: título arriba, texto debajo y la acción al final. */
function CardContent({ glyph, title, action, children }: NoticeContentProps) {
  return (
    <>
      {glyph}
      <div className="min-w-0 flex-1 space-y-1">
        {title ? <p className="font-semibold text-foreground">{title}</p> : null}
        {children ? (
          // Sin título, el texto es el aviso entero: va en el color del texto, no en gris.
          <div className={title ? 'text-muted-foreground' : 'text-foreground'}>{children}</div>
        ) : null}
        {action ? <div className="pt-1.5">{action}</div> : null}
      </div>
    </>
  )
}

/** Un error se anuncia; la banda no, porque es el estado de la cuenta y está en cada pantalla. */
function defaultRole(tone: NoticeTone, band: boolean): 'alert' | undefined {
  return tone === 'error' && !band ? 'alert' : undefined
}

export function Notice({
  tone,
  title,
  action,
  icon,
  band = false,
  role,
  className,
  children,
  ...props
}: NoticeProps) {
  const Icon = icon ?? ICON[tone]
  const status = STATUS[tone]
  const Content = band ? BandContent : CardContent

  return (
    <div
      role={role ?? defaultRole(tone, band)}
      data-notice={tone}
      className={cn(
        'relative flex overflow-hidden border border-border bg-card py-3 pr-3.5 pl-4 text-sm shadow-xs',
        band
          ? 'flex-col gap-2.5 rounded-xl sm:flex-row sm:items-center sm:gap-4'
          : 'gap-3 rounded-lg',
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className={cn('absolute inset-y-0 left-0', band ? 'w-1' : 'w-[3px]', TONE_ACCENT[status])}
      />
      <Content
        glyph={
          <Icon
            className={cn('mt-0.5 size-[18px] shrink-0', TONE_ICON[status])}
            aria-hidden="true"
          />
        }
        title={title}
        action={action}
      >
        {children}
      </Content>
    </div>
  )
}
