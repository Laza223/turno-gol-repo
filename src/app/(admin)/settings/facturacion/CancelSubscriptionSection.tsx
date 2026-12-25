'use client'

import type { ActionResult } from '@/shared/types/action-result'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ProhibitInsetIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { toast } from '@/hooks/use-toast'
import type { SubscriptionStatus } from '@/modules/billing/billing.types'
import { CANCELABLE } from '@/modules/billing/cancelable-statuses'

// `CANCELABLE` se mudó a `@/modules/billing/cancelable-statuses`: exportado
// desde acá, `/reactivar` (Server Component) importaba una referencia de módulo
// cliente en vez del Set y la página moría con un 500. El detalle completo, en
// el comentario de ese archivo.

type Props = {
  status: SubscriptionStatus
  /** Hasta cuándo dura el acceso, en ISO: `current_period_end`, o el fin de la prueba en 'trial'. */
  accessUntil: string
  /**
   * 'settings' (default, `/settings/facturacion`): el dueño tiene el panel
   * operativo, "vas a seguir operando con acceso completo hasta X" es
   * literalmente cierto. 'reactivar' (Fix 2, R2-4 residual —
   * `/reactivar`, la única página que un `suspended` ve): para ese estado
   * `current_period_end` YA PASÓ por definición (se suspendió porque el
   * período pagado terminó sin renovarse) y el dueño ya no puede operar el
   * panel (solo lectura) — prometerle "acceso hasta [fecha pasada]" sería falso, así que la
   * copy no depende de `accessUntil` para el cuerpo/diálogo. Nombrado
   * `context` (no `variant`) para no pisar visualmente el `variant`
   * `"destructive"` de `<ConfirmDialog>` más abajo.
   *
   * 'trial': en prueba con el débito ya autorizado. Lo decide la página, porque
   * `trialing` solo no alcanza (sin débito no hay nada que dar de baja); por
   * eso `trialing` no está en `CANCELABLE`. 'trial-ended': lo mismo con la prueba
   * ya vencida, esperando el primer cobro: la baja corta en el momento.
   */
  context?: 'settings' | 'reactivar' | 'trial' | 'trial-ended'
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('es-AR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'America/Argentina/Buenos_Aires',
  })
}

type CancelCopy = { intro: string; confirmDescription?: string; consequences?: string[] }

/**
 * Hasta el fin del período el panel y la página siguen como siempre
 * (`(admin)/layout.tsx` saca a `canceled` del bloqueo y `isPublicProfileVisible`
 * deja la página abierta); el barrido diario lo pasa a plan no activo cuando
 * vence (`dunning-retry.worker.ts`).
 */
function cancelCopy(context: NonNullable<Props['context']>, until: string): CancelCopy {
  // Sin acceso por delante: no hay ninguna fecha que prometer.
  if (context === 'reactivar' || context === 'trial-ended') {
    const lead =
      context === 'trial-ended'
        ? 'La prueba ya terminó y todavía no se cobró la primera cuota.'
        : '¿No querés seguir pagando?'
    return {
      intro: `${lead} Podés dar de baja la suscripción. Tu complejo queda con el plan no activo y tus datos quedan guardados por si volvés.`,
      confirmDescription:
        'Tu complejo queda con el plan no activo. Tus fijos, tu caja y tus jugadores quedan guardados para cuando vuelvas.',
    }
  }

  const trial = context === 'trial'
  const consequences = [
    trial ? 'Cancelamos el débito automático de Mercado Pago.' : 'Dejamos de cobrarte la cuota.',
    `Seguís usando todo hasta el ${until}, y tu página sigue tomando reservas.`,
    'Después el plan queda no activo: el panel pasa a solo lectura y las reservas online se pausan.',
    'Tus datos quedan guardados para cuando vuelvas.',
  ]
  if (trial) consequences.push('Si volvés a activar el plan, el primer cobro sale en el momento.')
  return {
    intro: `Seguís usando todo hasta el ${until}, cuando termina ${trial ? 'la prueba' : 'lo que ya pagaste'}. Después el plan queda no activo: la ficha se ve sin horarios y las reservas online se pausan.`,
    consequences,
  }
}

/**
 * ENS-25: `/api/billing/cancel` existe y funciona pero ninguna UI lo llamaba
 * — el dueño no podía darse de baja desde la app (Res. 424/2020: la baja
 * debe ser tan fácil como el alta). Mismo patrón que `ActivatePlanSection`
 * (fetch directo al route handler) + `ConfirmDialog` con motivo obligatorio
 * (mismo patrón que `BanPlayerControls`/`BookingActions`).
 *
 * Al vencer lo pagado, la cuenta pasa a `trial_expired` (plan no activo,
 * `transitionToExpired`, origen `cancel_period_ended`) y no se borra. Borrar del
 * todo es un pedido por mail a privacidad@, a mano.
 */
export function CancelSubscriptionSection({ status, accessUntil, context = 'settings' }: Props) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')

  if (status === 'canceled') {
    return (
      <section className="card-premium rounded-xl p-4 lg:p-6">
        <h2 className="text-base font-semibold text-foreground">Dar de baja TurnoGol</h2>
        <p className="mt-3 text-sm text-muted-foreground">
          Te diste de baja: seguís usando todo hasta el {formatDate(accessUntil)}.
        </p>
        <Link
          href="/reactivar"
          className="mt-3 inline-block text-sm font-semibold text-primary underline underline-offset-2 hover:text-emerald-700 dark:hover:text-emerald-300"
        >
          Reactivar suscripción
        </Link>
      </section>
    )
  }

  const inTrial = context === 'trial' || context === 'trial-ended'
  if (!inTrial && !CANCELABLE.has(status)) return null

  const { intro, confirmDescription, consequences } = cancelCopy(context, formatDate(accessUntil))

  async function onConfirm(): Promise<ActionResult> {
    if (reason.trim().length < 1) return { success: false, error: 'Ingresá un motivo.' }
    try {
      const res = await fetch('/api/billing/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reason.trim() }),
      })
      const parsed = (await res.json()) as {
        data?: { accessUntil?: string }
        error?: { message?: string }
      }
      if (res.status === 200 && parsed.data?.accessUntil) {
        toast({
          title: 'Te diste de baja',
          description:
            new Date(parsed.data.accessUntil) > new Date()
              ? `Seguís usando todo hasta el ${formatDate(parsed.data.accessUntil)}.`
              : 'El plan quedó no activo. Tus datos quedan guardados.',
          variant: 'success',
        })
        router.refresh()
        return { success: true }
      }
      return {
        success: false,
        error: parsed.error?.message ?? 'No pudimos cancelar la suscripción. Probá de nuevo.',
      }
    } catch {
      return { success: false, error: 'No pudimos cancelar la suscripción. Probá de nuevo.' }
    }
  }

  return (
    <section className="card-premium rounded-xl p-4 lg:p-6">
      <h2 className="text-base font-semibold text-foreground">Dar de baja TurnoGol</h2>
      <p className="mt-1 text-sm text-muted-foreground">{intro}</p>

      <Button
        type="button"
        variant="destructive"
        className="mt-4"
        onClick={() => {
          setReason('')
          setOpen(true)
        }}
      >
        <ProhibitInsetIcon aria-hidden />
        Dar de baja
      </Button>

      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="¿Dar de baja TurnoGol?"
        description={confirmDescription}
        consequences={consequences}
        variant="destructive"
        confirmLabel="Dar de baja"
        cancelLabel="Volver"
        onConfirm={onConfirm}
      >
        <div className="space-y-1">
          <label htmlFor="cancel-reason" className="text-xs font-medium text-foreground">
            Motivo (obligatorio)
          </label>
          <Textarea
            id="cancel-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            maxLength={500}
            placeholder="Ej: Cerramos por temporada o usamos otro sistema"
          />
        </div>
      </ConfirmDialog>
    </section>
  )
}
