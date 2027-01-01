'use client'

import { useEffect } from 'react'
import { WarningIcon } from '@phosphor-icons/react/ssr'
import { captureClientException } from '@/lib/sentry-client'
import { PortalResult, PortalResultLink } from '@/components/world/PortalResult'
import { Button } from '@/components/ui/button'

/**
 * Error boundary de /rival, en el cascarón de La Previa: dice qué pantalla no cargó (no "tu cuenta").
 * "Reintentar" es `retry`, que vuelve a pedir la page al servidor; `reset` re-renderiza con el payload fallido.
 */
export default function RivalError({
  error,
  retry,
}: {
  error: Error & { digest?: string }
  retry: () => void
}) {
  useEffect(() => {
    captureClientException(error)
  }, [error])

  return (
    <PortalResult
      icon={WarningIcon}
      tone="destructive"
      title="No pudimos cargar RIVAL"
      actions={
        <>
          <Button type="button" onClick={retry} variant="pill" size="pill" className="w-full">
            Reintentar
          </Button>
          <PortalResultLink href="/" variant="outline">
            Ir al inicio
          </PortalResultLink>
        </>
      }
    >
      <p>Fue un error de nuestro lado, ya lo estamos revisando. Probá de nuevo en unos segundos.</p>
      {error.digest && (
        <p className="text-sm">
          Código de referencia: <span className="font-mono tabular-nums">{error.digest}</span>
        </p>
      )}
    </PortalResult>
  )
}
