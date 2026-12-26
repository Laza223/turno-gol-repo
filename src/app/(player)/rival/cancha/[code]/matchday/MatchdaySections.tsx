import Link from 'next/link'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import {
  closedQuotaLabel,
  matchdayBadge,
  matchdayHeadline,
  matchdayState,
  matchdayWhere,
  quotaLabel,
} from '@/modules/rival/matchday-display'
import { MAX_GUESTS_PER_HOST } from '@/modules/rival/matchday.schema'
import type { PitchView } from '@/modules/rival/matchday-pitch'
import type { MatchdayPublic } from '@/modules/rival/matchday.types'
import { BackLink } from '../../../stadium/BackLink'
import { RivalLogo } from '../../../stadium/RivalLogo'

/** Cabezal de La cancha: marca, "Pasar link", estado, título y cuándo. */
export function MatchdayHead({
  match,
  now,
  canShare,
  onShare,
  onState,
  fijo = null,
  moved = false,
}: {
  fijo?: { fijoId: string | null; customName: string | null } | null
  /** El complejo movió el turno y el grupo todavía no lo dio por visto. */
  moved?: boolean
  match: MatchdayPublic
  now: Date
  canShare: boolean
  onShare: () => void
  /** Quien gestiona toca "Turno reservado ›" para ver de dónde salió y desvincular (1G). */
  onState?: () => void
}) {
  const state = moved ? ({ label: 'Turno cambiado', tone: 'amber' } as const) : matchdayState(match)
  const dot = (
    <span
      className={cn(
        'rs-dot',
        state.tone === 'amber' && 'rs-dot--amber',
        state.tone === 'red' && 'rs-dot--red',
      )}
      aria-hidden="true"
    />
  )
  return (
    <>
      <header className="rs-top">
        <div className="flex items-center gap-2">
          <BackLink />
          <RivalLogo />
        </div>
        {canShare ? (
          <button type="button" className="rs-ghost" onClick={onShare}>
            Pasar link <span aria-hidden="true">↗</span>
          </button>
        ) : null}
      </header>

      <div className="rs-badges">
        {fijo?.fijoId ? (
          <Link href={`/rival/fijos/${fijo.fijoId}`} className="rs-badge min-h-11">
            {fijo.customName ?? matchdayBadge(match)} <span aria-hidden="true">›</span>
          </Link>
        ) : (
          <span className="rs-badge">{fijo?.customName ?? matchdayBadge(match)}</span>
        )}
        {onState ? (
          <button type="button" className="rs-state-btn" onClick={onState}>
            {dot}
            {state.label} <span aria-hidden="true">›</span>
          </button>
        ) : (
          <span className="rs-state">
            {dot}
            {state.label}
          </span>
        )}
      </div>
      <h1 className="rs-h1">{matchdayHeadline(match.startsAt, now)}</h1>
      <p className="rs-when">{matchdayWhere(match)}</p>
    </>
  )
}

/** El aviso ámbar según el estado del partido y del turno (uno solo, el más fuerte). */
export function MatchdayStatusNote({
  match,
  past,
  playing = false,
  canLink = false,
  canLoadResult = false,
  canSearch = false,
}: {
  match: MatchdayPublic
  past: boolean
  /** Empezó y el turno no terminó: el resultado todavía no se carga. */
  playing?: boolean
  /** Quien gestiona, pasada la hora y sin resultado (maqueta 3A). */
  canLoadResult?: boolean
  /** Quien gestiona puede vincular el turno que anotó el complejo. */
  canLink?: boolean
  /** Con el turno vinculado podría publicar "Buscar gente": se le dice qué le falta. */
  canSearch?: boolean
}) {
  if (match.status === 'canceled') {
    return <p className="rs-amber">Este partido se canceló. Si querés jugar, armá otro.</p>
  }
  if (match.bookingState === 'lost') {
    return (
      <p className="rs-amber">
        El complejo canceló el turno de este partido, así que no se puede anotar nadie más.
        {match.canManage ? null : ' Hablá con quien lo armó.'}
      </p>
    )
  }
  if (canLoadResult) {
    return (
      <p className="rs-amber">
        Este partido ya se jugó. Cargá el resultado para que quede en el historial del grupo.
      </p>
    )
  }
  if (playing) {
    return (
      <p className="rs-amber">
        {match.canManage
          ? 'Se está jugando. El resultado se carga cuando termina el partido.'
          : 'Se está jugando.'}
      </p>
    )
  }
  if (past) return <p className="rs-amber">Este partido ya se jugó.</p>
  if (match.bookingState === 'unlinked') {
    return (
      <p className="rs-amber">
        {canLink
          ? `Sin turno reservado en TurnoGol. Sirve para juntar los "Voy". Si el complejo ya te anotó, buscalo${canSearch ? ': con el turno también podés buscar gente en RIVAL' : ''}.`
          : 'Sin turno reservado en TurnoGol. Sirve para juntar los "Voy". El turno se reserva con el complejo como siempre.'}
      </p>
    )
  }
  return null
}

/** "Cargar resultado", "Buscar nuestro turno", "Armar equipos" (o "Pasar" y "Cambiar") y "+ Invitado". */
export function ManageBar({
  canResult = false,
  onResult,
  canLink = false,
  canTeams = false,
  teamsHighlight = false,
  hasTeams = false,
  canAddGuest,
  guestsFull = false,
  onLink,
  onTeams,
  onShareTeams,
  onAddGuest,
}: {
  /** Quien gestiona, pasada la hora y sin resultado (maqueta 3A). */
  canResult?: boolean
  onResult?: () => void
  /** Sin turno vigente, quien gestiona (maqueta 1D). */
  canLink?: boolean
  /** Quien gestiona, con 4 titulares o más y antes de la hora (maqueta 2D). */
  canTeams?: boolean
  /** Cancha completa: "Armar equipos" en verde. */
  teamsHighlight?: boolean
  /** Ya hay equipos guardados: se pasan de nuevo o se cambian. */
  hasTeams?: boolean
  canAddGuest: boolean
  /** Ya anoté el máximo de invitados: se dice en vez de sacar el botón sin explicación. */
  guestsFull?: boolean
  onLink?: () => void
  onTeams?: () => void
  onShareTeams?: () => void
  onAddGuest: () => void
}) {
  if (!canResult && !canLink && !canTeams && !canAddGuest && !guestsFull) return null
  return (
    // Con cuatro botones no entran en 390 px: bajan a una segunda fila.
    <div className="mt-3 flex flex-wrap gap-2 [&>*]:flex-[1_1_auto]">
      {canResult && onResult ? (
        <button type="button" className="rs-cta flex-1" onClick={onResult}>
          Cargar resultado
        </button>
      ) : null}
      {canLink && onLink ? (
        <button type="button" className="rs-ghost rs-ghost--green flex-1" onClick={onLink}>
          Buscar nuestro turno
        </button>
      ) : null}
      {canTeams && hasTeams && onShareTeams ? (
        <button type="button" className="rs-ghost flex-1" onClick={onShareTeams}>
          Pasar equipos
        </button>
      ) : null}
      {canTeams && onTeams ? (
        <button
          type="button"
          className={cn('rs-ghost flex-1', teamsHighlight && 'rs-ghost--green')}
          onClick={onTeams}
        >
          {hasTeams ? 'Cambiar equipos' : 'Armar equipos'}
        </button>
      ) : null}
      {canAddGuest ? (
        <button type="button" className="rs-ghost flex-1" onClick={onAddGuest}>
          + Invitado
        </button>
      ) : null}
      {guestsFull ? (
        <p className="rs-hint basis-full">
          Ya anotaste {MAX_GUESTS_PER_HOST} invitados, el máximo.
        </p>
      ) : null}
    </div>
  )
}

/** El cupo y el cambio entre La cancha y Lista. */
export function QuotaBar({
  match,
  highlight,
  closed = null,
  view,
  onView,
}: {
  match: MatchdayPublic
  /** Cupo completo con el partido abierto. */
  highlight: boolean
  /** Ya no se suma nadie: se jugó, o se canceló. Sin medidor ni lugares libres. */
  closed?: 'played' | 'canceled' | null
  view: PitchView
  onView: (view: PitchView) => void
}) {
  return (
    <>
      <div className="rs-count">
        <b className={cn(highlight && 'rs-full')}>
          {highlight ? <span aria-hidden="true">● </span> : null}
          {closed ? closedQuotaLabel(match.startersCount, closed === 'played') : quotaLabel(match)}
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
      {/* Medidor de lugares con los cortes del ícono; el número ya lo dice el texto de arriba. */}
      {closed ? null : (
        <div className="rs-meter" aria-hidden="true">
          {Array.from({ length: match.maxStarters }, (_, i) => (
            <i key={i} data-on={i < match.startersCount} />
          ))}
        </div>
      )}
    </>
  )
}

/** "¿Ya estás en la lista?": con sesión abre la hoja; sin sesión, el ingreso de RIVAL. */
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
        <h2 id="rs-claim-title">¿Ya estás en la lista?</h2>
        <p className="rs-row">
          <span>Si te anotaron, elegí tu nombre y quedate con ese lugar.</span>
        </p>
        <button type="button" className="rs-ghost mt-2 w-full" onClick={onClaim}>
          Elegir mi nombre
        </button>
      </section>
    )
  }
  if (!gate) return null
  return (
    <div className="rs-claim-anon">
      <span>¿Te anotó otro?</span>
      {gate}
    </div>
  )
}
