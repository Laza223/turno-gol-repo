'use client'

import { useRef, type ReactNode } from 'react'
import { SheetError, useSheetAction } from './sheet-action'
import { StadiumSheet } from './StadiumSheet'

/**
 * El segundo paso de algo que no se deshace: qué va a pasar, el botón rojo y "Volver", que recibe el
 * foco. Con error queda abierta y lo muestra.
 */
export function ConfirmStepSheet({
  title,
  description,
  confirmLabel,
  pendingLabel,
  action,
  onDone,
  onBack,
}: {
  title: string
  description: ReactNode
  confirmLabel: string
  pendingLabel: string
  action: () => Promise<{ success: true } | { success: false; error: string }>
  onDone: () => void
  /** "Volver", la X y Esc. */
  onBack: () => void
}) {
  const { error, pending, run } = useSheetAction()
  const backRef = useRef<HTMLButtonElement>(null)
  return (
    <StadiumSheet
      open
      onOpenChange={(o) => {
        if (!o) onBack()
      }}
      onOpenAutoFocus={(e) => {
        e.preventDefault()
        backRef.current?.focus()
      }}
      title={title}
      description={description}
    >
      <div className="rs-stack">
        <SheetError error={error} />
        <button
          type="button"
          className="rs-ghost rs-ghost--danger"
          disabled={pending}
          aria-busy={pending}
          onClick={() => run(action, onDone)}
        >
          {pending ? pendingLabel : confirmLabel}
        </button>
        <button ref={backRef} type="button" className="rs-ghost" onClick={onBack}>
          Volver
        </button>
      </div>
    </StadiumSheet>
  )
}
