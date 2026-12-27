import { headers } from 'next/headers'
import { captureException } from '@/lib/sentry'
import { isInAppBrowser } from '@/lib/in-app-browser'
import { absoluteUrl } from '@/lib/seo/metadata'
import type { extractAuthUser } from '@/modules/auth/auth.middleware'
import { getMatchdayFijo, getRivalCard } from '@/modules/rival/fijo.service'
import { getTurnChange } from '@/modules/rival/hoy.service'
import { buildMatchdayInviteMessage } from '@/modules/rival/matchday-share'
import type { MatchdayPublic } from '@/modules/rival/matchday.types'
import {
  getMatchdayLinkInfo,
  getMatchdayPublic,
  getMatchdayResult,
  getMatchdayRoster,
  getMatchdayTeams,
  getNicknameDefault,
} from '@/modules/rival/matchday.service'
import {
  canCreateAnyMatchday,
  isMatchdayEnabled,
  isRivalClubEnabled,
} from '@/modules/rival/rival.flags'
import { listAcceptedApplicants } from '@/modules/rival/safety.service'
import { RIVAL_INTENT_PARAM } from '@/shared/security/rival-intent'
import {
  acceptCardAndClaimAction,
  acceptCardAndJoinAction,
  addGuestAction,
  cancelMatchdayAction,
  claimGuestAction,
  draftTeamsAction,
  joinMatchdayAction,
  leaveMatchdayAction,
  linkGridBookingAction,
  removeGuestAction,
  revertGuestClaimAction,
  saveResultAction,
  saveTeamsAction,
  setProfileAction,
  skipProfileAction,
  unlinkBookingAction,
} from '../../../matchday-actions'
import { ackTurnChangeAction } from '../../../hoy-actions'
import { safetyActions } from '../../../safety/safety-props'
import { RivalEntryGate } from '../../../RivalEntryGate'
import {
  closeSearchAction,
  decideApplicationAction,
  publishSearchAction,
} from '../../../search-actions'
import { loadMatchSearch } from '../../../search/load-match-search'
import { MatchSearchPanel } from '../../../search/MatchSearchPanel'
import { StadiumRoot } from '../../../stadium/StadiumRoot'
import { stadiumDisplayFont } from '../../../stadium/stadium-font'
import { RivalCardPrompts } from '../../../stadium/RivalCardPrompts'
import {
  sendRivalMagicLinkAction,
  startGoogleLoginFromRivalAction,
} from '../../../p/[code]/login-actions'
import { readRivalIntent } from '../../../p/[code]/rival-intent.server'
import type { MatchdayEntryGates } from './MatchdayDock'
import { ClubMatchPage } from '../club/ClubMatchPage'
import { MatchdayUnavailable } from './MatchdayUnavailable'
import { MatchdayView } from './MatchdayView'

/** A dónde vuelve el ingreso según lo que tocó (el `next` lleva la intención). */
const GATE_QUERY = {
  field: '',
  goalkeeper: '?rol=arquero',
  claim: '?reclamar=1',
  result: '',
} as const
const GATE_PURPOSE = { field: 'voy', goalkeeper: 'voy', claim: 'reclamar', result: 'ver' } as const

function joinGateLabel(full: boolean, showGk: boolean): string {
  if (full) return 'Voy al banco'
  return showGk ? 'Voy · Jugador' : 'Voy'
}

/** Los "Voy" y "Ya estoy en la lista" de quien no tiene sesión: el ingreso de RIVAL. */
function entryGatesFor(
  code: string,
  match: MatchdayPublic,
  inAppBrowser: boolean,
): MatchdayEntryGates {
  const gate = (to: keyof typeof GATE_QUERY, label: string, className: string) => (
    <RivalEntryGate
      next={`/rival/p/${code}${GATE_QUERY[to]}`}
      label={label}
      purpose={GATE_PURPOSE[to]}
      sendMagicLink={sendRivalMagicLinkAction}
      startGoogle={startGoogleLoginFromRivalAction}
      inAppBrowser={inAppBrowser}
      className={className}
    />
  )
  const full = match.startersCount >= match.maxStarters
  const showGk = !full && !match.rotatingGoal && match.goalkeepersCount < 2
  return {
    field: gate('field', joinGateLabel(full, showGk), full ? 'rs-ghost' : 'rs-cta rs-grow'),
    goalkeeper: showGk ? gate('goalkeeper', 'Voy al arco', 'rs-ghost') : null,
    claim: gate('claim', 'Ya estoy en la lista', full ? 'rs-cta rs-grow' : 'rs-link'),
    result: gate('result', 'Entrá para ver cómo salió', 'rs-cta rs-grow'),
  }
}

/** Vincular o desvincular el turno: solo quien gestiona. */
function loadLinkInfo(
  player: { playerId: string; email: string } | null,
  match: MatchdayPublic,
  code: string,
) {
  if (!player || !match.canManage) return Promise.resolve(null)
  return getMatchdayLinkInfo(player.playerId, canCreateAnyMatchday(player.email), code)
}

/** El aviso de cambio de turno. Si no se puede leer, el partido se muestra igual. */
function loadTurnChange(playerId: string, code: string) {
  return getTurnChange(playerId, code).catch((err: unknown) => {
    captureException(err, { tags: { module: 'rival-hoy', step: 'turn-change' } })
    return null
  })
}

/**
 * `/rival/p/[code]` con código de 12 símbolos: La cancha de RIVAL Fase 1. Con la lista de emails
 * vacía, o el partido inexistente o en un complejo oculto, "no disponible" (sin datos).
 */
export async function MatchdayPage({
  code,
  creado,
  openShare = false,
  linkToken,
  challenge,
  user,
}: {
  /** El link del desafío de un partido de club (`?desafio=`). */
  challenge?: string | undefined
  code: string
  creado: string | undefined
  /** `?pasar=1`: abre la hoja de pasar el link. */
  openShare?: boolean
  linkToken: string | undefined
  /** La sesión que ya leyó la página (no se vuelve a leer). */
  user: Awaited<ReturnType<typeof extractAuthUser>>
}) {
  const font = stadiumDisplayFont.variable
  if (!(await isMatchdayEnabled())) return <MatchdayUnavailable fontClassName={font} />

  const player = user && user.type === 'player' ? user : null
  const playerId = player ? player.playerId : null
  const match = await getMatchdayPublic(code, playerId)
  if (!match) return <MatchdayUnavailable fontClassName={font} />
  if (match.kind === 'club') {
    if (!(await isRivalClubEnabled())) return <MatchdayUnavailable fontClassName={font} />
    return (
      <ClubMatchPage
        match={match}
        playerId={playerId}
        email={player?.email ?? null}
        creado={creado}
        challenge={challenge}
        fontClassName={font}
      />
    )
  }

  const [roster, nicknameDefault, intent, ua, linkInfo, teams, result, fijo, card, turnChange] =
    await Promise.all([
      playerId ? getMatchdayRoster(playerId, code) : Promise.resolve([]),
      playerId ? getNicknameDefault(playerId) : Promise.resolve(''),
      player ? readRivalIntent(code, { email: player.email }, linkToken) : Promise.resolve(null),
      headers().then((h) => h.get('user-agent')),
      loadLinkInfo(player, match, code),
      playerId ? getMatchdayTeams(playerId, code) : Promise.resolve(null),
      // Marcador, goles y Figura: solo con sesión (reglas publicadas: link Y cuenta).
      playerId ? getMatchdayResult(playerId, code) : Promise.resolve(null),
      // El nombre propio del Fijo y el link a su tabla (solo miembros).
      playerId && match.kind === 'fijo' ? getMatchdayFijo(playerId, code) : Promise.resolve(null),
      playerId ? getRivalCard(playerId) : Promise.resolve(null),
      playerId ? loadTurnChange(playerId, code) : Promise.resolve(null),
    ])
  // El instante del render va como prop serializada: servidor y navegador usan el MISMO valor al
  // hidratar (decide "ya se jugó"), nunca un `new Date()` propio de cada lado.
  const renderedAt = new Date()
  // Al ajustar quiénes vinieron, el lugar se borra: desde acá se puede denunciar igual.
  const fromSearch =
    playerId && match.canManage && match.startsAt <= renderedAt
      ? await listAcceptedApplicants(playerId, code)
      : []

  // "Reclamar mi lugar" no se anota solo: abre la elección de invitado.
  const autoClaim = intent?.ok === true && intent.claim === true
  const autoJoinRole = intent?.ok && !autoClaim ? (intent.role ?? 'field') : null

  const searchData = player
    ? await loadMatchSearch(player, match, { canRun: match.canManage, needsRival: false })
    : null

  const shareUrl = absoluteUrl(`/rival/p/${code}`)
  const entryGates = playerId ? null : entryGatesFor(code, match, isInAppBrowser(ua))

  return (
    <StadiumRoot fontClassName={font}>
      <MatchdayView
        match={match}
        roster={roster}
        signedIn={playerId !== null}
        now={renderedAt}
        shareUrl={shareUrl}
        inviteMessage={buildMatchdayInviteMessage(match, shareUrl, {
          listed: roster.some((r) => r.origin === 'guest' && !r.claimed),
        })}
        justCreated={creado === '1' && match.canManage}
        openShare={openShare && playerId !== null}
        keptAsIs={creado === 'ya' && playerId !== null}
        autoJoinRole={autoJoinRole}
        autoClaim={autoClaim}
        intentParam={RIVAL_INTENT_PARAM}
        // Quien ya tiene carta vuelve a aceptar con su apodo: el nombre de la cuenta lo pisaría.
        nicknameDefault={card?.nickname ?? nicknameDefault}
        entryGates={entryGates}
        joinAction={joinMatchdayAction}
        acceptCardAndJoinAction={acceptCardAndJoinAction}
        leaveAction={leaveMatchdayAction}
        cancelAction={cancelMatchdayAction}
        addGuestAction={addGuestAction}
        removeGuestAction={removeGuestAction}
        revertGuestClaimAction={revertGuestClaimAction}
        claimGuestAction={claimGuestAction}
        acceptCardAndClaimAction={acceptCardAndClaimAction}
        linkInfo={linkInfo}
        canSearch={player !== null && canCreateAnyMatchday(player.email)}
        linkAction={linkGridBookingAction}
        unlinkAction={unlinkBookingAction}
        teams={teams}
        setProfileAction={setProfileAction}
        skipProfileAction={skipProfileAction}
        draftTeamsAction={draftTeamsAction}
        saveTeamsAction={saveTeamsAction}
        result={result}
        saveResultAction={saveResultAction}
        fijo={fijo}
        hasCard={card !== null}
        turnChange={turnChange}
        ackChangeAction={ackTurnChangeAction}
        safety={playerId ? safetyActions : undefined}
        fromSearch={fromSearch}
        searchSlot={
          searchData ? (
            <MatchSearchPanel
              data={searchData}
              publishAction={publishSearchAction}
              closeAction={closeSearchAction}
              decideAction={decideApplicationAction}
              safety={safetyActions}
            />
          ) : null
        }
      />
      <RivalCardPrompts playerId={playerId} card={card} />
    </StadiumRoot>
  )
}
