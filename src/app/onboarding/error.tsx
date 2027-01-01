'use client'

import { useEffect } from 'react'
import { captureClientException } from '@/lib/sentry-client'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { SIGNUP_BUTTON_CLASS, SIGNUP_TITLE_CLASS } from './components/signup-style'
import { WizardShell } from './components/WizardShell'

/**
 * Error de un paso del alta. Se dibuja adentro de `layout.tsx` (el marco oscuro, el rail
 * y el progreso siguen ahí), así que va en la misma tarjeta de vidrio que las preguntas.
 * El texto dice lo único que el dueño necesita oír en ese momento: lo cargado no se perdió.
 */
export default function OnboardingError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    captureClientException(error)
  }, [error])

  return (
    <WizardShell>
      <h2 tabIndex={-1} className={SIGNUP_TITLE_CLASS}>
        Se cortó la configuración
      </h2>
      <p role="alert" className="mt-2 text-base text-muted-foreground">
        No pudimos cargar este paso. Lo que ya guardaste está a salvo. Al reintentar volvés donde
        estabas.
      </p>
      <Button className={cn('mt-6 w-full', SIGNUP_BUTTON_CLASS)} onClick={reset}>
        Reintentar
      </Button>
      {error.digest ? (
        <p className="mt-4 text-xs text-muted-foreground">
          Código de referencia <span className="font-mono tabular-nums">{error.digest}</span>
        </p>
      ) : null}
    </WizardShell>
  )
}
