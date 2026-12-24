import { notFound, redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { getMyCard } from '@/modules/rival/card.service'
import { isMatchdayEnabled } from '@/modules/rival/rival.flags'
import { hasOutdatedRivalTerms } from '@/modules/rival/rival-terms'
import { pinBadgesAction } from '../../matchday-actions'
import { StadiumRoot } from '../../stadium/StadiumRoot'
import { stadiumDisplayFont } from '../../stadium/stadium-font'
import { AlbumView } from './AlbumView'

export const metadata: Metadata = {
  title: 'Tu álbum · RIVAL',
  robots: { index: false, follow: false },
}

/** `/rival/perfil/album`. Siempre el de la sesión. Sin carta o con reglas viejas, primero el Perfil. */
export default async function AlbumPage() {
  if (!(await isMatchdayEnabled())) notFound()
  const user = await extractAuthUser()
  if (!user || user.type !== 'player') redirect('/ingresar?next=%2Frival%2Fperfil%2Falbum')
  await requireAcceptedTerms(user.playerId, '/rival/perfil/album')

  const card = await getMyCard(user.playerId)
  if (!card || hasOutdatedRivalTerms(card)) redirect('/rival/perfil')

  return (
    <StadiumRoot fontClassName={stadiumDisplayFont.variable}>
      <AlbumView album={card.album} pinAction={pinBadgesAction} />
    </StadiumRoot>
  )
}
