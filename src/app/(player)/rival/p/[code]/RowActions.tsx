'use client'

import { startTransition, useState, useTransition } from 'react'
import { unstable_rethrow } from 'next/navigation'
import { UserMinusIcon, XIcon } from '@phosphor-icons/react/ssr'
import { DecisionButtons } from '@/components/actions/decision-buttons'
import { Button } from '@/components/ui/button'
import { GlassConfirmSheet } from '@/components/world/GlassConfirmSheet'
import { RIVAL_OFFLINE_MESSAGE } from '@/modules/rival/rival-copy'
import type { ActionResult } from '@/shared/types/action-result'

/** Firmas de las Server Actions (por prop, no por import: ver convenciones-stack). */
type DecideAction = (participantId: string, decision: 'accept' | 'decline') => Promise<ActionResult>
type RemoveAction = (participantId: string) => Promise<ActionResult>

/** "Aceptar" y "Esta vez no" de un pedido. "Aceptar" no sale si no hay lugar (`canAccept`). */
export function RequestRowActions({
  participantId,
  canAccept,
  decideAction,
}: {
  participantId: string
  canAccept: boolean
  decideAction: DecideAction
}) {
  const [pending, run] = useTransition()
  const [error, setError] = useState<string | null>(null)
  // Cuál de los dos botones corre: los dos se apagan juntos, pero solo uno lo dice.
  const [running, setRunning] = useState<'accept' | 'decline' | null>(null)

  function decide(decision: 'accept' | 'decline') {
    setError(null)
    setRunning(decision)
    run(async () => {
      try {
        const res = await decideAction(participantId, decision)
        if (!res.success) startTransition(() => setError(res.error))
      } catch (err) {
        unstable_rethrow(err)
        startTransition(() => setError(RIVAL_OFFLINE_MESSAGE))
      } finally {
        startTransition(() => setRunning(null))
      }
    })
  }

  const noLabel = running === 'decline' ? 'Un momento…' : 'Esta vez no'
  return (
    <>
      {/* Sí o no (rediseño de botones 2026-12-02, 4B): dos píldoras mitad y mitad; "Aceptar" va
          verde y sin ícono (Lazar, 2026-12-03). Sin lugar, queda solo "Esta vez no". */}
      {canAccept ? (
        <DecisionButtons
          className="w-full sm:w-80"
          no={{ label: noLabel, onClick: () => decide('decline'), disabled: pending }}
          yes={{
            label: 'Aceptar',
            onClick: () => decide('accept'),
            disabled: pending,
            pending: running === 'accept',
            pendingLabel: 'Aceptando…',
            icon: null,
          }}
        />
      ) : (
        <Button
          type="button"
          variant="secondary"
          disabled={pending}
          aria-busy={running === 'decline'}
          onClick={() => decide('decline')}
        >
          <XIcon aria-hidden />
          {noLabel}
        </Button>
      )}
      {error && (
        <p role="alert" className="rv-err w-full">
          {error}
        </p>
      )}
    </>
  )
}

/** "Sacar" a un confirmado o del banco, con confirmación. */
export function RemoveRowAction({
  participantId,
  name,
  removeAction,
}: {
  participantId: string
  name: string
  removeAction: RemoveAction
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      {/* Peligroso, solo abre la confirmación: contorno rojo con ícono (rediseño 2026-12-02, 5B). */}
      <Button
        type="button"
        variant="destructive"
        onClick={() => setOpen(true)}
        aria-label={`Sacar a ${name}`}
      >
        <UserMinusIcon aria-hidden />
        Sacar
      </Button>
      <GlassConfirmSheet
        open={open}
        onOpenChange={setOpen}
        title={`¿Sacás a ${name}?`}
        description="Su lugar queda libre. Si hay banco, entra el primero."
        confirmLabel="Sí, sacar"
        cancelLabel="No, se queda"
        variant="destructive"
        onConfirm={() => removeAction(participantId)}
      />
    </>
  )
}
