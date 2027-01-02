'use client'

import { useEffect } from 'react'
import { captureClientException } from '@/lib/sentry-client'
import { ErrorState } from '@/components/ui/error-state'

export default function Error({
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
      title="No pudimos cargar los turnos fijos"
      description="Hubo un problema al cargar los turnos fijos. Probá recargar la pantalla."
      digest={error.digest}
      onRetry={reset}
    />
  )
}
