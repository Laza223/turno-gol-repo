'use client'

import { useEffect } from 'react'
import { WarningIcon } from '@phosphor-icons/react/ssr'
import { captureClientException } from '@/lib/sentry-client'
import { PortalResult, PortalResultLink } from '@/components/world/PortalResult'
import { Button } from '@/components/ui/button'

/**
 * Error boundary del grupo (Mi cuenta, Eliminar la cuenta), en el cascarón de La Previa. Mis
 * reservas tiene el suyo. `PortalResult` pinta el <h1> y la columna dentro del <main> del
 * cascarón: no abre un <main> propio.
 */
export default function PlayerError({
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
    <PortalResult
      icon={WarningIcon}
      tone="destructive"
      title="No pudimos cargar tu cuenta"
      actions={
        <>
          <Button type="button" onClick={reset} variant="pill" size="pill" className="w-full">
            Reintentar
          </Button>
          <PortalResultLink href="/mis-reservas" variant="outline">
            Mis reservas
          </PortalResultLink>
        </>
      }
    >
      <p>Hubo un problema de nuestro lado. Probá de nuevo en unos segundos.</p>
      {error.digest && (
        <p className="text-sm">
          Código de referencia: <span className="font-mono tabular-nums">{error.digest}</span>
        </p>
      )}
    </PortalResult>
  )
}
