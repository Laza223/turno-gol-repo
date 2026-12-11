'use client'

import { useState, useTransition } from 'react'
import { CheckIcon, CopyIcon, GiftIcon, XIcon } from '@phosphor-icons/react/ssr'
import Link from 'next/link'
import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import { Button, buttonVariants } from '@/components/ui/button'
import { buildReferralWhatsappHref } from '@/lib/dashboard/referral-share'
import { REFERRAL_REWARD_CAP } from '@/shared/constants'
import type { MarkReferralBannerDismissedResult } from '@/app/(admin)/dashboard/actions'

/**
 * Firma de `markReferralBannerDismissedAction` (`(admin)/dashboard/actions`).
 * Entra por PROP tipada, no por import de valor: ese módulo es `'use server'`
 * y arrastra drizzle/node:async_hooks al bundle del browser, rompiendo
 * Storybook (mismo motivo que `onboarding-checklist.tsx`).
 */
export type DismissReferralBannerAction = () => Promise<MarkReferralBannerDismissedResult>

type Props = {
  url: string
  tenantName: string
  dismissAction: DismissReferralBannerAction
}

/**
 * Aviso chico y discreto de Hoy: el dueño comparte su link de referidos.
 * Una sola franja fina, tono esmeralda sutil (mismo patrón que
 * `FirstBookingHint`), nunca más prominente que `NeedsAttention` ni que
 * "Cobrar ahora". Se cierra con la X y no vuelve a mostrarse (descarte
 * persistente vía `dismissAction`).
 */
export function ReferralShareBanner({ url, tenantName, dismissAction }: Props) {
  const [dismissed, setDismissed] = useState(false)
  const [copied, setCopied] = useState(false)
  const [, startTransition] = useTransition()

  if (dismissed) return null

  async function handleCopy() {
    await navigator.clipboard.writeText(url)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  function handleDismiss() {
    // Optimista: desaparece al instante. Best-effort en el servidor — si la
    // persistencia falla, el aviso ya se cerró para esta sesión y vuelve
    // recién al refrescar, igual que `ShareActions.persistShared`.
    setDismissed(true)
    startTransition(async () => {
      try {
        await dismissAction()
      } catch {
        // sin reintento: no es un dato crítico
      }
    })
  }

  const waHref = buildReferralWhatsappHref(tenantName, url)

  return (
    <div
      role="note"
      className="flex items-start gap-3 rounded-lg border border-emerald-600/25 bg-primary/5 px-3 py-2 text-sm text-foreground sm:items-center dark:border-emerald-400/25 dark:bg-emerald-500/10"
    >
      <GiftIcon
        aria-hidden
        className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 sm:mt-0 dark:text-emerald-400"
      />
      {/* En el teléfono el texto va a lo ancho y los botones bajan a su propia
          fila; con los dos en la misma fila el texto quedaba de una palabra por renglón. */}
      <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
        <p className="min-w-0 flex-1 text-xs sm:text-sm">
          <span className="font-semibold">
            Obtené hasta {REFERRAL_REWARD_CAP} meses gratis de TurnoGol
          </span>{' '}
          <span className="text-muted-foreground">
            · Compartí tu link con otros complejos y ganá un mes por cada uno que empiece a usarlo.
          </span>{' '}
          <a
            href="/terminos#referidos"
            target="_blank"
            rel="noopener noreferrer"
            className="text-muted-foreground underline underline-offset-2 hover:text-foreground"
          >
            Ver condiciones
          </a>
          {' · '}
          <Link
            href="/settings/invitar"
            className="text-muted-foreground underline underline-offset-2 hover:text-foreground"
          >
            Ver tus invitados
          </Link>
        </p>
        <div className="flex shrink-0 items-center gap-1.5">
          <Button type="button" variant="outline" size="sm" onClick={handleCopy}>
            {copied ? (
              <CheckIcon className="text-emerald-600 dark:text-emerald-400" aria-hidden />
            ) : (
              <CopyIcon aria-hidden />
            )}
            {copied ? 'Copiado' : 'Copiar link'}
          </Button>
          {/* WhatsApp: blanca con el ícono en un círculo verde (6A). */}
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({ variant: 'whatsapp', size: 'sm' })}
          >
            <WhatsappIcon />
            WhatsApp
          </a>
        </div>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={handleDismiss}
        aria-label="Cerrar aviso de referidos"
        className="-my-1 shrink-0 text-muted-foreground hover:text-foreground"
      >
        <XIcon aria-hidden />
      </Button>
    </div>
  )
}
