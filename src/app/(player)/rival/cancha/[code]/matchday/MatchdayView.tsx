'use client'

import { unstable_rethrow, useRouter } from 'next/navigation'
import { startTransition, useEffect, useRef, useState, useTransition, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import {
  matchdayBadge,
  matchdayState,
  matchdayTitle,
  matchdayWhen,
  quotaLabel,
} from '@/modules/rival/matchday-display'
import { defaultPitchView, type PitchView } from '@/modules/rival/matchday-pitch'
import { buildPromotedMessage } from '@/modules/rival/matchday-share'
import type { MatchdayRole } from '@/modules/rival/matchday.schema'
import type { MatchdayPublic, MatchdayRosterEntry } from '@/modules/rival/matchday.types'
import { RIVAL_OFFLINE_MESSAGE } from '@/modules/rival/rival-copy'
import type {
  AcceptCardAndJoinAction,
  CancelMatchdayAction,
  JoinMatchdayAction,
  LeaveMatchdayAction,
} from '../../../matchday-actions'
import { NicknameSheet } from '../../../stadium/NicknameSheet'
import { dropUrlParam } from '../../../p/[code]/drop-url-param'
import { anonStarters, BenchCard, Pitch, StartersList } from './MatchdayRoster'
import { CancelSheet, PromotedSheet, ShareSheet } from './MatchdaySheets'

const AUTO_JOIN_PREFIX = 'tg-rival-md-auto-join:'

/** Los "Voy" del que no tiene sesión: el ingreso de RIVAL, armado en el servidor. */
type MatchdayEntryGates = { field: ReactNode; goalkeeper: ReactNode | null }

type Props = {
  match: MatchdayPublic
  /** Vacío sin sesión: sin sesión no hay personas. */
  roster: MatchdayRosterEntry[]
  signedIn: boolean
  now: Date
  shareUrl: string
  /** El mensaje para el grupo, sin precios (`buildMatchdayInviteMessage`). */
  inviteMessage: string
  /** Recién armado (`?creado=1`): abre "¡Partido armado!". */
  justCreated: boolean
  /** Vuelta del login con "Voy" firmado: el rol que tocó. `null` = visita normal. */
  autoJoinRole: MatchdayRole | null
  /** Param del intento en la URL (`RIVAL_INTENT_PARAM`): se saca al entrar. */
  intentParam: string
  nicknameDefault: string
  /** Solo sin sesión. */
  entryGates: MatchdayEntryGates | null
  joinAction: JoinMatchdayAction
  acceptCardAndJoinAction: AcceptCardAndJoinAction
  leaveAction: LeaveMatchdayAction
  cancelAction: CancelMatchdayAction
}

type Promoted = { names: string[]; quota: string; message: string }

/**
 * La cancha (maqueta 1): el partido del grupo por su link. Cabezal, cupo, Cancha/Lista, banco y el
 * dock de abajo ("Voy · Jugador" / "Arquero", "✓ Vas" / "Me bajo"). Se refresca al volver a la
 * pestaña y después de cada acción propia (las actions revalidan la ruta).
 */
export function MatchdayView(props: Props) {
  const { match, roster, signedIn, now } = props
  const code = match.code
  const router = useRouter()
  const [view, setView] = useState<PitchView>(() => defaultPitchView(match.format))
  const [animateLights, setAnimateLights] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, startAction] = useTransition()
  const [nicknameRole, setNicknameRole] = useState<MatchdayRole | null>(null)
  const [shareOpen, setShareOpen] = useState(props.justCreated)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [promoted, setPromoted] = useState<Promoted | null>(null)
  const autoStarted = useRef(false)

  const full = match.startersCount >= match.maxStarters
  const past = match.startsAt.getTime() <= now.getTime()
  const open = match.status === 'open' && !past
  const canJoin = open && match.bookingState !== 'lost'
  const gkFull = match.goalkeepersCount >= 2
  const state = matchdayState(match)
  const missing = Math.max(0, match.maxStarters - match.startersCount)

  // Volver a la pestaña (de WhatsApp, por ejemplo) trae el plantel al día.
  useEffect(() => {
    function onVisible() {
      if (document.visibilityState === 'visible') router.refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [router])

  function join(role: MatchdayRole) {
    setError(null)
    startAction(async () => {
      try {
        const res = await props.joinAction(code, role)
        if (res.success) {
          if (res.completedQuota) startTransition(() => setAnimateLights(true))
          return
        }
        const fail = res
        startTransition(() => {
          if ('code' in fail && fail.code === 'welcome_required') setNicknameRole(role)
          else setError(fail.error)
        })
      } catch (err) {
        unstable_rethrow(err)
        startTransition(() => setError(RIVAL_OFFLINE_MESSAGE))
      }
    })
  }

  // Vuelta del login: el intento sale de la URL y el "Voy" se manda UNA sola vez (ref contra
  // StrictMode + sessionStorage por partido). Diferido: el router tiene que enterarse del cambio.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      dropUrlParam(props.intentParam)
      dropUrlParam('creado')
      if (!props.autoJoinRole || !signedIn || autoStarted.current) return
      autoStarted.current = true
      // Se marca aunque ya esté adentro: la cookie de Google sigue viva y, después de un "Me bajo",
      // una recarga lo volvería a anotar sin que toque nada.
      const key = `${AUTO_JOIN_PREFIX}${code}`
      try {
        if (window.sessionStorage.getItem(key) !== null) return
        window.sessionStorage.setItem(key, '1')
      } catch {
        // Sin sessionStorage (modo privado): queda el guard del ref.
      }
      if (match.myStatus || !canJoin) return
      join(props.autoJoinRole)
    }, 0)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al montar: es la vuelta del login
  }, [])

  function leave() {
    setError(null)
    startAction(async () => {
      try {
        const res = await props.leaveAction(code)
        if (!res.success) {
          const msg = res.error
          startTransition(() => setError(msg))
          return
        }
        if (res.promoted.length > 0) {
          const counts = { startersCount: res.startersCount, maxStarters: res.maxStarters }
          const next: Promoted = {
            names: res.promoted,
            quota: `${res.startersCount}/${res.maxStarters}`,
            message: buildPromotedMessage({ ...match, ...counts }, res.promoted, props.shareUrl),
          }
          startTransition(() => setPromoted(next))
        }
      } catch (err) {
        unstable_rethrow(err)
        startTransition(() => setError(RIVAL_OFFLINE_MESSAGE))
      }
    })
  }

  async function cancel(): Promise<{ error: string } | null> {
    const res = await props.cancelAction(code)
    if (!res.success) return { error: res.error }
    setCancelOpen(false)
    return null
  }

  const starters = roster.filter((r) => r.status === 'starter')
  const bench = roster.filter((r) => r.status === 'bench')
  const pitchStarters = signedIn
    ? starters
    : anonStarters(match.startersCount, match.goalkeepersCount)

  return (
    <main className="rs-screen">
      <header className="rs-top">
        <span className="rs-brand">
          RIVAL<small>powered by TurnoGol</small>
        </span>
        {open ? (
          <button type="button" className="rs-ghost" onClick={() => setShareOpen(true)}>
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

      {match.status === 'canceled' ? (
        <p className="rs-amber">Este partido se canceló. Si querés jugar, armá otro.</p>
      ) : match.bookingState === 'lost' ? (
        <p className="rs-amber">
          El complejo canceló el turno de este partido, así que no se puede anotar nadie más.
        </p>
      ) : past ? (
        <p className="rs-amber">Este partido ya se jugó.</p>
      ) : match.bookingState === 'unlinked' ? (
        <p className="rs-amber">
          Sin turno reservado en TurnoGol. Sirve para juntar los &quot;Voy&quot;. El turno se
          reserva con el complejo como siempre.
        </p>
      ) : null}

      {match.canManage && open ? (
        <div className="mt-3 flex">
          <button
            type="button"
            className="rs-ghost rs-ghost--danger flex-1"
            onClick={() => setCancelOpen(true)}
          >
            Cancelar partido
          </button>
        </div>
      ) : null}

      <div className="rs-count">
        <b className={cn(full && open && 'rs-full')}>
          {full && open ? <span aria-hidden="true">● </span> : null}
          {quotaLabel(match)}
        </b>
        <div className="rs-seg" role="group" aria-label="Cómo ver el plantel">
          <button type="button" aria-pressed={view === 'pitch'} onClick={() => setView('pitch')}>
            La cancha
          </button>
          <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}>
            Lista
          </button>
        </div>
      </div>

      {view === 'pitch' ? (
        <Pitch
          starters={pitchStarters}
          maxStarters={match.maxStarters}
          lightsOn={full && match.status === 'open'}
          animate={animateLights}
        />
      ) : (
        <StartersList
          starters={starters}
          anonCount={signedIn ? null : match.startersCount}
          missing={missing}
        />
      )}
      <BenchCard bench={bench} anonCount={signedIn ? null : match.benchCount} />

      {!signedIn && canJoin ? (
        <p className="rs-note">Entrás con Google o con tu mail. Es la misma cuenta de TurnoGol.</p>
      ) : null}

      {error ? (
        <div className="rs-dock-note">
          <p role="alert" className="rs-error">
            {error}
          </p>
        </div>
      ) : null}

      <Dock
        match={match}
        signedIn={signedIn}
        canJoin={canJoin}
        canLeave={open}
        full={full}
        gkFull={gkFull}
        pending={pending}
        entryGates={props.entryGates}
        onJoin={join}
        onLeave={leave}
      />

      <ShareSheet
        open={shareOpen}
        onOpenChange={setShareOpen}
        created={props.justCreated}
        message={props.inviteMessage}
        url={props.shareUrl}
      />
      <NicknameSheet
        open={nicknameRole !== null}
        onOpenChange={(o) => {
          if (!o) setNicknameRole(null)
        }}
        defaultNickname={props.nicknameDefault}
        submitLabel={full ? 'Listo, voy al banco' : 'Listo, voy'}
        onSubmit={async (nickname) => {
          const role = nicknameRole ?? 'field'
          const res = await props.acceptCardAndJoinAction(code, role, nickname)
          if (!res.success) return { error: res.error }
          setNicknameRole(null)
          if (res.completedQuota) setAnimateLights(true)
          return null
        }}
      />
      {promoted ? (
        <PromotedSheet
          open
          onOpenChange={(o) => {
            if (!o) setPromoted(null)
          }}
          promoted={promoted.names}
          quota={promoted.quota}
          message={promoted.message}
        />
      ) : null}
      {match.canManage ? (
        <CancelSheet
          open={cancelOpen}
          onOpenChange={setCancelOpen}
          hasBooking={match.bookingState === 'verified'}
          onConfirm={cancel}
        />
      ) : null}
    </main>
  )
}

/** La barra fija de abajo: anotarse, o mi lugar y "Me bajo". */
function Dock({
  match,
  signedIn,
  canJoin,
  canLeave,
  full,
  gkFull,
  pending,
  entryGates,
  onJoin,
  onLeave,
}: {
  match: MatchdayPublic
  signedIn: boolean
  canJoin: boolean
  canLeave: boolean
  full: boolean
  gkFull: boolean
  pending: boolean
  entryGates: MatchdayEntryGates | null
  onJoin: (role: MatchdayRole) => void
  onLeave: () => void
}) {
  if (match.myStatus && canLeave) {
    const role = match.myRole === 'goalkeeper' ? 'Arquero' : 'Jugador'
    return (
      <div className="rs-dock">
        <div className="rs-status-in" role="status">
          {match.myStatus === 'starter' ? (
            <>
              <b>✓ Vas · {role}</b>
              <span>Titular</span>
            </>
          ) : (
            <>
              <b className="text-(--rs-bench)">Estás en el banco · {role}</b>
              <span>Si alguien se baja, subís solo</span>
            </>
          )}
        </div>
        <button
          type="button"
          className="rs-ghost rs-ghost--danger"
          disabled={pending}
          aria-busy={pending}
          onClick={onLeave}
        >
          {pending ? 'Bajando…' : 'Me bajo'}
        </button>
      </div>
    )
  }
  if (!canJoin) return null

  if (!signedIn) {
    if (!entryGates) return null
    return (
      <div className="rs-dock">
        {entryGates.field}
        {entryGates.goalkeeper}
      </div>
    )
  }

  const showGk = !full && !gkFull
  return (
    <div className="rs-dock">
      <button
        type="button"
        className="rs-cta rs-grow"
        disabled={pending}
        aria-busy={pending}
        onClick={() => onJoin('field')}
      >
        {pending ? 'Anotándote…' : full ? 'Voy al banco' : showGk ? 'Voy · Jugador' : 'Voy'}
      </button>
      {showGk ? (
        <button
          type="button"
          className="rs-ghost"
          disabled={pending}
          onClick={() => onJoin('goalkeeper')}
        >
          Arquero
        </button>
      ) : null}
    </div>
  )
}
