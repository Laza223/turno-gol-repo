'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { CreditCardIcon, ProhibitInsetIcon } from '@phosphor-icons/react/ssr'
import { formatArs } from '@/lib/format'
import { formatArtDate } from '@/shared/time/art-date'
import { SlideToConfirm } from '@/components/actions/slide-to-confirm'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { toast } from '@/hooks/use-toast'
import type { DisablePlusResult, StartPlusProratePaymentResult } from './actions'

/** `sub.plus` de `getSubscriptionState`, con las fechas ya en ISO para cruzar a cliente. */
type PlusSectionState = {
  /** Plus va en el débito. */
  enabled: boolean
  /** Por mes y por complejo. Centavos. */
  monthlyCents: number
  /** ISO. Fin de la baja agendada. */
  accessUntil: string | null
  /** Alta en un anual ya pago: meses que faltan y su monto. */
  quote: { months: number; amountCents: number } | null
}

type Props = {
  plus: PlusSectionState
  /** ISO. Fin del período actual: hasta cuándo sigue andando si se da de baja. */
  periodEnd: string
  disableAction: () => Promise<DisablePlusResult>
  payAction: () => Promise<StartPlusProratePaymentResult>
}

/** DD/MM en ART (el día ART, no el UTC). */
function formatDayMonth(iso: string): string {
  return formatArtDate(new Date(iso)).slice(0, 5)
}

/**
 * Asistente de WhatsApp (Plus) dentro de Facturación. Sale solo con Plus
 * facturado, una baja agendada o una cotización pendiente; si no, no hay nada
 * que decir. Los montos llegan resueltos del server: acá no se calcula nada.
 *
 * Prenderlo no se hace acá: lo prende TurnoGol (P2). Tampoco hay "deshacer" la
 * baja agendada.
 */
export function PlusSection({ plus, periodEnd, disableAction, payAction }: Props) {
  const router = useRouter()
  const [confirmOpen, setConfirmOpen] = useState(false)

  const quote = plus.quote
  const ending = !plus.enabled && !quote && plus.accessUntil !== null
  if (!quote && !plus.enabled && !ending) return null

  /** Pagar mueve plata: se desliza (rediseño de botones 2026-12-03); el error queda debajo. */
  async function pay() {
    const res = await payAction()
    if (!res.success) return { success: false as const, error: res.error }
    window.location.assign(res.checkoutUrl)
    return true
  }

  async function onConfirmDisable() {
    const res = await disableAction()
    if (!res.success) return res
    toast({
      title: 'Listo, el Asistente sigue hasta el fin de tu período',
      description: `Sigue andando hasta el ${formatDayMonth(res.accessUntil ?? periodEnd)}. Tu próximo débito ya no lo incluye.`,
      variant: 'success',
    })
    router.refresh()
    return { success: true as const }
  }

  return (
    <div className="pl-8">
      {quote ? (
        <>
          <p className="text-sm text-muted-foreground">
            Para sumarlo a tu plan anual, pagá los {quote.months}{' '}
            {quote.months === 1 ? 'mes' : 'meses'} que faltan: {formatArs(quote.amountCents)}.
          </p>
          <SlideToConfirm
            className="mt-4 max-w-sm"
            label={`Pagar ${formatArs(quote.amountCents)}`}
            detail="Te lleva a Mercado Pago"
            icon={<CreditCardIcon aria-hidden />}
            onConfirm={pay}
          />
          <p className="mt-2 text-xs text-muted-foreground">
            Cuando se acredite el pago, el Asistente se activa solo.
          </p>
        </>
      ) : ending && plus.accessUntil ? (
        <p className="text-sm text-muted-foreground">
          Activo hasta el {formatDayMonth(plus.accessUntil)}. El próximo débito ya no lo incluye.
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Incluido en tu cuota: {formatArs(plus.monthlyCents)} por mes.
          </p>
          <Button
            type="button"
            variant="destructive"
            className="mt-3"
            onClick={() => setConfirmOpen(true)}
          >
            <ProhibitInsetIcon aria-hidden />
            Dar de baja el Asistente
          </Button>
          <ConfirmDialog
            open={confirmOpen}
            onOpenChange={setConfirmOpen}
            title="¿Dar de baja el Asistente de WhatsApp?"
            description={`Sigue andando hasta el ${formatDayMonth(periodEnd)}. Tu próximo débito ya no lo incluye.`}
            variant="destructive"
            confirmLabel="Dar de baja"
            cancelLabel="Volver"
            onConfirm={onConfirmDisable}
          />
        </>
      )}
    </div>
  )
}
