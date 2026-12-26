'use client'

import { useActionState, type ComponentProps } from 'react'
import { SubmitButton } from '@/components/ui/submit-button'
import type { ActionResult } from '@/shared/types/action-result'

/**
 * Un botón de esta página: una Server Action atada desde el servidor y, si falla, el motivo
 * arriba. Al salir bien la página se vuelve a dibujar sola.
 */
export function MatchCallForm({
  action,
  label,
  pendingLabel,
  variant = 'pill',
}: {
  action: () => Promise<ActionResult>
  label: string
  pendingLabel: string
  variant?: Extract<ComponentProps<typeof SubmitButton>['variant'], 'pill' | 'pill-link'>
}) {
  const [state, dispatch] = useActionState<ActionResult | null>(async () => {
    try {
      return await action()
    } catch (err) {
      // `redirect()` viaja como excepción: es de Next, no un corte de red.
      if (err instanceof Error && 'digest' in err) throw err
      return {
        success: false,
        error: 'No pudimos conectarnos. Revisá tu internet y probá de nuevo.',
      }
    }
  }, null)
  return (
    <form action={dispatch} className="grid gap-2">
      {state && !state.success && (
        <p role="alert" className="rv-err text-center">
          {state.error}
        </p>
      )}
      <SubmitButton variant={variant} size="pill" className="w-full" pendingLabel={pendingLabel}>
        {label}
      </SubmitButton>
    </form>
  )
}
