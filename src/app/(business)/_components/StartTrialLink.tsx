'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'
import type { LeadCourtBucket, LeadEntrySource } from '@/modules/leads/lead.schema'
import { useLeadModal } from './LeadModalProvider'

/**
 * Enlace a "Probar 30 días gratis" reutilizable en `/precios` y páginas comerciales.
 * Dentro de `LeadModalProvider` abre el modal de pre-alta al instante sin navegar;
 * afuera (o con Ctrl/Cmd+clic) navega a `/para-complejos?empezar=1`.
 */
export function StartTrialLink({
  courts,
  source = 'precios',
  className,
  children,
}: {
  courts?: LeadCourtBucket
  source?: LeadEntrySource
  className?: string
  children: ReactNode
}) {
  const modal = useLeadModal()
  const href = courts
    ? `/para-complejos?empezar=1&canchas=${encodeURIComponent(courts)}`
    : '/para-complejos?empezar=1'

  return (
    <Link
      href={href}
      className={className}
      onClick={
        modal
          ? (e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
              e.preventDefault()
              modal.openLeadModal({ courts, source })
            }
          : undefined
      }
    >
      {children}
    </Link>
  )
}
