import { notFound, redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { isMatchdayEnabled } from '@/modules/rival/rival.flags'
import { listBlocked } from '@/modules/rival/safety.service'
import { unblockPersonAction } from '../../safety-actions'
import { StadiumRoot } from '../../stadium/StadiumRoot'
import { stadiumDisplayFont } from '../../stadium/stadium-font'
import { BlockedView } from './BlockedView'

export const metadata: Metadata = {
  title: 'Personas bloqueadas · RIVAL',
  robots: { index: false, follow: false },
}

/** `/rival/perfil/bloqueados`: a quién bloqueé. La lista es siempre la de la sesión. */
export default async function BlockedPage() {
  if (!(await isMatchdayEnabled())) notFound()
  const user = await extractAuthUser()
  if (!user || user.type !== 'player') redirect('/ingresar?next=%2Frival%2Fperfil%2Fbloqueados')
  await requireAcceptedTerms(user.playerId, '/rival/perfil/bloqueados')

  return (
    <StadiumRoot fontClassName={stadiumDisplayFont.variable}>
      <BlockedView people={await listBlocked(user.playerId)} unblockAction={unblockPersonAction} />
    </StadiumRoot>
  )
}
