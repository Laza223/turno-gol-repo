import { notFound, redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { absoluteUrl } from '@/lib/seo/metadata'
import { captureException } from '@/lib/sentry'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { clubInvitePath } from '@/modules/rival/club-display'
import { getClubHistory, getClubHome } from '@/modules/rival/club-match.service'
import { getClubRoster, getMyClub } from '@/modules/rival/club.service'
import { getRivalCard } from '@/modules/rival/fijo.service'
import { getNicknameDefault } from '@/modules/rival/matchday.service'
import { canCreateAnyMatchday, isRivalClubEnabled } from '@/modules/rival/rival.flags'
import {
  checkClubNameAction,
  leaveClubAction,
  pauseClubInviteAction,
  removeClubMemberAction,
  renameClubAction,
  rotateClubInviteAction,
  setClubNumberAction,
  setClubRoleAction,
} from '../club-actions'
import { StadiumRoot } from '../stadium/StadiumRoot'
import { stadiumDisplayFont } from '../stadium/stadium-font'
import { safetyActions } from '../safety/safety-props'
import { RivalCardPrompts } from '../stadium/RivalCardPrompts'
import { ClubView } from './ClubView'

// El nombre del club es del plantel: ni indexado ni en el título de la pestaña.
export const metadata: Metadata = {
  title: 'Mi Club · RIVAL',
  robots: { index: false, follow: false },
}

/**
 * `/rival/club`: mi club, o fundar uno. Lo ve quien está en la lista de RIVAL, quien ya es de un
 * club y quien espera su pase; el resto va a Equipos. Sin loading.tsx en /rival: el notFound()
 * quedaría en 200.
 */
export default async function ClubPage() {
  if (!(await isRivalClubEnabled())) notFound()
  const user = await extractAuthUser()
  if (!user || user.type !== 'player') redirect('/ingresar?next=%2Frival%2Fclub')
  await requireAcceptedTerms(user.playerId, '/rival/club')

  const [state, card, nickname] = await Promise.all([
    getMyClub(user.playerId),
    getRivalCard(user.playerId),
    getNicknameDefault(user.playerId),
  ])
  const canFound = canCreateAnyMatchday(user.email)
  // Sin Mi Club (fuera de la lista, sin club ni espera): a Equipos, que para él es Mis Fijos.
  if (!state.club && !canFound && !state.transferUntil) redirect('/rival/equipos')

  const club = state.club
  const [roster, history, home] = club
    ? await Promise.all([
        getClubRoster(user.playerId, club.id).then((r) => r ?? []),
        club.state === 'official'
          ? getClubHistory(user.playerId, club.id).catch((err: unknown) => {
              // El historial es un extra: si falla, Mi Club se sigue viendo.
              captureException(err, { tags: { module: 'rival-club', step: 'history' } })
              return []
            })
          : Promise.resolve([]),
        getClubHome(user.playerId).catch((err: unknown) => {
          captureException(err, { tags: { module: 'rival-club', step: 'home' } })
          return []
        }),
      ])
    : [[], [], []]
  const canArmMatch =
    canFound &&
    club !== null &&
    club.state === 'official' &&
    club.members >= 5 &&
    (club.myRole === 'captain' || club.myRole === 'vice')
  const token = state.club?.invite?.token ?? null

  return (
    <StadiumRoot fontClassName={stadiumDisplayFont.variable}>
      <ClubView
        state={state}
        roster={roster}
        now={new Date()}
        myName={card?.nickname ?? nickname}
        canFound={canFound}
        inviteUrl={token ? absoluteUrl(clubInvitePath(token)) : null}
        history={history}
        matches={home}
        canArmMatch={canArmMatch}
        safety={safetyActions}
        actions={{
          checkNameAction: checkClubNameAction,
          renameAction: renameClubAction,
          setNumberAction: setClubNumberAction,
          setRoleAction: setClubRoleAction,
          removeAction: removeClubMemberAction,
          leaveAction: leaveClubAction,
          rotateAction: rotateClubInviteAction,
          pauseAction: pauseClubInviteAction,
        }}
      />
      <RivalCardPrompts playerId={user.playerId} card={card} />
    </StadiumRoot>
  )
}
