'use client'

import { useEffect, useState, type CSSProperties } from 'react'
import { track } from '@vercel/analytics'
import { ArrowDownIcon, ArrowRightIcon } from '@phosphor-icons/react/ssr'
import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { LeadEntrySource } from '@/modules/leads/lead.schema'
import { useLeadModal } from '../_components/LeadModalProvider'

export function StartTrialCtas({
  source,
  secondary = 'demo',
  className,
  style,
}: {
  source: LeadEntrySource
  secondary?: 'demo' | 'whatsapp'
  className?: string
  style?: CSSProperties
}) {
  const modal = useLeadModal()

  return (
    <div className={cn('pc-ctas', className)} style={style}>
      <button
        type="button"
        onClick={() => modal?.openLeadModal({ source })}
        className={cn(buttonVariants({ variant: 'pill', size: 'pill' }))}
      >
        Probar 30 días gratis
        <ArrowRightIcon aria-hidden weight="bold" />
      </button>

      {secondary === 'demo' ? (
        <a href="#demo" className={cn(buttonVariants({ variant: 'pill-glass', size: 'pill' }))}>
          Probar en 10 segundos
          <ArrowDownIcon aria-hidden weight="bold" className="text-portal-green" />
        </a>
      ) : (
        <button
          type="button"
          onClick={() => modal?.openLeadModal({ source })}
          className={cn(buttonVariants({ variant: 'pill-glass', size: 'pill' }))}
        >
          <WhatsappIcon className="size-5 shrink-0 text-portal-green" aria-hidden />
          Escribinos por WhatsApp
        </button>
      )}
    </div>
  )
}

/** Mide la visita y muestra la barra fija inferior en celular al pasar el Hero. */
export function LandingStickyBar() {
  const modal = useLeadModal()
  const [heroPast, setHeroPast] = useState(false)
  const [closeVisible, setCloseVisible] = useState(false)

  useEffect(() => {
    track('complejos_landing_view', {
      ...(modal?.draft.origin && { origen: modal.draft.origin }),
    })
    // Una sola medición por visita.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const heroEl = document.getElementById('hero-section')
    const closeEl = document.getElementById('cierre-section')
    if (!heroEl || typeof IntersectionObserver === 'undefined') return

    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.target === heroEl) setHeroPast(!entry.isIntersecting)
          if (entry.target === closeEl) setCloseVisible(entry.isIntersecting)
        }
      },
      { threshold: 0.08 },
    )
    obs.observe(heroEl)
    if (closeEl) obs.observe(closeEl)
    return () => obs.disconnect()
  }, [])

  if (!heroPast || closeVisible) return null

  return (
    <div className="pc-sticky" role="region" aria-label="Empezar prueba gratis">
      <div className="pc-sticky__txt">
        <strong>Probalo 30 días gratis</strong>
        <span>Te lo armamos hoy por WhatsApp</span>
      </div>
      <button
        type="button"
        className={cn(buttonVariants({ variant: 'pill', size: 'pill-sm' }), 'whitespace-nowrap')}
        onClick={() => modal?.openLeadModal({ source: 'sticky' })}
      >
        Empezar
        <ArrowRightIcon size={16} weight="bold" aria-hidden />
      </button>
    </div>
  )
}
