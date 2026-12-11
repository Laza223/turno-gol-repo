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
import { MAX_GUESTS_PER_HOST, type MatchdayRole } from '@/modules/rival/matchday.schema'
import type { MatchdayPublic, MatchdayRosterEntry } from '@/modules/rival/matchday.types'
import { RIVAL_OFFLINE_MESSAGE } from '@/modules/rival/rival-copy'
import type {
  AcceptCardAndClaimAction,
  AcceptCardAndJoinAction,
  AddGuestAction,
  CancelMatchdayAction,
  ClaimGuestAction,
  JoinMatchdayAction,
  LeaveMatchdayAction,
  RemoveGuestAction,
  RevertGuestClaimAction,
} from '../../../matchday-actions'
import { NicknameSheet } from '../../../stadium/NicknameSheet'
import { dropUrlParam } from '../../../p/[code]/drop-url-param'
import { AddGuestSheet, ClaimSheet, GuestChangeSheet, LeaveWithGuestsSheet } from './GuestSheets'
import { anonStarters, BenchCard, GuestsCard, Pitch, StartersList } from './MatchdayRoster'
import { CancelSheet, PromotedSheet, ShareSheet } from './MatchdaySheets'

const AUTO_JOIN_PREFIX = 'tg-rival-md-auto-join:'
const AUTO_CLAIM_PREFIX = 'tg-rival-md-auto-claim:'

/** Los "Voy" y "Reclamar mi lugar" del que no tiene sesión: el ingreso de RIVAL, del servidor. */
type MatchdayEntryGates = { field: ReactNode; goalkeeper: ReactNode | null; claim: ReactNode }

/** Lo que estaba por hacer cuando la base pidió el apodo. */
type PendingCard = { kind: 'join'; role: MatchdayRole } | { kind: 'claim'; entryId: string }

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
  /** Vuelta del login con "Reclamar mi lugar" firmado: abre la elección de invitado. */
  autoClaim: boolean
  /** Param del intento en la URL (`RIVAL_INTENT_PARAM`): se saca al entrar. */
  intentParam: string
  nicknameDefault: string
  /** Solo sin sesión. */
  entryGates: MatchdayEntryGates | null
  joinAction: JoinMatchdayAction
  acceptCardAndJoinAction: AcceptCardAndJoinAction
  leaveAction: LeaveMatchdayAction
  cancelAction: CancelMatchdayAction
  addGuestAction: AddGuestAction
  removeGuestAction: RemoveGuestAction
  revertGuestClaimAction: RevertGuestClaimAction
  claimGuestAction: ClaimGuestAction
  acceptCardAndClaimAction: AcceptCardAndClaimAction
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
  const [pendingCard, setPendingCard] = useState<PendingCard | null>(null)
  const [guestOpen, setGuestOpen] = useState(false)
  const [claimOpen, setClaimOpen] = useState(false)
  const [change, setChange] = useState<{
    entry: MatchdayRosterEntry
    kind: 'remove' | 'revert'
  } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [leaveOpen, setLeaveOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(props.justCreated)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [promoted, setPromoted] = useState<Promoted | null>(null)
  const autoStarted = useRef(false)
  const autoClaimStarted = useRef(false)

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
          if ('code' in fail && fail.code === 'welcome_required') {
            setPendingCard({ kind: 'join', role })
          } else setError(fail.error)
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

  // Vuelta del login con "Reclamar mi lugar": abre la elección UNA vez (mismo guard que el Voy).
  useEffect(() => {
    if (!props.autoClaim || !signedIn || autoClaimStarted.current) return
    autoClaimStarted.current = true
    const key = `${AUTO_CLAIM_PREFIX}${code}`
    try {
      if (window.sessionStorage.getItem(key) !== null) return
      window.sessionStorage.setItem(key, '1')
    } catch {
      // Sin sessionStorage: queda el guard del ref.
    }
    if (match.myStatus || !canJoin) return
    setClaimOpen(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al montar: es la vuelta del login
  }, [])

  /** Reclamar: si la base pide el apodo, cierra la elección y abre la hoja de apodo. */
  async function claim(entryId: string): Promise<{ error: string } | null> {
    const res = await props.claimGuestAction(code, entryId)
    if (res.success) {
      setClaimOpen(false)
      return null
    }
    if ('code' in res && res.code === 'welcome_required') {
      setClaimOpen(false)
      setPendingCard({ kind: 'claim', entryId })
      return null
    }
    if ('code' in res && res.code === 'taken') {
      // Otro se quedó con ese lugar: la hoja se cierra y la vista (ya refrescada) lo muestra.
      setClaimOpen(false)
      setError(res.error)
      return null
    }
    return { error: res.error }
  }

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

  async function addGuest(input: Parameters<AddGuestAction>[1]) {
    const res = await props.addGuestAction(code, input)
    if (!res.success && 'code' in res && res.code === 'gk_full') {
      return { error: 'Ya hay dos arqueros. Anotalo de jugador.' }
    }
    if (!res.success)
      return { error: res.error, ...('field' in res && res.field ? { field: res.field } : {}) }
    setGuestOpen(false)
    setNotice(
      res.status === 'bench'
        ? `${input.name.trim()} quedó en el banco. Si alguien se baja, sube solo.`
        : null,
    )
    return null
  }

  async function confirmChange(): Promise<{ error: string } | null> {
    if (!change) return null
    const run = change.kind === 'remove' ? props.removeGuestAction : props.revertGuestClaimAction
    const res = await run(code, change.entry.entryId)
    if (!res.success) return { error: res.error }
    setChange(null)
    const up = res.promoted
    setNotice(
      up.length === 0
        ? null
        : up.length === 1
          ? `Subió ${up[0]} del banco.`
          : `Subieron ${up.slice(0, -1).join(', ')} y ${up.at(-1)} del banco.`,
    )
    return null
  }

  const me = roster.find((r) => r.isMe)
  const myGuests = roster.filter((r) => r.isMyGuest).length
  const canAddGuest = canJoin && match.myStatus !== null && myGuests < MAX_GUESTS_PER_HOST
  const manageableGuests = roster.filter((r) => r.canRemove || r.canRevert)
  // Los que salen conmigo si me bajo (`rival_md_leave`): mis invitados sin reclamar.
  const leavingWithMe = roster.filter((r) => r.isMyGuest && !r.claimed).map((r) => r.displayName)
  const claimable = roster.filter((r) => r.canClaim)
  const canClaim = canJoin && match.myStatus === null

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

      {canAddGuest || (match.canManage && open) ? (
        <div className="mt-3 flex gap-2">
          {canAddGuest ? (
            <button type="button" className="rs-ghost flex-1" onClick={() => setGuestOpen(true)}>
              + Invitado
            </button>
          ) : null}
          {match.canManage && open ? (
            <button
              type="button"
              className="rs-ghost rs-ghost--danger flex-1"
              onClick={() => setCancelOpen(true)}
            >
              Cancelar partido
            </button>
          ) : null}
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
      {open ? (
        <GuestsCard
          guests={manageableGuests}
          onRemove={(entry) => setChange({ entry, kind: 'remove' })}
          onRevert={(entry) => setChange({ entry, kind: 'revert' })}
        />
      ) : null}
      {canClaim && signedIn && claimable.length > 0 ? (
        <section className="rs-card" aria-labelledby="rs-claim-title">
          <h2 id="rs-claim-title">¿Te anotaron como invitado?</h2>
          <p className="rs-row">
            <span>Si tu nombre está en la lista, quedate con ese lugar.</span>
          </p>
          <button type="button" className="rs-ghost mt-2 w-full" onClick={() => setClaimOpen(true)}>
            Reclamar mi lugar
          </button>
        </section>
      ) : null}
      {canClaim && !signedIn && props.entryGates ? (
        <div className="rs-claim-anon">
          <span>¿Te anotaron como invitado?</span>
          {props.entryGates.claim}
        </div>
      ) : null}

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
      {/* Siempre montado: un lector de pantalla anuncia el cambio (quién subió, quién quedó en el banco). */}
      <p className={notice ? 'rs-note' : 'sr-only'} role="status" data-rs-notice="">
        {notice}
      </p>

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
        onLeave={() => (leavingWithMe.length > 0 ? setLeaveOpen(true) : leave())}
      />

      <ShareSheet
        open={shareOpen}
        onOpenChange={setShareOpen}
        created={props.justCreated}
        message={props.inviteMessage}
        url={props.shareUrl}
      />
      <NicknameSheet
        open={pendingCard !== null}
        onOpenChange={(o) => {
          if (!o) setPendingCard(null)
        }}
        defaultNickname={props.nicknameDefault}
        submitLabel={
          pendingCard?.kind === 'claim'
            ? 'Listo, reclamar mi lugar'
            : full
              ? 'Listo, voy al banco'
              : 'Listo, voy'
        }
        onSubmit={async (nickname) => {
          if (pendingCard?.kind === 'claim') {
            const res = await props.acceptCardAndClaimAction(code, pendingCard.entryId, nickname)
            if (!res.success && 'code' in res && res.code === 'taken') {
              setPendingCard(null)
              setError(res.error)
              return null
            }
            if (!res.success) return { error: res.error }
            setPendingCard(null)
            return null
          }
          const role = pendingCard?.role ?? 'field'
          const res = await props.acceptCardAndJoinAction(code, role, nickname)
          if (!res.success) return { error: res.error }
          setPendingCard(null)
          if (res.completedQuota) setAnimateLights(true)
          return null
        }}
      />
      {canAddGuest ? (
        <AddGuestSheet
          open={guestOpen}
          onOpenChange={setGuestOpen}
          hostName={me?.displayName ?? 'vos'}
          goalkeeperFull={!full && gkFull}
          onSubmit={addGuest}
        />
      ) : null}
      <LeaveWithGuestsSheet
        open={leaveOpen}
        onOpenChange={setLeaveOpen}
        guestNames={leavingWithMe}
        onConfirm={leave}
      />
      {/* Se desmonta al cerrar: la próxima vez arranca de la lista, no del "¿Sos X?" viejo. */}
      {signedIn && claimOpen ? (
        <ClaimSheet
          open={claimOpen}
          onOpenChange={setClaimOpen}
          guests={claimable}
          onClaim={claim}
        />
      ) : null}
      {change ? (
        <GuestChangeSheet
          open
          onOpenChange={(o) => {
            if (!o) setChange(null)
          }}
          entry={change.entry}
          kind={change.kind}
          onConfirm={confirmChange}
        />
      ) : null}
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
