'use client'

import Link from 'next/link'
import { unstable_rethrow, useRouter } from 'next/navigation'
import { startTransition, useEffect, useRef, useState, useTransition, type ReactNode } from 'react'
import { defaultPitchView, type PitchView } from '@/modules/rival/matchday-pitch'
import { buildPromotedMessage, buildTeamsMessage } from '@/modules/rival/matchday-share'
import {
  MAX_GUESTS_PER_HOST,
  MIN_TEAM_STARTERS,
  type MatchdayRole,
} from '@/modules/rival/matchday.schema'
import type {
  MatchdayLinkInfo,
  MatchdayPublic,
  MatchdayResult,
  MatchdayRosterEntry,
  MatchdayTeams,
} from '@/modules/rival/matchday.types'
import { looksLikeMe } from '@/modules/rival/match-list'
import { RIVAL_OFFLINE_MESSAGE } from '@/modules/rival/rival-copy'
import { canLoadResult, resultOpensAt } from '@/modules/rival/post-match'
import { teamsUneven } from '@/modules/rival/team-balance'
import type { TurnChange } from '@/modules/rival/hoy.types'
import type { AckTurnChangeAction } from '../../../hoy-actions'
import type {
  AcceptCardAndClaimAction,
  AcceptCardAndJoinAction,
  AddGuestAction,
  CancelMatchdayAction,
  ClaimGuestAction,
  DraftTeamsAction,
  JoinMatchdayAction,
  LeaveMatchdayAction,
  LinkGridBookingAction,
  RemoveGuestAction,
  RevertGuestClaimAction,
  SaveResultAction,
  SaveTeamsAction,
  SetProfileAction,
  SkipProfileAction,
  UnlinkBookingAction,
} from '../../../matchday-actions'
import {
  DotsButton,
  NameReportSheet,
  PersonMenuSheet,
  type NameOption,
  type SafetyActions,
} from '../../../safety/PersonSheets'
import type { AcceptedApplicant, PersonRef } from '@/modules/rival/safety.types'
import { NicknameSheet } from '../../../stadium/NicknameSheet'
import { dropUrlParam } from '../../../p/[code]/drop-url-param'
import { AddGuestSheet, ClaimSheet, GuestChangeSheet, LeaveSheet } from './GuestSheets'
import { LinkedSheet, LinkSheet } from './LinkSheets'
import { anonStarters } from './anon-starters'
import { BenchCard, GuestsCard, Pitch, StartersList } from './MatchdayRoster'
import { CancelSheet, PromotedSheet, ShareSheet, TeamsSavedSheet } from './MatchdaySheets'
import { ProfileSheet } from './ProfileSheet'
import { TurnChangeCard } from './TurnChangeCard'
import { TeamPitch } from './TeamPitch'
import { TeamsEditor, type TeamsEditorResult } from './TeamsEditor'
import { MatchdayResultCard } from './MatchdayResult'
import { PostMatchEditor, type PostMatchResult } from './PostMatchEditor'
import { ResultShareSheet } from './ResultShareSheet'
import { Dock, type MatchdayEntryGates } from './MatchdayDock'
import {
  ClaimPrompt,
  ManageBar,
  MatchdayHead,
  MatchdayStatusNote,
  QuotaBar,
} from './MatchdaySections'

const AUTO_JOIN_PREFIX = 'tg-rival-md-auto-join:'
const AUTO_CLAIM_PREFIX = 'tg-rival-md-auto-claim:'

/** Lo que estaba por hacer cuando la base pidió el apodo. */
type PendingCard =
  | { kind: 'join'; role: MatchdayRole }
  /** `name`: el del lugar que eligió; es el apodo que se propone. */
  | { kind: 'claim'; entryId: string; name: string }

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
  /** Viene de "Pasar el link" del plantel (`?pasar=1`): abre esa hoja. */
  openShare?: boolean
  /** Quiso armarlo y ya existía (`?creado=ya`): su lista o su elección del arco no cambiaron nada. */
  keptAsIs?: boolean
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
  /** Turno de la grilla (Sprint 2): `null` sin sesión o si no gestiona. */
  linkInfo: MatchdayLinkInfo | null
  /** Está en la lista de RIVAL: con turno puede publicar "Buscar gente". */
  canSearch?: boolean
  linkAction: LinkGridBookingAction
  unlinkAction: UnlinkBookingAction
  /** Equipos guardados (Sprint 2): `null` sin sesión o si todavía no se armaron. */
  teams: MatchdayTeams | null
  setProfileAction: SetProfileAction
  skipProfileAction: SkipProfileAction
  draftTeamsAction: DraftTeamsAction
  saveTeamsAction: SaveTeamsAction
  /** Resultado guardado (entrega 3): `null` sin sesión o si todavía no se cargó. */
  result: MatchdayResult | null
  saveResultAction: SaveResultAction
  /** El Fijo del partido: nombre propio y, si soy miembro, su id. Sin sesión, `null`. */
  fijo?: { fijoId: string | null; customName: string | null } | null
  /** Aceptó las reglas de RIVAL: tiene Carta para ver. */
  hasCard?: boolean
  /** El complejo movió o canceló el turno y todavía no empezó. Sin sesión, `null`. */
  turnChange?: TurnChange | null
  ackChangeAction?: AckTurnChangeAction
  /** "Se busca" (entrega 6): solo para quien maneja. */
  searchSlot?: ReactNode
  /** Bloquear y denunciar (Sprint 4). Sin sesión, no hay menús. */
  safety?: SafetyActions | undefined
  /** Ya jugado y lo manejo: quienes entraron por un aviso (su lugar puede no estar en la lista). */
  fromSearch?: AcceptedApplicant[]
}

type Promoted = { names: string[]; quota: string; message: string }

/**
 * La cancha (maqueta 1): el partido del grupo por su link. Cabezal, cupo, Cancha/Lista, banco y el
 * dock de abajo ("Voy · Jugador" / "Voy al arco", "✓ Vas" / "Me bajo"). Se refresca al volver a la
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
  const [notice, setNotice] = useState<string | null>(
    props.keptAsIs
      ? 'Este partido ya estaba armado y quedó como estaba. Revisá quiénes van y el arco.'
      : null,
  )
  const [leaveOpen, setLeaveOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(props.justCreated || props.openShare === true)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [promoted, setPromoted] = useState<Promoted | null>(null)
  const [linkOpen, setLinkOpen] = useState(false)
  const [linkedOpen, setLinkedOpen] = useState(false)
  /** El cuestionario abierto tras el primer "Voy", con el rol con el que se anotó. */
  const [profileRole, setProfileRole] = useState<MatchdayRole | null>(null)
  const [teamsOpen, setTeamsOpen] = useState(false)
  const [teamsMessage, setTeamsMessage] = useState<string | null>(null)
  const [resultOpen, setResultOpen] = useState(false)
  const [resultShareOpen, setResultShareOpen] = useState(false)
  const [person, setPerson] = useState<{ person: PersonRef; name: string } | null>(null)
  const [nameReport, setNameReport] = useState<NameOption[] | null>(null)
  /** Tocó "Voy" y puede que ya esté en la lista: primero se le pregunta, con el rol que eligió. */
  const [joinAfter, setJoinAfter] = useState<MatchdayRole | null>(null)
  const autoStarted = useRef(false)
  const autoClaimStarted = useRef(false)
  const lastRefreshAtRef = useRef(0)

  const full = match.startersCount >= match.maxStarters
  const past = match.startsAt.getTime() <= now.getTime()
  const open = match.status === 'open' && !past
  const canJoin = open && match.bookingState !== 'lost'
  const rotating = match.rotatingGoal === true
  const gkFull = rotating || match.goalkeepersCount >= 2
  const missing = Math.max(0, match.maxStarters - match.startersCount)
  // Los que se parecen a mi nombre, primero: con la lista pegada pueden ser más de veinte.
  const isLikeMe = (g: MatchdayRosterEntry) => looksLikeMe(g.displayName, props.nicknameDefault)
  const canBeMe = roster.filter((r) => r.canClaim)
  const claimable = [...canBeMe.filter(isLikeMe), ...canBeMe.filter((g) => !isLikeMe(g))]

  // El aviso queda arriba del dock: se va solo para no tapar la lista.
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), NOTICE_MS)
    return () => window.clearTimeout(timer)
  }, [notice])

  // Volver a la pestaña (de WhatsApp, por ejemplo) trae el plantel al día,
  // con cooldown y chequeo de conexión para no bombardear al router.
  useEffect(() => {
    const VISIBILITY_REFRESH_COOLDOWN_MS = 10_000
    function onVisible() {
      if (document.visibilityState !== 'visible' || navigator.onLine === false) return
      const nowMs = Date.now()
      if (nowMs - lastRefreshAtRef.current < VISIBILITY_REFRESH_COOLDOWN_MS) return
      lastRefreshAtRef.current = nowMs
      router.refresh()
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
          startTransition(() => {
            if (res.completedQuota) setAnimateLights(true)
            if (res.askProfile) setProfileRole(role)
          })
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

  /**
   * "Voy": si hay una lista sin reclamar (relación "Invitado"), si alguno de los anotados sin cuenta
   * parece ser esta persona o si la cancha está llena, pregunta antes. Si no, ocuparía dos lugares.
   */
  function requestJoin(role: MatchdayRole) {
    const mayBeListed =
      claimable.length > 0 &&
      (full || claimable.some((g) => g.guestRelation === 'guest' || isLikeMe(g)))
    if (!mayBeListed) {
      join(role)
      return
    }
    setError(null)
    setJoinAfter(role)
    setClaimOpen(true)
  }

  // Vuelta del login: el intento sale de la URL y el "Voy" se manda UNA sola vez (ref contra
  // StrictMode + sessionStorage por partido). Diferido: el router tiene que enterarse del cambio.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      dropUrlParam(props.intentParam)
      dropUrlParam('creado')
      dropUrlParam('pasar')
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
      requestJoin(props.autoJoinRole)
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
      setJoinAfter(null)
      return null
    }
    if ('code' in res && res.code === 'welcome_required') {
      setClaimOpen(false)
      setJoinAfter(null)
      const name = roster.find((r) => r.entryId === entryId)?.displayName ?? props.nicknameDefault
      setPendingCard({ kind: 'claim', entryId, name })
      return null
    }
    if ('code' in res && res.code === 'taken') {
      // Otro se quedó con ese lugar: la hoja se cierra y la vista (ya refrescada) lo muestra.
      setClaimOpen(false)
      setJoinAfter(null)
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
        } else startTransition(() => setNotice('Listo, te bajaste.'))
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
    setNotice(promotedNotice(res.promoted))
    return null
  }

  /** La hoja de apodo: acepta la carta y hace lo que estaba pendiente (Voy o reclamar). */
  async function acceptCard(nickname: string): Promise<{ error: string } | null> {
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
    if (res.askProfile) setProfileRole(role)
    return null
  }

  const me = roster.find((r) => r.isMe)
  const myGuests = roster.filter((r) => r.isMyGuest).length
  const mayAddGuests = canJoin && match.myStatus !== null
  const canAddGuest = mayAddGuests && myGuests < MAX_GUESTS_PER_HOST
  const manageableGuests = roster.filter((r) => r.canRemove || r.canRevert)
  // Los que salen conmigo si me bajo (`rival_md_leave`): mis invitados sin reclamar.
  const leavingWithMe = roster.filter((r) => r.isMyGuest && !r.claimed).map((r) => r.displayName)
  const canClaim = canJoin && match.myStatus === null

  const linkInfo = props.linkInfo
  const canLink = linkInfo?.canLink === true
  const turnChange =
    signedIn && match.status === 'open' && !past ? (props.turnChange ?? null) : null
  // "Turno reservado ›" se toca solo con turno vigente y para quien puede desvincular.
  const canOpenLinked = match.bookingState === 'verified' && linkInfo?.canUnlink === true

  const starters = roster.filter((r) => r.status === 'starter')
  const bench = roster.filter((r) => r.status === 'bench')

  // Equipos (Sprint 2): con sesión y guardados. Un titular sin equipo (no debería pasar: lo pone el
  // trigger) se dibuja sin pechera.
  const teams = signedIn ? props.teams : null
  const teamOf = (entryId: string) => (teams ? (teams.byEntry[entryId] ?? 'white') : null)
  const whiteTeam = teams ? starters.filter((s) => teamOf(s.entryId) === 'white') : []
  const bibTeam = teams ? starters.filter((s) => teamOf(s.entryId) === 'bib') : []
  const myTeam = me && me.status === 'starter' ? teamOf(me.entryId) : null
  const canTeams =
    signedIn && match.canManage && canJoin && match.startersCount >= MIN_TEAM_STARTERS
  // Se bajaron del mismo lado y nadie los reemplazó: ya no son parejos y quien gestiona rearma.
  const teamsBroken =
    canTeams &&
    teams !== null &&
    teamsUneven({ white: whiteTeam.map((s) => s.entryId), bib: bibTeam.map((s) => s.entryId) })

  /** La hoja con los dos equipos para el grupo: al guardarlos y con "Pasar equipos". */
  function shareTeams(white: MatchdayRosterEntry[], bib: MatchdayRosterEntry[]) {
    const side = (list: MatchdayRosterEntry[]) =>
      list.map((e) => ({ name: e.displayName, goalkeeper: e.role === 'goalkeeper' }))
    setTeamsMessage(
      buildTeamsMessage(
        match,
        { white: side(white), bib: side(bib), bench: bench.map((b) => b.displayName) },
        props.shareUrl,
      ),
    )
  }

  function closeTeams(result: TeamsEditorResult | null) {
    setTeamsOpen(false)
    if (!result) return
    if (result.kind === 'stale') {
      setError(result.error)
      return
    }
    const byId = new Map(result.starters.map((s) => [s.entryId, s]))
    const side = (ids: string[]) =>
      ids.flatMap((id) => {
        const e = byId.get(id)
        return e ? [e] : []
      })
    shareTeams(side(result.teams.white), side(result.teams.bib))
  }
  // Post-partido (entrega 3): con sesión. Cargar, pasada la hora; corregir, dentro de las 24 h.
  const result = signedIn ? props.result : null
  const canResult = signedIn && canLoadResult(match, result, now)
  const canCorrect = signedIn && match.canManage && result?.correctable === true
  // Empezó y el turno no terminó: el resultado se carga al final (migr. 143).
  const playing =
    match.status === 'open' &&
    match.bookingState !== 'lost' &&
    past &&
    now.getTime() < resultOpensAt(match).getTime()

  // Ya no se suma nadie: se jugó, o no se va a jugar. Sin "faltan 2", medidor ni lugares libres.
  const lost = match.bookingState === 'lost'
  const closed =
    match.status !== 'open' || lost ? 'canceled' : past && !playing ? ('played' as const) : null
  const shownStarters = closed ? Math.max(match.startersCount, 2) : match.maxStarters

  function closeResult(res: PostMatchResult | null) {
    setResultOpen(false)
    if (!res) return
    if (res.kind === 'stale') setError(res.error)
    else setNotice('Listo. El resultado quedó guardado.')
  }

  const pitchStarters = signedIn
    ? starters
    : anonStarters(match.startersCount, match.goalkeepersCount)

  // A alguien con cuenta se lo bloquea o denuncia; a un invitado sin cuenta, solo el nombre.
  function optionsFor(e: MatchdayRosterEntry): (() => void) | null {
    if (!signedIn || !props.safety || e.isMe) return null
    if (e.origin === 'self' || e.claimed) {
      return () =>
        setPerson({ person: { kind: 'entry', ref: e.entryId, code }, name: e.displayName })
    }
    // El mío, o uno que puedo sacar: está "Sacar" en Invitados.
    if (e.isMyGuest || e.canRemove) return null
    return () =>
      setNameReport([
        {
          label: 'Denunciar el nombre',
          name: e.displayName,
          target: { kind: 'guest', ref: e.entryId, code },
        },
      ])
  }
  const customName = signedIn && props.safety ? (props.fijo?.customName ?? null) : null

  return (
    <main className="rs-screen">
      <MatchdayHead
        match={match}
        now={now}
        // Antes de entrar, pasar el link no es lo que vino a hacer.
        canShare={open && signedIn && (match.myStatus !== null || match.canManage)}
        onShare={() => setShareOpen(true)}
        fijo={props.fijo ?? null}
        moved={turnChange?.kind === 'moved'}
        {...(canOpenLinked ? { onState: () => setLinkedOpen(true) } : {})}
      />

      {turnChange && props.ackChangeAction ? (
        <TurnChangeCard
          code={code}
          change={turnChange}
          tenantName={match.tenantName}
          shareUrl={props.shareUrl}
          isFijo={match.kind === 'fijo'}
          canManage={match.canManage}
          rearmHref={
            props.fijo?.fijoId ? `/rival/armar?fijo=${props.fijo.fijoId}&otro=1` : '/rival/armar'
          }
          ackAction={props.ackChangeAction}
        />
      ) : null}
      {/* Con el aviso de turno cancelado arriba, la nota de siempre repetiría lo mismo. */}
      {turnChange?.kind === 'canceled' || (result && closed === 'played') ? null : (
        <MatchdayStatusNote
          match={match}
          past={past}
          playing={playing}
          canLink={canLink}
          canLoadResult={canResult}
          canSearch={props.canSearch === true}
        />
      )}

      {result ? (
        <MatchdayResultCard
          result={result}
          roster={roster}
          onCorrect={canCorrect ? () => setResultOpen(true) : null}
          onShare={() => setResultShareOpen(true)}
        />
      ) : null}
      {result && props.fijo?.fijoId ? (
        <Link href={`/rival/fijos/${props.fijo.fijoId}`} className="rs-ghost mt-3 w-full">
          Ver tabla del grupo
        </Link>
      ) : null}
      {result && props.hasCard ? (
        <Link href="/rival/perfil" className="rs-ghost mt-3 w-full">
          Ver tu Carta
        </Link>
      ) : null}

      {myTeam ? (
        <p className="rs-mypill">
          <i className={myTeam === 'bib' ? 'rs-ring rs-ring--bib' : 'rs-ring rs-ring--white'} />
          {closed === 'played' ? 'Jugaste' : 'Jugás'} {myTeam === 'bib' ? 'con' : 'sin'} pechera
        </p>
      ) : null}

      <ManageBar
        canResult={canResult}
        onResult={() => setResultOpen(true)}
        canLink={canLink}
        onLink={() => setLinkOpen(true)}
        canTeams={canTeams}
        teamsHighlight={(full && !teams) || teamsBroken}
        hasTeams={teams !== null}
        onTeams={() => setTeamsOpen(true)}
        onShareTeams={() => shareTeams(whiteTeam, bibTeam)}
        canAddGuest={canAddGuest}
        guestsFull={mayAddGuests && !canAddGuest}
        onAddGuest={() => setGuestOpen(true)}
      />

      {props.searchSlot}

      {teamsBroken ? <p className="rs-note">Cambió la lista. Rearmá los equipos.</p> : null}

      {/* Antes del dibujo: con la lista pegada, encontrarse es lo primero que hace el que llega. */}
      {canClaim && (signedIn || !full) ? (
        <ClaimPrompt
          signedIn={signedIn}
          hasClaimable={claimable.length > 0}
          gate={props.entryGates?.claim ?? null}
          onClaim={() => setClaimOpen(true)}
        />
      ) : null}

      <QuotaBar
        match={match}
        highlight={full && open && !lost}
        closed={closed}
        view={view}
        onView={setView}
      />
      {!signedIn && view === 'pitch' && match.startersCount > 0 ? (
        <p className="rs-hint mb-2">Los nombres se ven al entrar.</p>
      ) : null}

      {view === 'pitch' && teams ? (
        <TeamPitch
          white={whiteTeam}
          bib={bibTeam}
          maxStarters={shownStarters}
          rotating={rotating}
          lightsOn={full && match.status === 'open'}
          optionsFor={optionsFor}
        />
      ) : view === 'pitch' ? (
        <Pitch
          starters={pitchStarters}
          maxStarters={shownStarters}
          rotating={rotating}
          lightsOn={full && match.status === 'open'}
          animate={animateLights}
          optionsFor={optionsFor}
        />
      ) : (
        <StartersList
          starters={starters}
          {...(teams ? { teamOf } : {})}
          anonCount={signedIn ? null : match.startersCount}
          missing={closed ? 0 : missing}
          optionsFor={optionsFor}
        />
      )}
      <BenchCard
        bench={bench}
        anonCount={signedIn ? null : match.benchCount}
        optionsFor={optionsFor}
      />
      {props.safety && props.fromSearch && props.fromSearch.length > 0 ? (
        <section className="rs-card" aria-labelledby="rs-from-search">
          <h2 id="rs-from-search">Entraron por un aviso</h2>
          <ul>
            {props.fromSearch.map((a) => (
              <li key={a.applicationId} className="rs-row">
                <b className="font-medium">{a.nickname}</b>
                <DotsButton
                  name={a.nickname}
                  onClick={() =>
                    setPerson({
                      person: { kind: 'application', ref: a.applicationId, code: null },
                      name: a.nickname,
                    })
                  }
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {open ? (
        <GuestsCard
          guests={manageableGuests}
          onRemove={(entry) => setChange({ entry, kind: 'remove' })}
          onRevert={(entry) => setChange({ entry, kind: 'revert' })}
        />
      ) : null}
      {!signedIn && canJoin ? (
        <p className="rs-note">Entrás con Google o con tu mail. Es la misma cuenta de TurnoGol.</p>
      ) : null}

      {customName ? (
        <p className="mt-4 text-center">
          <button
            type="button"
            className="rs-link"
            onClick={() =>
              setNameReport([
                {
                  label: 'Denunciar el nombre',
                  name: customName,
                  target: { kind: 'fijo', ref: null, code },
                },
              ])
            }
          >
            Denunciar el nombre del grupo
          </button>
        </p>
      ) : null}

      {match.canManage && open ? (
        <p className="mt-6 text-center">
          <button
            type="button"
            className="rs-link rs-link--danger"
            onClick={() => setCancelOpen(true)}
          >
            Cancelar partido
          </button>
        </p>
      ) : null}

      {/* Errores y avisos arriba del dock: al final de la página quedarían tapados por él. */}
      <div className={error || notice ? 'rs-dock-note' : undefined}>
        {error ? (
          <p role="alert" className="rs-error">
            {error}
          </p>
        ) : null}
        {/* Siempre montado: un lector de pantalla anuncia el cambio (quién subió, quién quedó en el banco). */}
        <p className={notice ? 'rs-note' : 'sr-only'} role="status" data-rs-notice="">
          {notice}
        </p>
      </div>

      <Dock
        match={match}
        signedIn={signedIn}
        canJoin={canJoin}
        canLeave={open}
        full={full}
        gkFull={gkFull}
        askFirst={claimable.length > 0}
        played={past && match.status === 'open' && match.bookingState !== 'lost'}
        lost={lost}
        pending={pending}
        entryGates={props.entryGates}
        myTeam={myTeam}
        onJoin={requestJoin}
        onLeave={() => setLeaveOpen(true)}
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
          if (o) return
          setPendingCard(null)
          setNotice('Todavía no estás anotado.')
        }}
        defaultNickname={pendingCard?.kind === 'claim' ? pendingCard.name : props.nicknameDefault}
        submitLabel={cardSubmitLabel(pendingCard, full)}
        onSubmit={acceptCard}
      />
      {canAddGuest ? (
        <AddGuestSheet
          open={guestOpen}
          onOpenChange={setGuestOpen}
          hostName={me?.displayName ?? 'vos'}
          goalkeeperFull={!full && gkFull}
          rotating={rotating}
          onSubmit={addGuest}
        />
      ) : null}
      <LeaveSheet
        open={leaveOpen}
        onOpenChange={setLeaveOpen}
        guestNames={leavingWithMe}
        onBench={match.myStatus === 'bench'}
        hasBench={match.benchCount > 0}
        onConfirm={leave}
      />
      {/* Se desmonta al cerrar: la próxima vez arranca de la lista, no del "¿Sos X?" viejo. */}
      {signedIn && claimOpen ? (
        <ClaimSheet
          open={claimOpen}
          onOpenChange={(o) => {
            setClaimOpen(o)
            if (!o) setJoinAfter(null)
          }}
          guests={claimable}
          onClaim={claim}
          joinInstead={
            joinAfter === null
              ? null
              : {
                  label: full ? 'No estoy en la lista, voy al banco' : 'No estoy en la lista, voy',
                  onJoin: () => {
                    setClaimOpen(false)
                    setJoinAfter(null)
                    join(joinAfter)
                  },
                }
          }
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
      {/* Se monta al abrir: cada apertura es una búsqueda nueva. */}
      {linkOpen && linkInfo ? (
        <LinkSheet
          match={match}
          byName={linkInfo.byName}
          onOpenChange={setLinkOpen}
          linkAction={props.linkAction}
          onLinked={(option) => {
            setLinkOpen(false)
            setNotice(
              option
                ? `Listo. El partido quedó con el turno de ${option.courtName}.`
                : 'Listo. El partido quedó con su turno.',
            )
          }}
        />
      ) : null}
      {linkedOpen && linkInfo ? (
        <LinkedSheet
          match={match}
          source={linkInfo.source}
          canUnlink={linkInfo.canUnlink}
          onOpenChange={setLinkedOpen}
          unlinkAction={props.unlinkAction}
          onUnlinked={() => {
            setLinkedOpen(false)
            setNotice('Listo. El partido quedó sin turno y la lista sigue igual.')
          }}
        />
      ) : null}
      {profileRole ? (
        <ProfileSheet
          skip={{ role: profileRole, action: props.skipProfileAction }}
          onClose={() => setProfileRole(null)}
          setProfileAction={props.setProfileAction}
        />
      ) : null}
      {teamsOpen && canTeams ? (
        <TeamsEditor
          code={code}
          format={match.format}
          rotating={rotating}
          starters={starters}
          saved={savedTeams(teams, starters)}
          onClose={closeTeams}
          draftAction={props.draftTeamsAction}
          saveAction={props.saveTeamsAction}
        />
      ) : null}
      {resultOpen && (canResult || canCorrect) ? (
        <PostMatchEditor
          match={match}
          starters={starters}
          teams={teams?.byEntry ?? null}
          result={result}
          onClose={closeResult}
          saveAction={props.saveResultAction}
        />
      ) : null}
      {resultShareOpen && result ? (
        <ResultShareSheet
          // Si una recarga trae otro resultado con la hoja abierta, arranca de cero (sin imágenes viejas).
          key={resultKey(result)}
          code={code}
          hasHighlights={
            result.figuraEntryId !== null || Object.values(result.goals).some((n) => n > 0)
          }
          onOpenChange={setResultShareOpen}
        />
      ) : null}
      {person && props.safety ? (
        <PersonMenuSheet
          person={person.person}
          name={person.name}
          safety={props.safety}
          onClose={() => setPerson(null)}
        />
      ) : null}
      {nameReport && props.safety ? (
        <NameReportSheet
          options={nameReport}
          safety={props.safety}
          onClose={() => setNameReport(null)}
        />
      ) : null}
      {teamsMessage ? (
        <TeamsSavedSheet
          open
          onOpenChange={(o) => {
            if (!o) setTeamsMessage(null)
          }}
          message={teamsMessage}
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

function cardSubmitLabel(pending: PendingCard | null, full: boolean): string {
  if (pending?.kind === 'claim') return 'Listo, es mi lugar'
  return full ? 'Listo, voy al banco' : 'Listo, voy'
}

/** Cuánto queda a la vista un aviso ("Listo…", "Subió…"). */
const NOTICE_MS = 6000

/** El aviso de quién subió del banco al sacar o revertir un invitado. */
function promotedNotice(up: string[]): string | null {
  if (up.length === 0) return null
  if (up.length === 1) return `Subió ${up[0]} del banco.`
  return `Subieron ${up.slice(0, -1).join(', ')} y ${up.at(-1)} del banco.`
}

/**
 * Los equipos guardados como punto de partida del editor, solo si todos los titulares de ahora
 * tienen equipo. Si no, el editor pide unos nuevos al motor.
 */
function savedTeams(
  teams: MatchdayTeams | null,
  starters: MatchdayRosterEntry[],
): { teams: { white: string[]; bib: string[] }; manual: boolean } | null {
  if (!teams || starters.some((s) => !teams.byEntry[s.entryId])) return null
  return {
    teams: {
      white: starters.filter((s) => teams.byEntry[s.entryId] === 'white').map((s) => s.entryId),
      bib: starters.filter((s) => teams.byEntry[s.entryId] === 'bib').map((s) => s.entryId),
    },
    manual: teams.manual,
  }
}

/** Cambia si cambia cualquier dato que dibuja la tarjeta. */
function resultKey(r: MatchdayResult): string {
  return JSON.stringify([r.whiteScore, r.bibScore, r.split, r.figuraEntryId, r.verified, r.goals])
}
