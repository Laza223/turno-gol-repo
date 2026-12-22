import { headers } from 'next/headers'
import { isInAppBrowser } from '@/lib/in-app-browser'
import { absoluteUrl } from '@/lib/seo/metadata'
import { CLUB_CHALLENGE_PARAM } from '@/modules/rival/club-match-display'
import {
  getClubMatchOffer,
  getClubMatchRoster,
  getClubMatchView,
} from '@/modules/rival/club-match.service'
import { getRivalCard } from '@/modules/rival/fijo.service'
import { matchdayHeadline, matchdayWhere } from '@/modules/rival/matchday-display'
import { getMatchdayLinkInfo } from '@/modules/rival/matchday.service'
import type { MatchdayPublic } from '@/modules/rival/matchday.types'
import { canCreateAnyMatchday } from '@/modules/rival/rival.flags'
import { hasOutdatedRivalTerms } from '@/modules/rival/rival-terms'
import {
  acceptClubMatchAction,
  cancelClubMatchAction,
  confirmClubResultAction,
  joinClubMatchAction,
  leaveClubMatchAction,
  proposeClubResultAction,
} from '../../../club-match-actions'
import { acceptCardAction, linkGridBookingAction } from '../../../matchday-actions'
import { RivalEntryGate } from '../../../RivalEntryGate'
import {
  closeSearchAction,
  decideApplicationAction,
  publishSearchAction,
} from '../../../search-actions'
import { loadMatchSearch } from '../../../search/load-match-search'
import { MatchSearchPanel } from '../../../search/MatchSearchPanel'
import { RivalLogo } from '../../../stadium/RivalLogo'
import { StadiumRoot } from '../../../stadium/StadiumRoot'
import { TermsPrompt } from '../../../stadium/TermsPrompt'
import {
  sendRivalMagicLinkAction,
  startGoogleLoginFromRivalAction,
} from '../../../p/[code]/login-actions'
import { MatchdayUnavailable } from '../matchday/MatchdayUnavailable'
import { ClubMatchView } from './ClubMatchView'

/**
 * La cancha de un partido de club (migr. 140). Sin sesión: complejo, día, hora y "Partido de club",
 * sin nombres de clubes ni personas (los nombres, con cuenta). Con sesión: los dos clubes, los
 * anotados de cada uno y el resultado. `desafio` = se entró con el link para el otro capitán.
 */
export async function ClubMatchPage({
  match,
  playerId,
  email,
  creado,
  challenge,
  fontClassName,
}: {
  match: MatchdayPublic
  playerId: string | null
  email: string | null
  creado: string | undefined
  challenge: string | undefined
  fontClassName: string
}) {
  const code = match.code
  const now = new Date()
  if (!playerId) {
    const ua = (await headers()).get('user-agent')
    const next = challenge
      ? `/rival/p/${code}?${CLUB_CHALLENGE_PARAM}=${challenge}`
      : `/rival/p/${code}`
    return (
      <StadiumRoot fontClassName={fontClassName}>
        <main className="rs-screen">
          <header className="rs-top">
            <RivalLogo />
          </header>
          <div className="rs-badges">
            <span className="rs-badge">Partido de club</span>
          </div>
          <h1 className="rs-h1">{matchdayHeadline(match.startsAt, now)}</h1>
          <p className="rs-when">{matchdayWhere(match)}</p>
          <p className="rs-note text-left">
            Ingresá con tu cuenta para ver qué clubes juegan y anotarte.
          </p>
          <div className="mt-4">
            <RivalEntryGate
              next={next}
              label="Ingresar"
              purpose="voy"
              sendMagicLink={sendRivalMagicLinkAction}
              startGoogle={startGoogleLoginFromRivalAction}
              inAppBrowser={isInAppBrowser(ua)}
              className="rs-cta w-full"
            />
          </div>
        </main>
      </StadiumRoot>
    )
  }

  const [view, roster, card] = await Promise.all([
    getClubMatchView(playerId, code),
    getClubMatchRoster(playerId, code),
    getRivalCard(playerId),
  ])
  if (!view) return <MatchdayUnavailable fontClassName={fontClassName} />
  const iRunHome =
    view.mySide === 'home' && (view.myClubRole === 'captain' || view.myClubRole === 'vice')
  const [offer, linkInfo, searchData] = await Promise.all([
    challenge ? getClubMatchOffer(playerId, code, challenge) : Promise.resolve(null),
    iRunHome
      ? getMatchdayLinkInfo(playerId, canCreateAnyMatchday(email), code)
      : Promise.resolve(null),
    email
      ? loadMatchSearch({ playerId, email }, match, { canRun: iRunHome, needsRival: !view.away })
      : Promise.resolve(null),
  ])

  return (
    <StadiumRoot fontClassName={fontClassName}>
      <ClubMatchView
        match={match}
        view={view}
        roster={roster}
        hasCard={card !== null}
        now={now}
        shareUrl={absoluteUrl(`/rival/p/${code}`)}
        offer={offer && challenge ? { token: challenge, ...offer } : null}
        linkInfo={linkInfo}
        justCreated={creado === '1' && iRunHome}
        searchSlot={
          searchData ? (
            <MatchSearchPanel
              data={searchData}
              publishAction={publishSearchAction}
              closeAction={closeSearchAction}
              decideAction={decideApplicationAction}
            />
          ) : null
        }
        actions={{
          acceptAction: acceptClubMatchAction,
          joinAction: joinClubMatchAction,
          leaveAction: leaveClubMatchAction,
          cancelAction: cancelClubMatchAction,
          proposeAction: proposeClubResultAction,
          confirmAction: confirmClubResultAction,
          linkAction: linkGridBookingAction,
        }}
      />
      {card && hasOutdatedRivalTerms(card) ? (
        <TermsPrompt nickname={card.nickname} acceptAction={acceptCardAction} />
      ) : null}
    </StadiumRoot>
  )
}
