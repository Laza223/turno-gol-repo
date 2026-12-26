'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { initialOf, matchdayDayTime } from '@/modules/rival/matchday-display'
import type { BlockedPerson, PlayedMatch } from '@/modules/rival/safety.types'
import type { UnblockPersonAction } from '../../safety-actions'
import { ConfirmStepSheet } from '../../stadium/ConfirmStepSheet'

/** Dónde encontrar a alguien para bloquearlo o denunciarlo, y a quiénes bloqueé (maqueta 2E). */
export function BlockedView({
  people,
  played = [],
  unblockAction,
}: {
  people: BlockedPerson[]
  /** Mis últimos partidos: las personas se señalan desde ahí. */
  played?: PlayedMatch[]
  unblockAction: UnblockPersonAction
}) {
  const router = useRouter()
  const [asking, setAsking] = useState<BlockedPerson | null>(null)

  return (
    <main className="rs-screen">
      <header className="rs-top">
        <Link href="/rival/perfil" className="rs-icon-btn" aria-label="Volver">
          <span aria-hidden="true">←</span>
        </Link>
      </header>
      <h1 className="rs-h1">Bloquear o denunciar</h1>
      <p className="rs-when">Abrí el partido donde estaba y tocá a esa persona.</p>
      {played.length > 0 ? (
        <ul>
          {played.map((m) => (
            <li key={m.code}>
              <Link href={`/rival/p/${m.code}`} className="rs-fijo-card">
                <span>
                  <b>{matchdayDayTime(m.startsAt)}</b>
                  <small>{m.tenantName}</small>
                </span>
                <i aria-hidden="true">›</i>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rs-note text-left">Cuando juegues un partido, lo encontrás acá.</p>
      )}

      <h2 className="rs-section">Personas bloqueadas</h2>
      <p className="rs-hint">Esta lista la ves solo vos.</p>

      {people.length === 0 ? (
        <p className="rs-note">No tenés a nadie bloqueado.</p>
      ) : (
        <ul>
          {people.map((p) => (
            <li key={p.blockId} className="rs-member">
              <span className="rs-avatar" aria-hidden="true">
                {initialOf(p.nickname)}
              </span>
              <b>{p.nickname}</b>
              <button
                type="button"
                className="rs-ghost"
                aria-label={`Desbloquear a ${p.nickname}`}
                onClick={() => setAsking(p)}
              >
                Desbloquear
              </button>
            </li>
          ))}
        </ul>
      )}
      {asking ? (
        <ConfirmStepSheet
          title={`¿Desbloquear a ${asking.nickname}?`}
          description="Vuelven a verse los avisos. Para bloquear a esa persona de nuevo tenés que encontrarla en un partido."
          confirmLabel="Sí, desbloquear"
          pendingLabel="Desbloqueando…"
          action={() => unblockAction(asking.blockId)}
          onDone={() => {
            setAsking(null)
            router.refresh()
          }}
          onBack={() => setAsking(null)}
        />
      ) : null}
    </main>
  )
}
