'use client'

import BusinessHeader from '@/components/site/BusinessHeader'
import { useLeadModal } from './LeadModalProvider'

/** Conecta el CTA "Probar 30 días gratis" del header comercial con el modal de pre-alta. */
export function BusinessHeaderWithModal() {
  const modal = useLeadModal()
  return (
    <BusinessHeader
      onStartTrial={modal ? () => modal.openLeadModal({ source: 'header' }) : undefined}
    />
  )
}
