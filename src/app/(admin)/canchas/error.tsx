'use client'

import { useEffect } from 'react'
import { captureClientException } from '@/lib/sentry-client'
import { ErrorState } from '@/components/ui/error-state'

export default function CanchasError({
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
      title="No pudimos cargar las canchas"
      description='Hubo un problema al cargar tus canchas. Tus datos y precios siguen intactos: tocá "Reintentar".'
      digest={error.digest}
      onRetry={reset}
    />
  )
}
