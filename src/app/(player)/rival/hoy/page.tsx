import { notFound, redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { getRivalCard } from '@/modules/rival/fijo.service'
import { captureException } from '@/lib/sentry'
import { getClubHome } from '@/modules/rival/club-match.service'
import { getHome } from '@/modules/rival/hoy.service'
import type { HomeBoardMatch } from '@/modules/rival/hoy.types'
import { getNicknameDefault } from '@/modules/rival/matchday.service'
import { canCreateAnyMatchday, isMatchdayEnabled } from '@/modules/rival/rival.flags'
import { hasOutdatedRivalTerms } from '@/modules/rival/rival-terms'
import { listMyMatches } from '@/modules/rival/rival.service'
import { listSearches } from '@/modules/rival/search.service'
import { requestVenueAction } from '../hoy-actions'
import {
  acceptCardAction,
  acceptCardAndJoinAction,
  joinMatchdayAction,
  setProfileAction,
  skipProfileAction,
} from '../matchday-actions'
import { StadiumRoot } from '../stadium/StadiumRoot'
import { stadiumDisplayFont } from '../stadium/stadium-font'
import { TermsPrompt } from '../stadium/TermsPrompt'
import { HoyView } from './HoyView'

export const metadata: Metadata = {
  title: 'Hoy · RIVAL',
  robots: { index: false, follow: false },
}

/** Los partidos del tablón en los que estoy y que todavía no se jugaron. */
async function boardMatches(playerId: string, now: Date): Promise<HomeBoardMatch[]> {
  try {
    return (await listMyMatches(playerId))
      .filter(
        (m) =>
          m.status === 'open' &&
          m.startsAt.getTime() > now.getTime() &&
          (m.isOrganizer || m.myStatus === 'confirmed' || m.myStatus === 'requested'),
      )
      .map((m) => ({
        id: m.id,
        startsAt: m.startsAt,
        tenantName: m.tenantName,
        confirmed: m.confirmedCount,
        capacity: m.capacity,
        pending: m.myStatus === 'requested',
      }))
  } catch (err) {
    // El tablón es otra cosa: si no se puede leer, Hoy sale igual.
    captureException(err, { tags: { module: 'rival-hoy', step: 'board' } })
    return []
  }
}

/**
 * `/rival/hoy`: la primera pestaña de quien está en la lista de RIVAL. 404 para el resto. Sin
 * loading.tsx en /rival: el notFound() quedaría en 200.
 */
export default async function HoyPage() {
  if (!(await isMatchdayEnabled())) notFound()
  const user = await extractAuthUser()
  if (!user || user.type !== 'player') redirect('/ingresar?next=%2Frival%2Fhoy')
  if (!canCreateAnyMatchday(user.email)) notFound()
  await requireAcceptedTerms(user.playerId, '/rival/hoy')

  const now = new Date()
  const [home, board, card, nickname, club, searches] = await Promise.all([
    getHome(user.playerId),
    boardMatches(user.playerId, now),
    getRivalCard(user.playerId),
    getNicknameDefault(user.playerId),
    // Lo de club no frena Hoy: si falla, la pantalla sale sin esa parte.
    getClubHome(user.playerId).catch((err: unknown) => {
      captureException(err, { tags: { module: 'rival-club-match' } })
      return []
    }),
    // Lo mismo con los avisos.
    listSearches(user.playerId).catch((err: unknown) => {
      captureException(err, { tags: { module: 'rival-search' } })
      return []
    }),
  ])

  return (
    <StadiumRoot fontClassName={stadiumDisplayFont.variable}>
      <HoyView
        home={home}
        board={board}
        club={club}
        searches={searches}
        now={now}
        myName={card?.nickname ?? nickname}
        joinAction={joinMatchdayAction}
        acceptCardAndJoinAction={acceptCardAndJoinAction}
        acceptCardAction={acceptCardAction}
        setProfileAction={setProfileAction}
        skipProfileAction={skipProfileAction}
        requestVenueAction={requestVenueAction}
      />
      {card && hasOutdatedRivalTerms(card) ? (
        <TermsPrompt nickname={card.nickname} acceptAction={acceptCardAction} />
      ) : null}
    </StadiumRoot>
  )
}
