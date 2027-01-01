'use client'

import { useEffect } from 'react'
import { captureClientException } from '@/lib/sentry-client'
import { ErrorState } from '@/components/ui/error-state'

export default function GrillaError({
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
      title="No pudimos cargar la grilla"
      description="Hubo un problema al cargar los turnos. Probá recargar la pantalla."
      digest={error.digest}
      onRetry={reset}
    />
  )
}
