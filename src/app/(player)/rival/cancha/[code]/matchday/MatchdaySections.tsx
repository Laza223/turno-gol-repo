import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import {
  matchdayBadge,
  matchdayState,
  matchdayTitle,
  matchdayWhen,
  quotaLabel,
} from '@/modules/rival/matchday-display'
import type { PitchView } from '@/modules/rival/matchday-pitch'
import type { MatchdayPublic } from '@/modules/rival/matchday.types'

/** Cabezal de La cancha: marca, "Pasar link", estado, título y cuándo. */
export function MatchdayHead({
  match,
  canShare,
  onShare,
}: {
  match: MatchdayPublic
  canShare: boolean
  onShare: () => void
}) {
  const state = matchdayState(match)
  return (
    <>
      <header className="rs-top">
        <span className="rs-brand">
          RIVAL<small>powered by TurnoGol</small>
        </span>
        {canShare ? (
          <button type="button" className="rs-ghost" onClick={onShare}>
            Pasar link <span aria-hidden="true">↗</span>
          </button>
        ) : null}
      </header>

      <div className="rs-badges">
        <span className="rs-badge">{matchdayBadge(match)}</span>
        <span className="rs-state">
          <span
            className={cn(
              'rs-dot',
              state.tone === 'amber' && 'rs-dot--amber',
              state.tone === 'red' && 'rs-dot--red',
            )}
            aria-hidden="true"
          />
          {state.label}
        </span>
      </div>
      <h1 className="rs-h1">{matchdayTitle(match)}</h1>
      <p className="rs-when">{matchdayWhen(match)}</p>
    </>
  )
}

/** El aviso ámbar según el estado del partido y del turno (uno solo, el más fuerte). */
export function MatchdayStatusNote({ match, past }: { match: MatchdayPublic; past: boolean }) {
  if (match.status === 'canceled') {
    return <p className="rs-amber">Este partido se canceló. Si querés jugar, armá otro.</p>
  }
  if (match.bookingState === 'lost') {
    return (
      <p className="rs-amber">
        El complejo canceló el turno de este partido, así que no se puede anotar nadie más.
      </p>
    )
  }
  if (past) return <p className="rs-amber">Este partido ya se jugó.</p>
  if (match.bookingState === 'unlinked') {
    return (
      <p className="rs-amber">
        Sin turno reservado en TurnoGol. Sirve para juntar los &quot;Voy&quot;. El turno se reserva
        con el complejo como siempre.
      </p>
    )
  }
  return null
}

/** "+ Invitado" y "Cancelar partido". */
export function ManageBar({
  canAddGuest,
  canCancel,
  onAddGuest,
  onCancel,
}: {
  canAddGuest: boolean
  canCancel: boolean
  onAddGuest: () => void
  onCancel: () => void
}) {
  if (!canAddGuest && !canCancel) return null
  return (
    <div className="mt-3 flex gap-2">
      {canAddGuest ? (
        <button type="button" className="rs-ghost flex-1" onClick={onAddGuest}>
          + Invitado
        </button>
      ) : null}
      {canCancel ? (
        <button type="button" className="rs-ghost rs-ghost--danger flex-1" onClick={onCancel}>
          Cancelar partido
        </button>
      ) : null}
    </div>
  )
}

/** El cupo y el cambio entre La cancha y Lista. */
export function QuotaBar({
  match,
  highlight,
  view,
  onView,
}: {
  match: MatchdayPublic
  /** Cupo completo con el partido abierto. */
  highlight: boolean
  view: PitchView
  onView: (view: PitchView) => void
}) {
  return (
    <div className="rs-count">
      <b className={cn(highlight && 'rs-full')}>
        {highlight ? <span aria-hidden="true">● </span> : null}
        {quotaLabel(match)}
      </b>
      <div className="rs-seg" role="group" aria-label="Cómo ver el plantel">
        <button type="button" aria-pressed={view === 'pitch'} onClick={() => onView('pitch')}>
          La cancha
        </button>
        <button type="button" aria-pressed={view === 'list'} onClick={() => onView('list')}>
          Lista
        </button>
      </div>
    </div>
  )
}

/** "¿Te anotaron como invitado?": con sesión abre la hoja; sin sesión, el ingreso de RIVAL. */
export function ClaimPrompt({
  signedIn,
  hasClaimable,
  gate,
  onClaim,
}: {
  signedIn: boolean
  hasClaimable: boolean
  gate: ReactNode
  onClaim: () => void
}) {
  if (signedIn) {
    if (!hasClaimable) return null
    return (
      <section className="rs-card" aria-labelledby="rs-claim-title">
        <h2 id="rs-claim-title">¿Te anotaron como invitado?</h2>
        <p className="rs-row">
          <span>Si tu nombre está en la lista, quedate con ese lugar.</span>
        </p>
        <button type="button" className="rs-ghost mt-2 w-full" onClick={onClaim}>
          Reclamar mi lugar
        </button>
      </section>
    )
  }
  if (!gate) return null
  return (
    <div className="rs-claim-anon">
      <span>¿Te anotaron como invitado?</span>
      {gate}
    </div>
  )
}
