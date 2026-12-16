'use client'

import Link from 'next/link'
import { unstable_rethrow } from 'next/navigation'
import { startTransition, useState, useTransition } from 'react'
import { buildGroupShareHref } from '@/lib/booking/group-share'
import { turnChangeMessage, turnChangeText } from '@/modules/rival/hoy-display'
import type { TurnChange } from '@/modules/rival/hoy.types'
import { RIVAL_OFFLINE_MESSAGE } from '@/modules/rival/rival-copy'
import type { AckTurnChangeAction } from '../../../hoy-actions'

/**
 * El complejo movió o canceló el turno (maquetas 2H y 2I). Solo en pantalla: no se manda ningún
 * mail. Quien gestiona avisa al grupo por WhatsApp; "Ya avisé" apaga el aviso para todos.
 */
export function TurnChangeCard({
  code,
  change,
  tenantName,
  shareUrl,
  isFijo,
  canManage,
  rearmHref,
  ackAction,
}: {
  code: string
  change: TurnChange
  tenantName: string
  shareUrl: string
  isFijo: boolean
  canManage: boolean
  /** A dónde va "Armar en otro horario" (solo turno cancelado). */
  rearmHref: string
  ackAction: AckTurnChangeAction
}) {
  const [error, setError] = useState<string | null>(null)
  const [pending, startAction] = useTransition()
  const { title, body } = turnChangeText(change, isFijo)
  const canceled = change.kind === 'canceled'

  function ack() {
    if (change.kind !== 'moved') return
    setError(null)
    startAction(async () => {
      try {
        const res = await ackAction(code, change.startsAt.toISOString(), change.courtId)
        if (!res.success) startTransition(() => setError(res.error))
      } catch (err) {
        unstable_rethrow(err)
        startTransition(() => setError(RIVAL_OFFLINE_MESSAGE))
      }
    })
  }

  return (
    <>
      <section
        className={canceled ? 'rs-change rs-change--red' : 'rs-change'}
        aria-labelledby="rs-change-title"
      >
        <h2 id="rs-change-title">{title}</h2>
        <p>{body}</p>
        {canManage ? (
          <div className="rs-change-actions">
            <a
              className="rs-cta flex-[3]"
              href={buildGroupShareHref(turnChangeMessage(change, tenantName, shareUrl))}
              target="_blank"
              rel="noopener noreferrer"
            >
              Avisar al grupo
            </a>
            {canceled ? null : (
              <button
                type="button"
                className="rs-ghost flex-[2]"
                disabled={pending}
                aria-busy={pending}
                onClick={ack}
              >
                Ya avisé
              </button>
            )}
          </div>
        ) : null}
        {error ? (
          <p role="alert" className="rs-error">
            {error}
          </p>
        ) : null}
      </section>
      {canceled && canManage ? (
        <Link href={rearmHref} className="rs-ghost mt-3 min-h-[52px] w-full">
          Armar en otro horario
        </Link>
      ) : null}
    </>
  )
}
