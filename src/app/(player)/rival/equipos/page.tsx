import { notFound, redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { canSeeClub, getMyClubOrNone } from '@/modules/rival/club.service'
import { getRivalCard, listFijos } from '@/modules/rival/fijo.service'
import { getNicknameDefault } from '@/modules/rival/matchday.service'
import { canCreateAnyMatchday, isMatchdayEnabled } from '@/modules/rival/rival.flags'
import { StadiumRoot } from '../stadium/StadiumRoot'
import { stadiumDisplayFont } from '../stadium/stadium-font'
import { RivalCardPrompts } from '../stadium/RivalCardPrompts'
import { FijoListView } from './FijoListView'

export const metadata: Metadata = {
  title: 'Mis Fijos · RIVAL',
  robots: { index: false, follow: false },
}

/**
 * `/rival/equipos`: mis Fijos. 404 con la lista de emails vacía. Sin sesión, al ingreso con la
 * vuelta acá. Con un solo Fijo y sin Mi Club se abre directo. Quien ve Mi Club entra a su club (o a fundar) salvo
 * que pida Mis Fijos (`?ver=fijos`, el switch de arriba). Sin loading.tsx en /rival: el notFound() quedaría
 * en 200.
 */
export default async function EquiposPage(props: {
  searchParams: Promise<{ ver?: string | string[]; salio?: string | string[] }>
}) {
  if (!(await isMatchdayEnabled())) notFound()
  const user = await extractAuthUser()
  if (!user || user.type !== 'player') redirect('/ingresar?next=%2Frival%2Fequipos')
  await requireAcceptedTerms(user.playerId, '/rival/equipos')

  const [fijos, card, nickname, clubState, { ver, salio }] = await Promise.all([
    listFijos(user.playerId),
    getRivalCard(user.playerId),
    getNicknameDefault(user.playerId),
    getMyClubOrNone(user.playerId),
    props.searchParams,
  ])
  // Mi Club lo ve la lista de RIVAL, quien ya es de un club y quien espera su pase.
  const seesClub = canSeeClub(user.email, clubState)
  const askedFijos = ver === 'fijos'
  if (seesClub && !askedFijos && (clubState.club || fijos.length === 0)) redirect('/rival/club')
  // Recién salió de un grupo: se confirma acá, no se lo manda a la tabla del otro.
  const justLeft = salio === '1'
  const only = fijos.length === 1 ? fijos[0] : null
  // Quien ve Mi Club se queda en la lista: ahí está el switch para ir al club o fundarlo.
  if (only && !justLeft && !seesClub) redirect(`/rival/fijos/${only.id}`)

  return (
    <StadiumRoot fontClassName={stadiumDisplayFont.variable}>
      <FijoListView
        fijos={fijos}
        now={new Date()}
        canArm={canCreateAnyMatchday(user.email) || fijos.length > 0}
        myName={card?.nickname ?? nickname}
        showClubSwitch={seesClub}
        justLeft={justLeft}
      />
      <RivalCardPrompts playerId={user.playerId} card={card} />
    </StadiumRoot>
  )
}
