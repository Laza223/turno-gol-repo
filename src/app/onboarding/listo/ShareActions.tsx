'use client'

import { useState, useTransition } from 'react'
import { ArrowSquareOutIcon, CopyIcon, ShareNetworkIcon } from '@phosphor-icons/react/ssr'
import { Button, buttonVariants } from '@/components/ui/button'
import { useClientValue } from '@/hooks/use-client-value'
import { buildPublicLinkUrl, cn } from '@/lib/utils'
import type { MarkSharedResult } from '@/app/(admin)/dashboard/actions'

/** Firma de la Server Action que marca `public_link_shared` (best-effort). */
type MarkPublicLinkSharedAction = (channel: 'whatsapp' | 'copy') => Promise<MarkSharedResult>

/** Estable entre llamadas: `useClientValue` invoca el reader varias veces por render. */
const readOrigin = (): string | null =>
  typeof window === 'undefined' ? null : window.location.origin

/** El menú nativo de compartir (celulares); en escritorio suele no existir. */
const readCanShare = (): boolean =>
  typeof navigator !== 'undefined' && typeof navigator.share === 'function'

type Props = {
  appUrl: string | null
  slug: string
  tenantName: string
  action: MarkPublicLinkSharedAction
}

/**
 * Acciones de compartir del cierre (pages/onboarding.md §6.4). "Compartir mi link"
 * es el CTA principal: abre el menú nativo del celular si existe (WhatsApp, Instagram,
 * lo que tenga el dueño) y, si no, va directo a WhatsApp con el mensaje armado. Es la
 * acción que cierra la cadena hacia el Aha Moment (docs/producto/alta-y-onboarding.md). Compartir o copiar
 * marcan `public_link_shared` para que la checklist del panel arranque más llena.
 */
export function ShareActions({ appUrl, slug, tenantName, action }: Props) {
  // El origin recién existe post-hidratación; con NEXT_PUBLIC_APP_URL seteado
  // el link ya sale correcto en SSR.
  const origin = useClientValue(readOrigin, null)
  const canShare = useClientValue(readCanShare, false)

  const [copied, setCopied] = useState(false)
  const [, startTransition] = useTransition()

  const publicUrl = buildPublicLinkUrl(appUrl, origin, slug)

  // Mensaje pre-armado (docs/producto/alta-y-onboarding.md): elimina la fricción de "¿qué les digo?".
  const waMessage = publicUrl
    ? `¡Hola! Ya podés reservar tu turno en ${tenantName} online:\n👉 ${publicUrl}\nElegí día, hora y cancha. ¡Sin llamar!`
    : null
  const waHref = waMessage ? `https://wa.me/?text=${encodeURIComponent(waMessage)}` : null

  // Best-effort: si falla el guardado del paso, el share ya salió igual.
  function persistShared(channel: 'whatsapp' | 'copy') {
    startTransition(async () => {
      try {
        await action(channel)
      } catch {
        // La checklist del dashboard ofrece reintentar con su propio CTA.
      }
    })
  }

  async function handleShare() {
    if (!publicUrl || !waMessage) return
    try {
      await navigator.share({ title: tenantName, text: waMessage, url: publicUrl })
      // `public_link_shared` no distingue la app elegida: el menú nativo se cuenta
      // como el canal principal.
      persistShared('whatsapp')
    } catch {
      // Cerró el menú sin compartir (AbortError) o el navegador no pudo abrirlo: no se marca.
    }
  }

  async function handleCopy() {
    if (!publicUrl) return
    const canCopy =
      typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function'
    if (canCopy) {
      try {
        await navigator.clipboard.writeText(publicUrl)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
        persistShared('copy')
        return
      } catch {
        // fallthrough al prompt (Safari privado, contexto HTTP, etc.)
      }
    }
    window.prompt('Copiá el link de tu página pública:', publicUrl)
    persistShared('copy')
  }

  return (
    <div className="mt-5 space-y-3">
      {canShare ? (
        <Button
          className="h-12 w-full text-base md:h-12"
          onClick={handleShare}
          disabled={!publicUrl}
        >
          <ShareNetworkIcon className="mr-2 h-4 w-4" aria-hidden />
          Compartir mi link
        </Button>
      ) : (
        <a
          href={waHref ?? undefined}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => persistShared('whatsapp')}
          aria-disabled={!waHref}
          className={cn(
            buttonVariants(),
            'h-12 w-full text-base md:h-12',
            !waHref && 'pointer-events-none opacity-50',
          )}
        >
          <ShareNetworkIcon className="mr-2 h-4 w-4" aria-hidden />
          Compartir mi link
        </a>
      )}

      <Button
        variant="outline"
        className="h-12 w-full bg-transparent text-base md:h-12"
        onClick={handleCopy}
        disabled={!publicUrl}
      >
        <CopyIcon className="mr-2 h-4 w-4" aria-hidden />
        {copied ? '¡Copiado!' : 'Copiar link'}
      </Button>
      {/* El cambio de texto de un botón no se anuncia solo. */}
      <span aria-live="polite" className="sr-only">
        {copied ? 'Link copiado' : ''}
      </span>
    </div>
  )
}

/**
 * El link del complejo, abajo de la ficha del final: abre la página en otra pestaña para
 * que el dueño vea lo que va a compartir antes de mandarlo.
 */
export function PublicLinkRow({ appUrl, slug }: { appUrl: string | null; slug: string }) {
  const origin = useClientValue(readOrigin, null)
  const publicUrl = buildPublicLinkUrl(appUrl, origin, slug)
  if (!publicUrl) {
    return <p className="text-[15px] font-semibold wrap-anywhere text-foreground">{slug}</p>
  }
  return (
    <a
      href={publicUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center justify-between gap-3 rounded-md focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-emerald-400"
    >
      <span className="min-w-0 text-[15px] font-semibold wrap-anywhere text-foreground">
        {publicUrl.replace(/^https?:\/\//, '')}
      </span>
      <span className="flex min-h-11 shrink-0 items-center gap-1 text-sm font-semibold text-white underline underline-offset-[3px]">
        Ver
        <ArrowSquareOutIcon className="size-4" aria-hidden />
        <span className="sr-only">mi página, en otra pestaña</span>
      </span>
    </a>
  )
}
