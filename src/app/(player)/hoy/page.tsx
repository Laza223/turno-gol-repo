import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { getRivalCard } from '@/modules/rival/fijo.service'
import { captureException } from '@/lib/sentry'
import { getHome } from '@/modules/rival/hoy.service'
import type { HomeBoardMatch } from '@/modules/rival/hoy.types'
import { getNicknameDefault } from '@/modules/rival/matchday.service'
import { isRivalEnabled } from '@/modules/rival/rival.flags'
import { listMyMatches } from '@/modules/rival/rival.service'
import { listAppliedSearches, listSearches } from '@/modules/rival/search.service'
import { requestVenueAction } from '../rival/hoy-actions'
import {
  acceptCardAction,
  acceptCardAndJoinAction,
  joinMatchdayAction,
  setProfileAction,
  skipProfileAction,
} from '../rival/matchday-actions'
import { StadiumRoot } from '../rival/stadium/StadiumRoot'
import { stadiumDisplayFont } from '../rival/stadium/stadium-font'
import { RivalCardPrompts } from '../rival/stadium/RivalCardPrompts'
import { HoyView } from '../rival/hoy/HoyView'

export const metadata: Metadata = {
  title: 'Hoy · TurnoGol',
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
    captureException(err, { tags: { module: 'rival-hoy', step: 'board' } })
    return []
  }
}

/**
 * `/hoy`: pestaña principal unificada del jugador (IA-RIVAL.md Fase 1).
 * Si el flag global `rival` está apagado, deriva a `/mis-reservas` para que la pestaña `Hoy`
 * nunca devuelva 404.
 */
export default async function HoyPage() {
  const user = await extractAuthUser()
  if (!user || user.type !== 'player') redirect('/ingresar?next=%2Fhoy')
  if (!(await isRivalEnabled().catch(() => false))) redirect('/mis-reservas')
  await requireAcceptedTerms(user.playerId, '/hoy')

  const now = new Date()
  const [home, board, card, nickname, searches, applied] = await Promise.all([
    getHome(user.playerId),
    boardMatches(user.playerId, now),
    getRivalCard(user.playerId),
    getNicknameDefault(user.playerId),
    listSearches(user.playerId).catch((err: unknown) => {
      captureException(err, { tags: { module: 'rival-search' } })
      return []
    }),
    listAppliedSearches(user.playerId),
  ])

  return (
    <StadiumRoot fontClassName={stadiumDisplayFont.variable}>
      <HoyView
        home={home}
        board={board}
        club={[]}
        searches={searches}
        applied={applied}
        now={now}
        myName={card?.nickname ?? nickname}
        joinAction={joinMatchdayAction}
        acceptCardAndJoinAction={acceptCardAndJoinAction}
        acceptCardAction={acceptCardAction}
        setProfileAction={setProfileAction}
        skipProfileAction={skipProfileAction}
        requestVenueAction={requestVenueAction}
      />
      <RivalCardPrompts playerId={user.playerId} card={card} />
    </StadiumRoot>
  )
}
