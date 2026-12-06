import { SparkleIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/notice'

/**
 * Hint de primera vez (MASTER §7.2): el vacío enseña la primera acción. Se
 * muestra solo cuando el día está abierto, hay canchas y aún no hay reservas.
 */
export function FirstBookingHint({ onDismiss }: { onDismiss: () => void }) {
  return (
    <Notice
      tone="info"
      role="note"
      icon={SparkleIcon}
      action={
        // Botón de texto, subrayado (rediseño de botones 2026-12-03, 11A).
        <Button type="button" variant="link" size="sm" className="shrink-0" onClick={onDismiss}>
          Entendido
        </Button>
      }
    >
      Tocá cualquier horario libre para cargar tu primera reserva.
    </Notice>
  )
}
