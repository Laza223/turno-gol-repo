import { notFound, redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { getMyClub, listHomeTenants } from '@/modules/rival/club.service'
import { getRivalCard } from '@/modules/rival/fijo.service'
import { isMatchdayEnabled } from '@/modules/rival/rival.flags'
import { hasOutdatedRivalTerms } from '@/modules/rival/rival-terms'
import { setClubVisualAction } from '../../club-actions'
import { acceptCardAction } from '../../matchday-actions'
import { StadiumRoot } from '../../stadium/StadiumRoot'
import { stadiumDisplayFont } from '../../stadium/stadium-font'
import { TermsPrompt } from '../../stadium/TermsPrompt'
import { CrestEditor } from './CrestEditor'

export const metadata: Metadata = {
  title: 'Escudo y camiseta · RIVAL',
  robots: { index: false, follow: false },
}

/** `/rival/club/escudo`: el capitán cambia escudo, colores, camiseta y complejo local. */
export default async function CrestPage() {
  if (!(await isMatchdayEnabled())) notFound()
  const user = await extractAuthUser()
  if (!user || user.type !== 'player') redirect('/ingresar?next=%2Frival%2Fclub%2Fescudo')
  await requireAcceptedTerms(user.playerId, '/rival/club/escudo')

  const [{ club }, card, tenants] = await Promise.all([
    getMyClub(user.playerId),
    getRivalCard(user.playerId),
    listHomeTenants(),
  ])
  if (!club || club.myRole !== 'captain') redirect('/rival/club')

  return (
    <StadiumRoot fontClassName={stadiumDisplayFont.variable}>
      <CrestEditor
        club={club}
        tenants={tenants}
        now={new Date()}
        saveAction={setClubVisualAction}
      />
      {card && hasOutdatedRivalTerms(card) ? (
        <TermsPrompt nickname={card.nickname} acceptAction={acceptCardAction} />
      ) : null}
    </StadiumRoot>
  )
}
