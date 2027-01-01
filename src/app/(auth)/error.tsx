'use client'

import { useEffect } from 'react'
import { SignInIcon } from '@phosphor-icons/react/ssr'
import { captureClientException } from '@/lib/sentry-client'
import { ErrorState } from '@/components/ui/error-state'

/** Error boundary del grupo (auth): login, register, forgot/reset-password, verify. */
export default function AuthError({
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
    <ErrorState
      variant="contained"
      title="No pudimos cargar esta página"
      description="Hubo un problema al cargar esta pantalla. Probá recargar la página."
      digest={error.digest}
      onRetry={reset}
      secondaryHref="/login"
      secondaryLabel="Ir a iniciar sesión"
      secondaryIcon={SignInIcon}
    />
  )
}
