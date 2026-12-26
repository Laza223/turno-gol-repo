import { notFound, redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { isMatchdayEnabled } from '@/modules/rival/rival.flags'
import { listBlocked, listPlayed } from '@/modules/rival/safety.service'
import { unblockPersonAction } from '../../safety-actions'
import { StadiumRoot } from '../../stadium/StadiumRoot'
import { stadiumDisplayFont } from '../../stadium/stadium-font'
import { BlockedView } from './BlockedView'

export const metadata: Metadata = {
  title: 'Bloquear o denunciar · RIVAL',
  robots: { index: false, follow: false },
}

/** `/rival/perfil/bloqueados`: a quién bloqueé y dónde bloquear a alguien. Siempre lo de la sesión. */
export default async function BlockedPage() {
  if (!(await isMatchdayEnabled())) notFound()
  const user = await extractAuthUser()
  if (!user || user.type !== 'player') redirect('/ingresar?next=%2Frival%2Fperfil%2Fbloqueados')
  await requireAcceptedTerms(user.playerId, '/rival/perfil/bloqueados')

  const [people, played] = await Promise.all([
    listBlocked(user.playerId),
    listPlayed(user.playerId),
  ])
  return (
    <StadiumRoot fontClassName={stadiumDisplayFont.variable}>
      <BlockedView people={people} played={played} unblockAction={unblockPersonAction} />
    </StadiumRoot>
  )
}
