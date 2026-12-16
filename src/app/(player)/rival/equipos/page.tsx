import { notFound, redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { getRivalCard, listFijos } from '@/modules/rival/fijo.service'
import { getNicknameDefault } from '@/modules/rival/matchday.service'
import { canCreateAnyMatchday, isMatchdayEnabled } from '@/modules/rival/rival.flags'
import { hasOutdatedRivalTerms } from '@/modules/rival/rival-terms'
import { acceptCardAction } from '../matchday-actions'
import { StadiumRoot } from '../stadium/StadiumRoot'
import { stadiumDisplayFont } from '../stadium/stadium-font'
import { TermsPrompt } from '../stadium/TermsPrompt'
import { FijoListView } from './FijoListView'

export const metadata: Metadata = {
  title: 'Mis Fijos · RIVAL',
  robots: { index: false, follow: false },
}

/**
 * `/rival/equipos`: mis Fijos. 404 con la lista de emails vacía. Sin sesión, al ingreso con la
 * vuelta acá. Con un solo Fijo se abre directo. Sin loading.tsx en /rival: el notFound() quedaría
 * en 200.
 */
export default async function EquiposPage() {
  if (!(await isMatchdayEnabled())) notFound()
  const user = await extractAuthUser()
  if (!user || user.type !== 'player') redirect('/ingresar?next=%2Frival%2Fequipos')
  await requireAcceptedTerms(user.playerId, '/rival/equipos')

  const [fijos, card, nickname] = await Promise.all([
    listFijos(user.playerId),
    getRivalCard(user.playerId),
    getNicknameDefault(user.playerId),
  ])
  const only = fijos.length === 1 ? fijos[0] : null
  if (only) redirect(`/rival/fijos/${only.id}`)

  return (
    <StadiumRoot fontClassName={stadiumDisplayFont.variable}>
      <FijoListView
        fijos={fijos}
        now={new Date()}
        canArm={canCreateAnyMatchday(user.email) || fijos.length > 0}
        myName={card?.nickname ?? nickname}
      />
      {card && hasOutdatedRivalTerms(card) ? (
        <TermsPrompt nickname={card.nickname} acceptAction={acceptCardAction} />
      ) : null}
    </StadiumRoot>
  )
}
