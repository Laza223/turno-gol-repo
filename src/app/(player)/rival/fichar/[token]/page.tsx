import { notFound, redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { getClubInvite, isClubToken } from '@/modules/rival/club.service'
import { getRivalCard } from '@/modules/rival/fijo.service'
import { getNicknameDefault } from '@/modules/rival/matchday.service'
import { isMatchdayEnabled } from '@/modules/rival/rival.flags'
import { hasOutdatedRivalTerms } from '@/modules/rival/rival-terms'
import { joinClubAction } from '../../club-actions'
import { acceptCardAction } from '../../matchday-actions'
import { StadiumRoot } from '../../stadium/StadiumRoot'
import { stadiumDisplayFont } from '../../stadium/stadium-font'
import { FicharView } from './FicharView'

// Genérico a propósito: el link viaja por WhatsApp y la vista previa no dice qué club es.
export const metadata: Metadata = {
  title: 'Fichá en un club de RIVAL',
  description: 'Entrá con tu cuenta de TurnoGol y elegí tu número.',
  robots: { index: false, follow: false },
  openGraph: {
    title: 'Fichá en un club de RIVAL',
    description: 'Entrá con tu cuenta de TurnoGol y elegí tu número.',
  },
}

/**
 * `/rival/fichar/[token]`: el link para fichar (maquetas i1 a i6). Sin sesión no se ve qué club
 * es: ni nombre ni escudo. Un link que no anda se ve igual por cualquier motivo.
 */
export default async function FicharPage(props: { params: Promise<{ token: string }> }) {
  if (!(await isMatchdayEnabled())) notFound()
  const [{ token }, user] = await Promise.all([props.params, extractAuthUser()])
  const back = `/rival/fichar/${encodeURIComponent(token)}`

  const root = (children: React.ReactNode) => (
    <StadiumRoot fontClassName={stadiumDisplayFont.variable}>{children}</StadiumRoot>
  )

  if (!user || user.type !== 'player') {
    return root(
      <FicharView
        view={{ kind: 'login', href: `/ingresar?next=${encodeURIComponent(back)}` }}
        now={new Date()}
      />,
    )
  }
  await requireAcceptedTerms(user.playerId, back)

  const invite = isClubToken(token) ? await getClubInvite(user.playerId, token) : null
  if (!invite) return root(<FicharView view={{ kind: 'broken' }} now={new Date()} />)
  if (invite.myStatus === 'member') redirect('/rival/club')

  if (invite.myStatus === 'other_club' && invite.other) {
    return root(
      <FicharView view={{ kind: 'other', invite, other: invite.other }} now={new Date()} />,
    )
  }
  if (invite.myStatus === 'wait' && invite.waitUntil) {
    return root(
      <FicharView view={{ kind: 'wait', invite, until: invite.waitUntil }} now={new Date()} />,
    )
  }
  if (invite.myStatus === 'full') {
    return root(<FicharView view={{ kind: 'full', invite }} now={new Date()} />)
  }

  const [card, nickname] = await Promise.all([
    getRivalCard(user.playerId),
    getNicknameDefault(user.playerId),
  ])
  return root(
    <FicharView
      view={{
        kind: 'pick',
        invite,
        token,
        needsCard: !card || hasOutdatedRivalTerms(card),
        nickname: card?.nickname ?? nickname,
        joinAction: joinClubAction,
        acceptAction: acceptCardAction,
      }}
      now={new Date()}
    />,
  )
}
