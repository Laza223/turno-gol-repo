'use client'

import '@/components/booking/reserva.css'
import '@/components/world/portal-app.css'
import { startTransition, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { unstable_rethrow } from 'next/navigation'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { RIVAL_OFFLINE_MESSAGE } from '@/modules/rival/rival-copy'
import type { RivalFormResult } from '../rival/actions'

/** Un aviso por mail de RIVAL: de qué complejo y si es solo cuando buscan arquero. */
export type RivalAlertRow = { tenantId: string; tenantName: string; onlyGoalkeeper: boolean }

/** `unsubscribeMyRivalAlertAction`: entra por prop (un módulo `'use server'` no se importa como valor). */
export type UnsubscribeAlertAction = (
  prev: RivalFormResult,
  formData: FormData,
) => Promise<RivalFormResult>

const OK: RivalFormResult = { success: true }

/**
 * "Avisos de partidos" en Cuenta (decisión del 2026-11-29): los avisos por mail de RIVAL que tiene
 * el jugador, uno por complejo, con "Dejar de avisarme". Antes la baja solo existía desde el link
 * del mail. Se activan desde partidos abiertos: acá solo se ven y se apagan. Apagar es reversible,
 * así que no pide confirmación; la fila se va y queda dicho arriba.
 */
export default function RivalAlertsList({
  alerts,
  unsubscribeAction,
}: {
  alerts: RivalAlertRow[]
  unsubscribeAction: UnsubscribeAlertAction
}) {
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set())
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, run] = useTransition()
  const headingRef = useRef<HTMLHeadingElement>(null)

  const visible = alerts.filter((a) => !removed.has(a.tenantId))

  function remove(alert: RivalAlertRow) {
    if (pending) return
    setPendingId(alert.tenantId)
    setError(null)
    setMessage(null)
    run(async () => {
      const fd = new FormData()
      fd.set('tenantId', alert.tenantId)
      try {
        const res = await unsubscribeAction(OK, fd)
        startTransition(() => {
          if (!res.success) {
            setError(res.error)
            return
          }
          setRemoved((prev) => new Set(prev).add(alert.tenantId))
          setMessage(`Listo, no te avisamos más de ${alert.tenantName}.`)
        })
        // La fila donde estaba el foco ya no existe: el foco vuelve al título de la sección.
        if (res.success) headingRef.current?.focus()
      } catch (err) {
        unstable_rethrow(err)
        startTransition(() => setError(RIVAL_OFFLINE_MESSAGE))
      } finally {
        startTransition(() => setPendingId(null))
      }
    })
  }

  return (
    <section
      id="avisos-de-partidos"
      aria-labelledby="avisos-titulo"
      className="rv-panel glass-painted scroll-mt-20"
    >
      <h2
        id="avisos-titulo"
        ref={headingRef}
        tabIndex={-1}
        className="rv-h2 focus-visible:outline-hidden"
      >
        Avisos de partidos
      </h2>

      {visible.length === 0 ? (
        <div className="grid justify-items-start gap-3">
          <p className="rv-sub mt-0">
            No tenés avisos. Si querés un mail cuando publiquen un partido en un complejo, lo
            activás desde partidos abiertos.
          </p>
          <Link
            href="/rival"
            className={cn(buttonVariants({ variant: 'pill-link', size: 'pill-sm' }))}
          >
            Ver partidos abiertos
          </Link>
        </div>
      ) : (
        <>
          <p className="rv-small">
            Te mandamos un mail cuando publican un partido en estos complejos. Uno por día como
            máximo.
          </p>
          <ul>
            {visible.map((a) => (
              <li key={a.tenantId} className="pa-rowl">
                <span className="min-w-0 py-1">
                  <span className="pa-rowl__name">{a.tenantName}</span>
                  <span className="pa-rowl__meta">
                    {a.onlyGoalkeeper ? 'Solo si buscan arquero' : 'Cuando falten jugadores'}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => remove(a)}
                  disabled={pending}
                  aria-busy={pendingId === a.tenantId || undefined}
                  aria-label={`Dejar de avisarme de ${a.tenantName}`}
                  className={cn(
                    buttonVariants({ variant: 'pill-link', size: 'pill-sm' }),
                    'disabled:text-portal-soft',
                  )}
                >
                  {pendingId === a.tenantId ? 'Guardando…' : 'Dejar de avisarme'}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <p role="status" className="rv-small empty:-mt-3">
        {message}
      </p>
      {error && (
        <p role="alert" className="text-[13px] leading-5 text-portal-bad">
          {error}
        </p>
      )}
    </section>
  )
}
