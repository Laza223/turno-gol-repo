import { DotsThreeIcon, WhatsappLogoIcon } from '@phosphor-icons/react/ssr'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { buildGroupShareHref } from '@/lib/booking/group-share'
import { cn } from '@/lib/utils'
import {
  closedQuotaLabel,
  matchdayBadge,
  matchdayHeadline,
  matchdayState,
  matchdayWhere,
  quotaLabel,
} from '@/modules/rival/matchday-display'
import type { PitchView } from '@/modules/rival/matchday-pitch'
import type { MatchdayPublic } from '@/modules/rival/matchday.types'
import { BackLink } from '../../../stadium/BackLink'
import { RivalLogo } from '../../../stadium/RivalLogo'

/** Cabezal de La cancha: marca discreta RIVAL, "Pasar link" (si aplica) y menú `···`. */
export function MatchdayHead({
  match,
  now,
  canShare,
  onShare,
  onState,
  onMenu,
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
  /** Quien gestiona toca "Turno reservado ›" para ver de dónde salió y desvincular. */
  onState?: () => void
  /** Menú `···` del partido (organizador o reportes secundarios). */
  onMenu?: () => void
}) {
  const state = moved ? ({ label: 'Turno cambiado', tone: 'amber' } as const) : matchdayState(match)
  const showState = match.bookingState !== 'unlinked' || moved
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
        <div className="flex items-center gap-2">
          {canShare ? (
            <button type="button" className="rs-ghost" onClick={onShare}>
              Pasar link <span aria-hidden="true">↗</span>
            </button>
          ) : null}
          {onMenu ? (
            <button
              type="button"
              className="rs-icon-btn"
              aria-label="Más opciones del partido"
              onClick={onMenu}
            >
              <DotsThreeIcon className="size-5" weight="bold" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </header>

      <div className="rs-badges">
        {fijo?.fijoId ? (
          <Link href={`/rival/fijos/${fijo.fijoId}`} className="rs-badge min-h-11">
            {fijo.customName ?? matchdayBadge(match)} <span aria-hidden="true">›</span>
          </Link>
        ) : (
          <span className="rs-badge">{fijo?.customName ?? matchdayBadge(match)}</span>
        )}
        {showState ? (
          onState ? (
            <button type="button" className="rs-state-btn" onClick={onState}>
              {dot}
              {state.label} <span aria-hidden="true">›</span>
            </button>
          ) : (
            <span className="rs-state">
              {dot}
              {state.label}
            </span>
          )
        ) : null}
      </div>
      <h1 className="rs-h1">{matchdayHeadline(match.startsAt, now)}</h1>
      <p className="rs-when">{matchdayWhere(match)}</p>
    </>
  )
}

/** Aviso según el estado del partido (sin cartel ámbar permanente de "Sin turno reservado"). */
export function MatchdayStatusNote({
  match,
  past,
  playing = false,
  canLoadResult = false,
}: {
  match: MatchdayPublic
  past: boolean
  /** Empezó y el turno no terminó: el resultado todavía no se carga. */
  playing?: boolean
  /** Quien gestiona, pasada la hora y sin resultado. */
  canLoadResult?: boolean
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
  return null
}

/**
 * Acción progresiva única del organizador según la etapa del partido (IA-RIVAL §3.6):
 * 1. Abierto con lugares libres: `Pasar link por WhatsApp` (sincrónico) + secundario `Falta gente`.
 * 2. Cancha completa antes de la hora: `Armar equipos` (o `Pasar equipos por WhatsApp`).
 * 3. Terminado sin resultado: `Cargar resultado`.
 * 4. Terminado con resultado: `Compartir resultado`.
 */
export function OrganizerActionBar({
  stage,
  inviteMessage,
  teamsMessage,
  hasSearch,
  onOpenSearch,
  onTeams,
  onResult,
  onShareResult,
}: {
  stage: 'open_slots' | 'full_draft' | 'full_share_teams' | 'load_result' | 'share_result' | null
  inviteMessage: string
  teamsMessage: string | null
  hasSearch: boolean
  onOpenSearch: () => void
  onTeams: () => void
  onResult: () => void
  onShareResult: () => void
}) {
  if (!stage) return null

  if (stage === 'open_slots') {
    return (
      <div className="mt-3 flex flex-wrap gap-2">
        <a
          className="rs-cta rs-cta--wa flex-1"
          href={buildGroupShareHref(inviteMessage)}
          target="_blank"
          rel="noopener noreferrer"
        >
          <WhatsappLogoIcon className="size-4 shrink-0" weight="fill" aria-hidden="true" />
          <span>Pasar link por WhatsApp</span>
        </a>
        {hasSearch ? (
          <button type="button" className="rs-ghost" onClick={onOpenSearch}>
            Falta gente
          </button>
        ) : null}
      </div>
    )
  }

  if (stage === 'full_draft') {
    return (
      <div className="mt-3 flex gap-2">
        <button type="button" className="rs-cta flex-1" onClick={onTeams}>
          Armar equipos
        </button>
      </div>
    )
  }

  if (stage === 'full_share_teams' && teamsMessage) {
    return (
      <div className="mt-3 flex gap-2">
        <a
          className="rs-cta rs-cta--wa flex-1"
          href={buildGroupShareHref(teamsMessage)}
          target="_blank"
          rel="noopener noreferrer"
        >
          <WhatsappLogoIcon className="size-4 shrink-0" weight="fill" aria-hidden="true" />
          <span>Pasar equipos por WhatsApp</span>
        </a>
      </div>
    )
  }

  if (stage === 'load_result') {
    return (
      <div className="mt-3 flex gap-2">
        <button type="button" className="rs-cta flex-1" onClick={onResult}>
          Cargar resultado
        </button>
      </div>
    )
  }

  if (stage === 'share_result') {
    return (
      <div className="mt-3 flex gap-2">
        <button type="button" className="rs-cta flex-1" onClick={onShareResult}>
          Compartir resultado
        </button>
      </div>
    )
  }

  return null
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
