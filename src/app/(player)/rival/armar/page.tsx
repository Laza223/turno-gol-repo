import { notFound, redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { getRivalCard } from '@/modules/rival/fijo.service'
import { getArmarOptions } from '@/modules/rival/matchday.service'
import { canCreateAnyMatchday, isMatchdayEnabled } from '@/modules/rival/rival.flags'
import { hasOutdatedRivalTerms } from '@/modules/rival/rival-terms'
import { rivalLastStartDay } from '@/modules/rival/rival-window'
import { artNowParts } from '@/shared/dates/art'
import { acceptCardAction, createMatchdayAction, findGridBookingAction } from '../matchday-actions'
import { StadiumRoot } from '../stadium/StadiumRoot'
import { stadiumDisplayFont } from '../stadium/stadium-font'
import { TermsPrompt } from '../stadium/TermsPrompt'
import { ArmarForm } from './ArmarForm'

export const metadata: Metadata = {
  title: 'Armar partido · RIVAL',
  robots: { index: false, follow: false },
}

type ArmarSearch = { reserva?: string; fijo?: string; otro?: string }

/** La dirección con la que se entró, para volver después del ingreso o de los términos. */
function backPath({ reserva, fijo, otro }: ArmarSearch): string {
  if (reserva) return `/rival/armar?reserva=${encodeURIComponent(reserva)}`
  if (!fijo) return '/rival/armar'
  return `/rival/armar?fijo=${encodeURIComponent(fijo)}${otro === '1' ? '&otro=1' : ''}`
}

/**
 * `/rival/armar` (RIVAL Fase 1, maqueta 3). 404 con la lista de emails vacía o si no puede armar:
 * ni está en la lista ni es miembro de un Fijo. Sin sesión, al ingreso con la vuelta acá.
 * Sin loading.tsx en /rival: el notFound() quedaría en 200.
 */
export default async function ArmarPage(props: { searchParams: Promise<ArmarSearch> }) {
  if (!(await isMatchdayEnabled())) notFound()
  const [search, user] = await Promise.all([props.searchParams, extractAuthUser()])
  const { reserva, fijo, otro } = search
  const back = backPath(search)
  if (!user || user.type !== 'player') redirect(`/ingresar?next=${encodeURIComponent(back)}`)
  await requireAcceptedTerms(user.playerId, back)

  const canCreateAny = canCreateAnyMatchday(user.email)
  const [options, card] = await Promise.all([
    getArmarOptions(user.playerId, canCreateAny, reserva ?? null),
    getRivalCard(user.playerId),
  ])
  if (!canCreateAny && options.fijos.length === 0) notFound()

  const { date: today, time: nowTime } = artNowParts()
  return (
    <StadiumRoot fontClassName={stadiumDisplayFont.variable}>
      <ArmarForm
        // Quien ya tiene carta vuelve a aceptar con su apodo, no con el nombre de la cuenta.
        options={card ? { ...options, nicknameDefault: card.nickname } : options}
        initialFijoId={fijo ?? null}
        otherSlot={otro === '1'}
        today={today}
        nowTime={nowTime}
        lastDay={rivalLastStartDay(today)}
        createAction={createMatchdayAction}
        acceptCardAction={acceptCardAction}
        findAction={findGridBookingAction}
      />
      {card && hasOutdatedRivalTerms(card) ? (
        <TermsPrompt nickname={card.nickname} acceptAction={acceptCardAction} />
      ) : null}
    </StadiumRoot>
  )
}
