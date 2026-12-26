import { notFound, redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { canSeeClub, getMyClubOrNone } from '@/modules/rival/club.service'
import { fijoStatusLine } from '@/modules/rival/fijo-display'
import { getFijoPage, getRivalCard, listFijos } from '@/modules/rival/fijo.service'
import { isMatchdayEnabled } from '@/modules/rival/rival.flags'
import {
  leaveFijoAction,
  loadFijoHistoryAction,
  setFijoAdminAction,
  removeFijoMemberAction,
  renameFijoAction,
  setFijoSlotAction,
} from '../../fijo-actions'
import { StadiumRoot } from '../../stadium/StadiumRoot'
import { stadiumDisplayFont } from '../../stadium/stadium-font'
import { safetyActions } from '../../safety/safety-props'
import { RivalCardPrompts } from '../../stadium/RivalCardPrompts'
import { FijoView } from './FijoView'

// El nombre del grupo es privado: ni indexado ni en el título de la pestaña.
export const metadata: Metadata = {
  title: 'Fijo · RIVAL',
  robots: { index: false, follow: false },
}

/**
 * `/rival/fijos/[id]`: tabla, historial y plantel, solo para los miembros. Quien no lo es recibe el
 * mismo 404 que un grupo que no existe.
 */
export default async function FijoRoute(props: { params: Promise<{ id: string }> }) {
  if (!(await isMatchdayEnabled())) notFound()
  const [{ id }, user] = await Promise.all([props.params, extractAuthUser()])
  const back = `/rival/fijos/${encodeURIComponent(id)}`
  if (!user || user.type !== 'player') redirect(`/ingresar?next=${encodeURIComponent(back)}`)
  await requireAcceptedTerms(user.playerId, back)

  const [data, card, fijos, clubState] = await Promise.all([
    getFijoPage(user.playerId, id),
    getRivalCard(user.playerId),
    listFijos(user.playerId),
    getMyClubOrNone(user.playerId),
  ])
  if (!data) notFound()

  const now = new Date()
  const listed = fijos.find((f) => f.id === data.summary.id)
  return (
    <StadiumRoot fontClassName={stadiumDisplayFont.variable}>
      <FijoView
        data={data}
        now={now}
        next={listed ? fijoStatusLine(listed, now) : null}
        // Quien ve Mi Club vuelve a la lista con el switch. Si no, con un solo Fijo, Mis Fijos
        // vuelve a abrir este: la flecha sale a RIVAL.
        backHref={
          canSeeClub(user.email, clubState)
            ? '/rival/equipos?ver=fijos'
            : fijos.length > 1
              ? '/rival/equipos'
              : '/rival'
        }
        renameAction={renameFijoAction}
        setSlotAction={setFijoSlotAction}
        setAdminAction={setFijoAdminAction}
        removeAction={removeFijoMemberAction}
        leaveAction={leaveFijoAction}
        historyAction={loadFijoHistoryAction}
        safety={safetyActions}
      />
      <RivalCardPrompts playerId={user.playerId} card={card} />
    </StadiumRoot>
  )
}
