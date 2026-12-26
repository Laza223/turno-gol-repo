import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { canCreateAnyMatchday, isMatchdayEnabled } from '@/modules/rival/rival.flags'
import { listAppliedSearches, listSearches } from '@/modules/rival/search.service'
import { StadiumRoot } from '../stadium/StadiumRoot'
import { stadiumDisplayFont } from '../stadium/stadium-font'
import { SearchList } from './SearchList'

export const metadata: Metadata = {
  title: 'Se busca · RIVAL',
  robots: { index: false, follow: false },
}

/** `/rival/avisos`: todos los avisos. Solo para quien está en la lista de RIVAL; 404 al resto. */
export default async function AvisosPage() {
  if (!(await isMatchdayEnabled())) notFound()
  const user = await extractAuthUser()
  if (!user || user.type !== 'player') redirect('/ingresar?next=%2Frival%2Favisos')
  if (!canCreateAnyMatchday(user.email)) notFound()
  await requireAcceptedTerms(user.playerId, '/rival/avisos')

  const [items, applied] = await Promise.all([
    listSearches(user.playerId),
    listAppliedSearches(user.playerId),
  ])
  const now = new Date()
  return (
    <StadiumRoot fontClassName={stadiumDisplayFont.variable}>
      <SearchList items={items} now={now} applied={applied.map((a) => a.href)} />
    </StadiumRoot>
  )
}
