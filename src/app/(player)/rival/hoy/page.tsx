import { Suspense } from 'react'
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
import { listMyMatches } from '@/modules/rival/rival.service'
import { listAppliedSearches, listSearches } from '@/modules/rival/search.service'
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
import { RivalCardPrompts } from '../stadium/RivalCardPrompts'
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

function HoySkeleton() {
  return (
    <div className="rs-screen space-y-4" role="status" aria-label="Cargando…" aria-busy="true">
      <div className="h-12 w-40 animate-pulse rounded-xl bg-white/10" aria-hidden="true" />
      <div className="h-36 w-full animate-pulse rounded-2xl bg-white/5" aria-hidden="true" />
      <div className="grid gap-3">
        <div className="h-24 w-full animate-pulse rounded-2xl bg-white/5" aria-hidden="true" />
        <div className="h-24 w-full animate-pulse rounded-2xl bg-white/5" aria-hidden="true" />
        <div className="h-24 w-full animate-pulse rounded-2xl bg-white/5" aria-hidden="true" />
      </div>
    </div>
  )
}

async function HoyContent({ playerId }: { playerId: string }) {
  const now = new Date()
  const [home, board, card, nickname, club, searches, applied] = await Promise.all([
    getHome(playerId),
    boardMatches(playerId, now),
    getRivalCard(playerId),
    getNicknameDefault(playerId),
    // Lo de club no frena Hoy: si falla, la pantalla sale sin esa parte.
    getClubHome(playerId).catch((err: unknown) => {
      captureException(err, { tags: { module: 'rival-club-match' } })
      return []
    }),
    // Lo mismo con los avisos.
    listSearches(playerId).catch((err: unknown) => {
      captureException(err, { tags: { module: 'rival-search' } })
      return []
    }),
    listAppliedSearches(playerId),
  ])

  return (
    <>
      <HoyView
        home={home}
        board={board}
        club={club}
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
      <RivalCardPrompts playerId={playerId} card={card} />
    </>
  )
}

/**
 * `/rival/hoy`: la primera pestaña de quien está en la lista de RIVAL. 404 para el resto. Sin
 * loading.tsx en /rival: los `notFound()` corren ANTES del `<Suspense>` para conservar HTTP 404 real.
 */
export default async function HoyPage() {
  if (!(await isMatchdayEnabled())) notFound()
  const user = await extractAuthUser()
  if (!user || user.type !== 'player') redirect('/ingresar?next=%2Frival%2Fhoy')
  if (!canCreateAnyMatchday(user.email)) notFound()
  await requireAcceptedTerms(user.playerId, '/rival/hoy')

  return (
    <StadiumRoot fontClassName={stadiumDisplayFont.variable}>
      <Suspense fallback={<HoySkeleton />}>
        <HoyContent playerId={user.playerId} />
      </Suspense>
    </StadiumRoot>
  )
}
