'use client'

import { useEffect } from 'react'
import { SquaresFourIcon } from '@phosphor-icons/react/ssr'
import { captureClientException } from '@/lib/sentry-client'
import { ErrorState } from '@/components/ui/error-state'

/**
 * Admin panel error boundary. Renders inside the admin shell (sidebar stays),
 * so it's a contained panel rather than a full-screen takeover.
 */
export default function AdminError({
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
      title="No pudimos cargar esta pantalla"
      description="Probá recargar la pantalla. Si sigue fallando, volvé a Hoy."
      digest={error.digest}
      onRetry={reset}
      secondaryHref="/dashboard"
      secondaryLabel="Volver a Hoy"
      secondaryIcon={SquaresFourIcon}
    />
  )
}
