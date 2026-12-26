import { buttonVariants } from '@/components/ui/button'
import {
  ArrowCounterClockwiseIcon,
  ArrowUUpLeftIcon,
  CalendarCheckIcon,
  CalendarDotsIcon,
  ChecksIcon,
  DotsThreeIcon,
  MegaphoneIcon,
  MinusCircleIcon,
  PencilSimpleIcon,
  TrashIcon,
  UserMinusIcon,
  XCircleIcon,
} from '@phosphor-icons/react/ssr'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { formatArs } from '@/lib/format'
import { TONE_TEXT } from '@/lib/status-tone'
import type { HoyChargeMenuItems, Item } from './hoy-charge-menu-items'

/**
 * El ⋯ del cobro (Caja Rápida, docs/producto/caja-y-cantina.md): todas las
 * acciones de excepción en un solo lugar, para que el cuerpo del modal sea solo
 * cobrar. Tres grupos: lo del cobro, lo del turno y lo peligroso (en rojo). Ninguna
 * confirma nada desde acá: cada una abre su diálogo de siempre.
 */
export function HoyChargeModalMenu({
  items,
  disabled,
  writeOffCents,
  hasMatchCall = false,
}: {
  items: HoyChargeMenuItems
  disabled: boolean
  /** Lo que se resignaría con "No pagó": va en el texto, para no tocarlo a ciegas. */
  writeOffCents?: number
  /** El turno ya tiene un aviso publicado: la misma opción lo reabre. */
  hasMatchCall?: boolean
}) {
  const row = (item: Item | undefined, icon: React.ReactNode, label: string, danger = false) =>
    item?.onSelect ? (
      <DropdownMenuItem
        onSelect={item.onSelect}
        className={danger ? `gap-2 ${TONE_TEXT.destructive}` : 'gap-2'}
      >
        {icon}
        {label}
      </DropdownMenuItem>
    ) : null

  const charge = [items.writeOff, items.markSettled, items.undoSettled, items.manageAbonado]
  const turn = [items.edit, items.reschedule, items.markNoShow, items.revertNoShow]
  const danger = [items.cancel, items.releaseBlock]
  const has = (group: Array<Item | undefined>) => group.some((i) => i?.onSelect)
  const iconClass = 'h-4 w-4 shrink-0'
  const others = [...charge, ...turn, ...danger]

  return (
    // En la cabecera, a la izquierda (molde 2026-12-04; la X va a la derecha). `modal={false}`:
    // con el default, Radix marca todo el árbol como aria-hidden, incluido el trigger.
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        disabled={disabled}
        aria-label="Más acciones del turno"
        // Solo ícono: círculo gris (10A), 48 px en el teléfono.
        className={buttonVariants({ variant: 'secondary', size: 'icon' })}
      >
        <DotsThreeIcon aria-hidden className="h-5 w-5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-56">
        {row(
          items.matchCall,
          <MegaphoneIcon aria-hidden className={iconClass} />,
          hasMatchCall ? 'Ver el aviso publicado' : 'Buscar rival o jugadores',
        )}
        {has([items.matchCall]) && has(others) && <DropdownMenuSeparator />}
        {row(
          items.writeOff,
          <MinusCircleIcon aria-hidden className={iconClass} />,
          writeOffCents ? `No pagó ${formatArs(writeOffCents)}` : 'No pagó',
        )}
        {/* "Saldado" no se entendía (dueño, 2026-12-06): se dice qué pasó. */}
        {row(
          items.markSettled,
          <ChecksIcon aria-hidden className={iconClass} />,
          'Ya lo pagó antes (mes o pack)',
        )}
        {row(
          items.undoSettled,
          <ArrowUUpLeftIcon aria-hidden className={iconClass} />,
          // Abre "Deshacer saldado", que también deshace un "Saldar varios".
          'Deshacer saldado',
        )}
        {row(
          items.manageAbonado,
          <CalendarCheckIcon aria-hidden className={iconClass} />,
          'Gestionar mes / pack',
        )}
        {has(charge) && has(turn) && <DropdownMenuSeparator />}
        {row(items.edit, <PencilSimpleIcon aria-hidden className={iconClass} />, 'Editar')}
        {row(
          items.reschedule,
          <CalendarDotsIcon aria-hidden className={iconClass} />,
          'Reprogramar',
        )}
        {row(
          items.markNoShow,
          <UserMinusIcon aria-hidden className={iconClass} />,
          'Marcar ausente',
        )}
        {row(
          items.revertNoShow,
          <ArrowCounterClockwiseIcon aria-hidden className={iconClass} />,
          'Deshacer ausencia',
        )}
        {(has(charge) || has(turn)) && has(danger) && <DropdownMenuSeparator />}
        {row(
          items.cancel,
          <XCircleIcon aria-hidden className={iconClass} />,
          'Cancelar reserva',
          true,
        )}
        {row(
          items.releaseBlock,
          <TrashIcon aria-hidden className={iconClass} />,
          'Liberar bloqueo',
          true,
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
