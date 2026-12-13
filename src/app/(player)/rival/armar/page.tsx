import { notFound, redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { getArmarOptions } from '@/modules/rival/matchday.service'
import { canCreateAnyMatchday, isMatchdayEnabled } from '@/modules/rival/rival.flags'
import { rivalLastStartDay } from '@/modules/rival/rival-window'
import { artNowParts } from '@/shared/dates/art'
import { acceptCardAction, createMatchdayAction, findGridBookingAction } from '../matchday-actions'
import { StadiumRoot } from '../stadium/StadiumRoot'
import { stadiumDisplayFont } from '../stadium/stadium-font'
import { ArmarForm } from './ArmarForm'

export const metadata: Metadata = {
  title: 'Armar partido · RIVAL',
  robots: { index: false, follow: false },
}

/**
 * `/rival/armar` (RIVAL Fase 1, maqueta 3). 404 con la lista de emails vacía o si no puede armar:
 * ni está en la lista ni es miembro de un Fijo. Sin sesión, al ingreso con la vuelta acá.
 * Sin loading.tsx en /rival: el notFound() quedaría en 200.
 */
export default async function ArmarPage(props: { searchParams: Promise<{ reserva?: string }> }) {
  if (!(await isMatchdayEnabled())) notFound()
  const [{ reserva }, user] = await Promise.all([props.searchParams, extractAuthUser()])
  const back = reserva ? `/rival/armar?reserva=${encodeURIComponent(reserva)}` : '/rival/armar'
  if (!user || user.type !== 'player') redirect(`/ingresar?next=${encodeURIComponent(back)}`)
  await requireAcceptedTerms(user.playerId, back)

  const canCreateAny = canCreateAnyMatchday(user.email)
  const options = await getArmarOptions(user.playerId, canCreateAny, reserva ?? null)
  if (!canCreateAny && options.fijos.length === 0) notFound()

  const { date: today, time: nowTime } = artNowParts()
  return (
    <StadiumRoot fontClassName={stadiumDisplayFont.variable}>
      <ArmarForm
        options={options}
        today={today}
        nowTime={nowTime}
        lastDay={rivalLastStartDay(today)}
        createAction={createMatchdayAction}
        acceptCardAction={acceptCardAction}
        findAction={findGridBookingAction}
      />
    </StadiumRoot>
  )
}
