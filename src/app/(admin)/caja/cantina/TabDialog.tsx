'use client'

import { useState, useTransition } from 'react'
import { useMutationRefresh } from '@/hooks/use-mutation-refresh'
import { NotebookPen } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatArs } from '@/lib/format'
import { toast } from '@/hooks/use-toast'
import type { UnconfirmedSubmit } from '@/hooks/use-unconfirmed-submit'
import { UnconfirmedRetry } from '@/components/admin/UnconfirmedRetry'
import type { CreateTabAction } from './TicketPanel'
import type { TicketLine } from './ticket-lib'

/** Un fiado que salió: lo que se reenvía si la respuesta no vuelve. */
export type TabAttempt = {
  debtorName: string
  lines: { productId: string; qty: number }[]
  total: number
  /** Anotado a un turno (migr. 116) y no fiado de una persona: cambia solo el aviso de reintento. */
  forBooking?: boolean
}

/**
 * "Anotáselo al capitán": una sola pregunta, a nombre de quién.
 *
 * Ya no pide una nota libre. Era un campo de texto abierto sobre una persona,
 * que es exactamente lo que la Ley 25.326 pone bajo el derecho de acceso del
 * titular: lo que un cliente puede pedir y leer se controla en el origen, no
 * después. Es la misma razón por la que se eliminó `abonados.notes`.
 *
 * La columna `canteen_tabs.note` sigue en la base con lo ya cargado; esta
 * pantalla simplemente dejó de escribirla.
 */
export function TabDialog({
  open,
  onOpenChange,
  lines,
  total,
  createTabAction,
  attempt,
  onSuccess,
  onDiscard,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  lines: TicketLine[]
  total: number
  createTabAction: CreateTabAction
  /**
   * Vive en TicketPanel y no acá: mientras no se sepa si el fiado entró, el
   * ticket no se puede cobrar ni tocar (esas líneas pueden ya estar anotadas).
   */
  attempt: UnconfirmedSubmit<TabAttempt>
  onSuccess: () => void
  /** Abandonar el intento rechazado: lo hace el ticket, que además se vacía. */
  onDiscard: () => void
}) {
  const refresh = useMutationRefresh()
  const [debtorName, setDebtorName] = useState('')
  const [tabError, setTabError] = useState<string | null>(null)
  const [tabPending, startTabTransition] = useTransition()
  const retry = attempt.retryPayload

  // Se re-inicializa en cada apertura, en RENDER (mismo patrón que
  // FiadosList/SettleTabDialog) — no en onOpenChange: ese callback de Radix
  // solo dispara ante triggers INTERNOS del diálogo (Escape, overlay, botón
  // cerrar), nunca cuando el padre cambia `open` directamente desde afuera
  // (TicketPanel hace justamente eso).
  const [lastOpen, setLastOpen] = useState(false)
  if (open && !lastOpen) {
    setLastOpen(true)
    setDebtorName('')
    setTabError(null)
  } else if (!open && lastOpen) {
    setLastOpen(false)
  }

  function handleOpenChange(next: boolean) {
    if (tabPending) return
    onOpenChange(next)
  }

  function submitTab() {
    if (lines.length === 0) return
    const trimmedName = debtorName.trim()
    if (trimmedName === '') {
      setTabError('Escribí a nombre de quién queda el fiado.')
      return
    }
    runTab({
      debtorName: trimmedName,
      lines: lines.map((l) => ({ productId: l.productId, qty: l.qty })),
      total,
    })
  }

  function runTab(payload: TabAttempt) {
    setTabError(null)
    startTabTransition(async () => {
      const res = await attempt.send(payload, (p, clientIdempotencyKey) =>
        createTabAction({ debtorName: p.debtorName, lines: p.lines, clientIdempotencyKey }),
      )
      if (!res) return
      if (res.success) {
        toast({ title: `Fiado anotado a nombre de ${res.debtorName}`, variant: 'success' })
        onSuccess()
        onOpenChange(false)
        refresh()
      } else {
        // Después del await, un set* suelto ya no es parte de la transición: se pintaba un
        // render antes de que `pending` bajara, con los controles todavía deshabilitados.
        startTabTransition(() => setTabError(res.error))
      }
    })
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Anotar fiado</DialogTitle>
        </DialogHeader>
        {retry && (
          <DialogBody>
            <UnconfirmedRetry
              what={`el fiado de ${formatArs(retry.total)} a nombre de ${retry.debtorName}`}
              retryLabel="Reintentar fiado"
              isPending={tabPending}
              onRetry={() => runTab(retry)}
              rejection={attempt.retryRejection}
              onDiscard={onDiscard}
            />
          </DialogBody>
        )}
        <div className="flex min-h-0 flex-1 flex-col" hidden={retry !== null}>
          <DialogBody>
            <div className="space-y-1">
              <Label htmlFor="tab-debtor-name">¿A nombre de quién?</Label>
              <Input
                id="tab-debtor-name"
                value={debtorName}
                onChange={(e) => setDebtorName(e.target.value)}
                placeholder="Ej: Juan (cancha 2, 22:00)"
                maxLength={80}
                disabled={tabPending}
                autoFocus
              />
            </div>
            <p className="text-sm text-muted-foreground">
              El stock sale ahora. La plata entra cuando lo cobrás en Caja, Cuentas, “Fiados sin
              cobrar”.
            </p>
          </DialogBody>
          <DialogFooter>
            {tabError && (
              <p role="alert" className="text-[13px] text-red-700 dark:text-red-300">
                {tabError}
              </p>
            )}
            {/* Anota, no cobra: verde con el ícono en un círculo (rediseño de botones 2026-12-02, 2B). */}
            <Button type="button" onClick={submitTab} disabled={tabPending} className="w-full">
              <NotebookPen aria-hidden />
              {tabPending ? 'Anotando…' : `Anotar fiado · ${formatArs(total)}`}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  )
}
