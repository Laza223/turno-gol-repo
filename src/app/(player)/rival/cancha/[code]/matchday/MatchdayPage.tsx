import { headers } from 'next/headers'
import { isInAppBrowser } from '@/lib/in-app-browser'
import { absoluteUrl } from '@/lib/seo/metadata'
import type { extractAuthUser } from '@/modules/auth/auth.middleware'
import { buildMatchdayInviteMessage } from '@/modules/rival/matchday-share'
import {
  getMatchdayPublic,
  getMatchdayRoster,
  getNicknameDefault,
} from '@/modules/rival/matchday.service'
import { isMatchdayEnabled } from '@/modules/rival/rival.flags'
import { RIVAL_INTENT_PARAM } from '@/shared/security/rival-intent'
import {
  acceptCardAndJoinAction,
  cancelMatchdayAction,
  joinMatchdayAction,
  leaveMatchdayAction,
} from '../../../matchday-actions'
import { RivalEntryGate } from '../../../RivalEntryGate'
import { StadiumRoot } from '../../../stadium/StadiumRoot'
import { stadiumDisplayFont } from '../../../stadium/stadium-font'
import {
  sendRivalMagicLinkAction,
  startGoogleLoginFromRivalAction,
} from '../../../p/[code]/login-actions'
import { readRivalIntent } from '../../../p/[code]/rival-intent.server'
import { MatchdayUnavailable } from './MatchdayUnavailable'
import { MatchdayView } from './MatchdayView'

/**
 * `/rival/p/[code]` con código de 12 símbolos: La cancha de RIVAL Fase 1. Con la lista de emails
 * vacía, o el partido inexistente o en un complejo oculto, "no disponible" (sin datos).
 */
export async function MatchdayPage({
  code,
  creado,
  linkToken,
  user,
}: {
  code: string
  creado: string | undefined
  linkToken: string | undefined
  /** La sesión que ya leyó la página (no se vuelve a leer). */
  user: Awaited<ReturnType<typeof extractAuthUser>>
}) {
  const font = stadiumDisplayFont.variable
  if (!(await isMatchdayEnabled())) return <MatchdayUnavailable fontClassName={font} />

  const playerId = user && user.type === 'player' ? user.playerId : null
  const match = await getMatchdayPublic(code, playerId)
  if (!match) return <MatchdayUnavailable fontClassName={font} />

  const [roster, nicknameDefault, intent, ua] = await Promise.all([
    playerId ? getMatchdayRoster(playerId, code) : Promise.resolve([]),
    playerId ? getNicknameDefault(playerId) : Promise.resolve(''),
    user && user.type === 'player'
      ? readRivalIntent(code, { email: user.email }, linkToken)
      : Promise.resolve(null),
    headers().then((h) => h.get('user-agent')),
  ])
  const autoJoinRole = intent?.ok ? (intent.role ?? 'field') : null

  const shareUrl = absoluteUrl(`/rival/p/${code}`)
  const full = match.startersCount >= match.maxStarters
  const inAppBrowser = isInAppBrowser(ua)
  const gate = (role: 'field' | 'goalkeeper', label: string, className: string) => (
    <RivalEntryGate
      next={role === 'goalkeeper' ? `/rival/p/${code}?rol=arquero` : `/rival/p/${code}`}
      label={label}
      purpose="voy"
      sendMagicLink={sendRivalMagicLinkAction}
      startGoogle={startGoogleLoginFromRivalAction}
      inAppBrowser={inAppBrowser}
      className={className}
    />
  )
  const showGk = !full && match.goalkeepersCount < 2
  const entryGates = playerId
    ? null
    : {
        field: gate(
          'field',
          full ? 'Voy al banco' : showGk ? 'Voy · Jugador' : 'Voy',
          'rs-cta rs-grow',
        ),
        goalkeeper: showGk ? gate('goalkeeper', 'Arquero', 'rs-ghost') : null,
      }

  return (
    <StadiumRoot fontClassName={font}>
      <MatchdayView
        match={match}
        roster={roster}
        signedIn={playerId !== null}
        now={new Date()}
        shareUrl={shareUrl}
        inviteMessage={buildMatchdayInviteMessage(match, shareUrl)}
        justCreated={creado === '1' && match.canManage}
        autoJoinRole={autoJoinRole}
        intentParam={RIVAL_INTENT_PARAM}
        nicknameDefault={nicknameDefault}
        entryGates={entryGates}
        joinAction={joinMatchdayAction}
        acceptCardAndJoinAction={acceptCardAndJoinAction}
        leaveAction={leaveMatchdayAction}
        cancelAction={cancelMatchdayAction}
      />
    </StadiumRoot>
  )
}
