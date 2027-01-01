'use client'

import { useEffect } from 'react'
import { WarningIcon } from '@phosphor-icons/react/ssr'
import { captureClientException } from '@/lib/sentry-client'
import { buttonVariants } from '@/components/ui/button'
import { PortalResult, PortalResultLink } from '@/components/world/PortalResult'
import { cn } from '@/lib/utils'

/** Public-facing error boundary (complex pages, search, booking flow). */
export default function PublicError({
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
      title="No pudimos cargar esta página"
      actions={
        <>
          <button
            type="button"
            onClick={reset}
            className={cn(buttonVariants({ variant: 'pill', size: 'pill' }), 'w-full')}
          >
            Reintentar
          </button>
          <PortalResultLink href="/explorar" variant="outline">
            Explorar complejos
          </PortalResultLink>
        </>
      }
    >
      <p>Hubo un problema al cargar esta página. Probá de nuevo o buscá otros complejos.</p>
      {error.digest && (
        <p className="text-sm text-portal-soft">
          Código de referencia: <span className="font-mono tabular-nums">{error.digest}</span>
        </p>
      )}
    </PortalResult>
  )
}
