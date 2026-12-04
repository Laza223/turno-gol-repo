import {
  CalendarCheck2,
  CheckCheck,
  CupSoda,
  RotateCcw,
  Trash2,
  Undo2,
  UserX,
  XCircle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { SlotGates } from '@/components/booking/slot-panel/slot-gates'

/**
 * Debajo del cobro, una acción por renglón (rediseño de botones, decisión 2026-12-03): lo
 * secundario en contorno fino y lo peligroso (ausente, cancelar, liberar) en contorno rojo, cada
 * uno con su ícono. Ninguna confirma nada: abren su diálogo.
 */
const ROW = 'w-full'

/**
 * Las acciones secundarias del modal de cobro de Hoy: cantina, marcar
 * ausente, cancelar reserva, liberar bloqueo, deshacer ausencia. Extraído de
 * `HoyChargeModal`.
 */
export function HoyChargeModalActions({
  gates,
  locked,
  error,
  onOpenCanteen,
  onOpenNoShow,
  onOpenCancel,
  onOpenReleaseBlock,
  onRevertNoShow,
  canMarkAlreadySettled = false,
  canUndoSettlement = false,
  canManageAbonado = false,
  onOpenAlreadySettled,
  onOpenUndoSettlement,
  onOpenManageAbonado,
}: {
  gates: Pick<
    SlotGates,
    'canSellCanteen' | 'canMarkNoShow' | 'canCancel' | 'canReleaseBlock' | 'canRevertNoShow'
  >
  locked: boolean
  /** En `no_show` no hay sección de cobro que pinte `error`: es el único lugar
   * del modal que lo muestra (mismo criterio que `SlotActionButtons.tsx`). */
  error: string | null
  onOpenCanteen: () => void
  onOpenNoShow: () => void
  onOpenCancel: () => void
  onOpenReleaseBlock: () => void
  onRevertNoShow: () => void
  canMarkAlreadySettled?: boolean
  canUndoSettlement?: boolean
  canManageAbonado?: boolean
  onOpenAlreadySettled?: () => void
  onOpenUndoSettlement?: () => void
  onOpenManageAbonado?: () => void
}) {
  const hasAny =
    gates.canSellCanteen ||
    gates.canMarkNoShow ||
    canMarkAlreadySettled ||
    canUndoSettlement ||
    canManageAbonado ||
    gates.canCancel ||
    gates.canReleaseBlock ||
    gates.canRevertNoShow
  if (!hasAny) return null

  return (
    // Un solo divisor y las filas pegadas: son el mismo grupo de acciones
    // secundarias, no bloques distintos.
    <div className="flex flex-col gap-2 border-t border-border pt-3">
      {gates.canSellCanteen && (
        <Button
          type="button"
          variant="outline"
          onClick={onOpenCanteen}
          disabled={locked}
          className={ROW}
        >
          <CupSoda aria-hidden />
          Sumar cantina
        </Button>
      )}

      {canManageAbonado && onOpenManageAbonado && (
        <Button
          type="button"
          variant="outline"
          onClick={onOpenManageAbonado}
          disabled={locked}
          className={ROW}
        >
          <CalendarCheck2 aria-hidden />
          Gestionar mes / pack
        </Button>
      )}
      {canMarkAlreadySettled && onOpenAlreadySettled && (
        <Button
          type="button"
          variant="outline"
          onClick={onOpenAlreadySettled}
          disabled={locked}
          className={ROW}
        >
          <CheckCheck aria-hidden />
          Marcar como saldado
        </Button>
      )}
      {canUndoSettlement && onOpenUndoSettlement && (
        <Button
          type="button"
          variant="outline"
          onClick={onOpenUndoSettlement}
          disabled={locked}
          className={ROW}
        >
          <Undo2 aria-hidden />
          Deshacer saldado
        </Button>
      )}

      {gates.canMarkNoShow && (
        <Button
          type="button"
          variant="destructive"
          onClick={onOpenNoShow}
          disabled={locked}
          className={ROW}
        >
          <UserX aria-hidden />
          Marcar ausente
        </Button>
      )}

      {/* A la vista y no en el menú ⋯: escondido ahí, el mostrador no lo
          encontraba. El motivo obligatorio lo pide `SlotCancelDialog`. */}
      {gates.canCancel && (
        <Button
          type="button"
          variant="destructive"
          onClick={onOpenCancel}
          disabled={locked}
          className={ROW}
        >
          <XCircle aria-hidden />
          Cancelar reserva
        </Button>
      )}

      {gates.canReleaseBlock && (
        <Button
          type="button"
          variant="destructive"
          onClick={onOpenReleaseBlock}
          disabled={locked}
          className={ROW}
        >
          <Trash2 aria-hidden />
          Liberar bloqueo
        </Button>
      )}

      {gates.canRevertNoShow && (
        <>
          <Button
            type="button"
            variant="outline"
            onClick={onRevertNoShow}
            disabled={locked}
            className={ROW}
          >
            <RotateCcw aria-hidden />
            Deshacer ausencia
          </Button>
          {error && (
            <p role="alert" className="mt-1 text-xs text-red-700 dark:text-red-300">
              {error}
            </p>
          )}
        </>
      )}
    </div>
  )
}
