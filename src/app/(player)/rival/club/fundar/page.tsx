import { notFound, redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { getMyClub, listHomeTenants } from '@/modules/rival/club.service'
import { getRivalCard } from '@/modules/rival/fijo.service'
import { getNicknameDefault } from '@/modules/rival/matchday.service'
import { canCreateAnyMatchday, isRivalClubEnabled } from '@/modules/rival/rival.flags'
import { hasOutdatedRivalTerms } from '@/modules/rival/rival-terms'
import { checkClubNameAction, foundClubAction } from '../../club-actions'
import { acceptCardAction } from '../../matchday-actions'
import { StadiumRoot } from '../../stadium/StadiumRoot'
import { stadiumDisplayFont } from '../../stadium/stadium-font'
import { FoundWizard } from './FoundWizard'

export const metadata: Metadata = {
  title: 'Fundar club · RIVAL',
  robots: { index: false, follow: false },
}

/** `/rival/club/fundar`: solo la lista de RIVAL, sin club y sin espera. Si no, a Mi Club. */
export default async function FoundClubPage() {
  if (!(await isRivalClubEnabled())) notFound()
  const user = await extractAuthUser()
  if (!user || user.type !== 'player') redirect('/ingresar?next=%2Frival%2Fclub%2Ffundar')
  if (!canCreateAnyMatchday(user.email)) notFound()
  await requireAcceptedTerms(user.playerId, '/rival/club/fundar')

  const [state, card, nickname, tenants] = await Promise.all([
    getMyClub(user.playerId),
    getRivalCard(user.playerId),
    getNicknameDefault(user.playerId),
    listHomeTenants(),
  ])
  if (state.club || state.transferUntil || state.foundUntil) redirect('/rival/club')

  return (
    <StadiumRoot fontClassName={stadiumDisplayFont.variable}>
      <FoundWizard
        tenants={tenants}
        now={new Date()}
        needsCard={!card || hasOutdatedRivalTerms(card)}
        defaultNickname={card?.nickname ?? nickname}
        checkNameAction={checkClubNameAction}
        foundAction={foundClubAction}
        acceptAction={acceptCardAction}
      />
    </StadiumRoot>
  )
}
