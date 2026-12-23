import { notFound, redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { getMyCard } from '@/modules/rival/card.service'
import { getNicknameDefault } from '@/modules/rival/matchday.service'
import { canCreateAnyMatchday, isMatchdayEnabled } from '@/modules/rival/rival.flags'
import { hasOutdatedRivalTerms } from '@/modules/rival/rival-terms'
import { listBlocked, wasNicknameRemoved } from '@/modules/rival/safety.service'
import { acceptCardAction, editCardAction, setProfileAction } from '../matchday-actions'
import { chooseNewNicknameAction } from '../safety-actions'
import { StadiumRoot } from '../stadium/StadiumRoot'
import { stadiumDisplayFont } from '../stadium/stadium-font'
import { PerfilView } from './PerfilView'

export const metadata: Metadata = {
  title: 'Tu Carta · RIVAL',
  robots: { index: false, follow: false },
}

/**
 * `/rival/perfil`: Tu Carta. La pestaña Perfil de quien está en la lista; el resto llega por "Ver tu
 * Carta" si ya aceptó las reglas de RIVAL (si no, 404). La Carta es siempre la de la sesión: la URL
 * no lleva a nadie. Sin loading.tsx en /rival: el notFound() quedaría en 200.
 */
export default async function PerfilPage() {
  if (!(await isMatchdayEnabled())) notFound()
  const user = await extractAuthUser()
  if (!user || user.type !== 'player') redirect('/ingresar?next=%2Frival%2Fperfil')
  await requireAcceptedTerms(user.playerId, '/rival/perfil')

  const listed = canCreateAnyMatchday(user.email)
  const [card, nicknameDefault, blocked] = await Promise.all([
    getMyCard(user.playerId),
    getNicknameDefault(user.playerId),
    listBlocked(user.playerId),
  ])
  if (!card && !listed) notFound()
  const removed = card?.nickname === 'Jugador' && (await wasNicknameRemoved(user.playerId))

  return (
    <StadiumRoot fontClassName={stadiumDisplayFont.variable}>
      <PerfilView
        card={card}
        nicknameDefault={nicknameDefault}
        outdatedTerms={card !== null && hasOutdatedRivalTerms(card)}
        canArm={listed}
        acceptCardAction={acceptCardAction}
        editCardAction={editCardAction}
        setProfileAction={setProfileAction}
        hasBlocked={blocked.length > 0}
        chooseNicknameAction={removed ? chooseNewNicknameAction : undefined}
      />
    </StadiumRoot>
  )
}
