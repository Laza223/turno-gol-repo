import { buttonVariants } from '@/components/ui/button'
import { MoreHorizontal } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { SlotGates } from '@/components/booking/slot-panel/slot-gates'

/**
 * Menú "más acciones" del modal de cobro de Hoy: editar y reprogramar.
 * Extraído de `HoyChargeModal` — solo se monta si hay al menos una de las dos
 * (`hasMenu` en el caller). "Cancelar reserva" es un botón a la vista en
 * `HoyChargeModalActions`: escondido acá, el mostrador no lo encontraba.
 */
export function HoyChargeModalMenu({
  gates,
  isPending,
  onEdit,
  onReschedule,
}: {
  gates: Pick<SlotGates, 'canEdit' | 'canReschedule'>
  isPending: boolean
  onEdit: () => void
  onReschedule: () => void
}) {
  return (
    // A la izquierda del ✕ del diálogo (right-4). `modal={false}` por el mismo
    // motivo que el resto del repo: con el default, Radix marca todo el árbol
    // como aria-hidden, incluido el trigger.
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        disabled={isPending}
        aria-label="Más acciones del turno"
        // Solo ícono: círculo gris (10A), 48 px en el teléfono.
        className={buttonVariants({
          variant: 'secondary',
          size: 'icon',
          className: 'absolute right-11 top-2 md:top-3',
        })}
      >
        <MoreHorizontal aria-hidden className="h-5 w-5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {gates.canEdit && <DropdownMenuItem onSelect={onEdit}>Editar</DropdownMenuItem>}
        {gates.canReschedule && (
          <DropdownMenuItem onSelect={onReschedule}>Reprogramar</DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
