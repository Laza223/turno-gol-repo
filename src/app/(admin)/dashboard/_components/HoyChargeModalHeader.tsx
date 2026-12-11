import { ClockIcon } from '@phosphor-icons/react/ssr'
import { DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { StatusBadge, type StatusBadgeVisual } from '@/components/ui/status-badge'
import { TONE_TEXT } from '@/lib/status-tone'
import { cn } from '@/lib/utils'

/**
 * Título, cancha, hora y estado del turno en el modal de cobro ("Cancha 1 F7 · 19:00 a
 * 20:00"). Extraído de
 * `HoyChargeModal` — el badge explica por qué NO hay cobro (esperando seña,
 * ausente, hora de torneo); con cobro disponible, el renglón de arriba ya
 * alcanza.
 */
export function HoyChargeModalHeader({
  name,
  courtName,
  courtFormat,
  timeStart,
  timeEnd,
  when,
  late = false,
  showBadge,
  visual,
  menu,
}: {
  name: string
  courtName: string
  /** Fútbol N de la cancha ("F7" al lado del nombre). Sin esto va solo el nombre. */
  courtFormat?: number
  timeStart: string
  timeEnd: string
  when: string | null
  /** Se jugó y no se cobró: "Terminó hace N min" va en rojo, con su reloj. */
  late?: boolean
  /** Se muestra solo sin cobro disponible (`!mode` en el caller). */
  showBadge: boolean
  visual: StatusBadgeVisual
  /** El ⋯ con las excepciones (no pagó, editar, cancelar…), a la izquierda del título. */
  menu?: React.ReactNode
}) {
  return (
    <DialogHeader start={menu}>
      <DialogTitle>{name}</DialogTitle>
      {/* Centrado, cuándo va en su propio renglón: con un separador, al partirse en el teléfono
          quedaba un punto colgando al final del primero. */}
      <DialogDescription className="tabular-nums">
        {courtName}
        {courtFormat ? ` F${courtFormat}` : ''} · {timeStart} a {timeEnd}
        {when ? (
          <span
            className={cn(
              'block',
              late &&
                cn('flex items-center justify-center gap-1 font-medium', TONE_TEXT.destructive),
            )}
          >
            {late && <ClockIcon aria-hidden className="h-3.5 w-3.5" />}
            {when}
          </span>
        ) : null}
      </DialogDescription>
      {showBadge && (
        <div className="flex justify-center pt-2">
          <StatusBadge visual={visual} />
        </div>
      )}
    </DialogHeader>
  )
}
