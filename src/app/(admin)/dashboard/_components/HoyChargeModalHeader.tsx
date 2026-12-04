import { Clock } from 'lucide-react'
import { DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { StatusBadge, type StatusBadgeVisual } from '@/components/ui/status-badge'
import { TONE_TEXT } from '@/lib/status-tone'
import { cn } from '@/lib/utils'

/**
 * Título, hora y estado del turno en el modal de cobro de Hoy. Extraído de
 * `HoyChargeModal` — el badge explica por qué NO hay cobro (esperando seña,
 * ausente, hora de torneo); con cobro disponible, el renglón de arriba ya
 * alcanza.
 */
export function HoyChargeModalHeader({
  name,
  courtName,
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
  timeStart: string
  timeEnd: string
  when: string | null
  /** Se jugó y no se cobró: "Terminó hace N min" va en rojo, con su reloj. */
  late?: boolean
  /** Se muestra solo sin cobro disponible (`!mode` en el caller). */
  showBadge: boolean
  visual: StatusBadgeVisual
  /** El ⋯ (editar, reprogramar), a la izquierda del título. */
  menu?: React.ReactNode
}) {
  return (
    <DialogHeader start={menu}>
      <DialogTitle>{name}</DialogTitle>
      {/* Centrado, cuándo va en su propio renglón: con un separador, al partirse en el teléfono
          quedaba un punto colgando al final del primero. */}
      <DialogDescription className="tabular-nums">
        {courtName} · {timeStart}–{timeEnd}
        {when ? (
          <span
            className={cn(
              'block',
              late &&
                cn('flex items-center justify-center gap-1 font-medium', TONE_TEXT.destructive),
            )}
          >
            {late && <Clock aria-hidden className="h-3.5 w-3.5" />}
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
