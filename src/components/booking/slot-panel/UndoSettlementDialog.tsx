'use client'

import { useEffect, useState } from 'react'
import { captureClientException } from '@/lib/sentry-client'
import { Notice } from '@/components/ui/notice'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import type { ActionResult } from '@/shared/types/action-result'
import type { SlotPanelActions } from './actions'
import { undoSettlementCopy, type UndoSettlementCopy } from './undo-settlement-copy'

type Props = {
  settlementId: string
  getScopeAction: NonNullable<SlotPanelActions['getSettlementVoidScopeAction']>
  onOpenChange: (open: boolean) => void
  onConfirm: () => Promise<ActionResult>
}

/**
 * La confirmación de "Deshacer saldado" (Hoy, Grilla y detalle de la reserva). La
 * anulación se lleva el saldado entero (un turno, varios, el mes o el pack), así
 * que al abrirse lee cuál es y no deja confirmar hasta poder decirlo. Se monta
 * recién al abrir: cada apertura lee de nuevo.
 */
export function UndoSettlementDialog({
  settlementId,
  getScopeAction,
  onOpenChange,
  onConfirm,
}: Props) {
  const [copy, setCopy] = useState<UndoSettlementCopy | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const res = await getScopeAction({ settlementId })
        if (!alive) return
        if (res.success) setCopy(undoSettlementCopy(res.scope))
        else setLoadError(res.error)
      } catch (err) {
        captureClientException(err)
        if (!alive) return
        setLoadError('No pudimos revisar qué se va a deshacer. Cerrá y probá de nuevo.')
      }
    })()
    return () => {
      alive = false
    }
  }, [settlementId, getScopeAction])

  return (
    <ConfirmDialog
      open
      onOpenChange={onOpenChange}
      title={copy?.title ?? 'Deshacer saldado'}
      description={
        copy ? (
          <p>{copy.description}</p>
        ) : loadError ? (
          <Notice tone="error">{loadError}</Notice>
        ) : (
          <p role="status">Revisando qué se va a deshacer…</p>
        )
      }
      consequences={copy?.consequences}
      confirmLabel={copy?.confirmLabel ?? 'Deshacer saldado'}
      cancelLabel="Volver"
      disableConfirm={!copy}
      onConfirm={onConfirm}
    />
  )
}
