import { notFound, redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { getRivalCard } from '@/modules/rival/fijo.service'
import { getArmarOptions } from '@/modules/rival/matchday.service'
import { canCreateAnyMatchday, isMatchdayEnabled } from '@/modules/rival/rival.flags'
import { rivalLastStartDay } from '@/modules/rival/rival-window'
import { artNowParts } from '@/shared/dates/art'
import { acceptCardAction, createMatchdayAction } from '../matchday-actions'
import { GlassRivalRoot } from '../stadium/GlassRivalRoot'
import { RivalCardPrompts } from '../stadium/RivalCardPrompts'
import { ArmarForm } from './ArmarForm'

export const metadata: Metadata = {
  title: 'Armar partido · RIVAL',
  robots: { index: false, follow: false },
}

type ArmarSearch = { reserva?: string; fijo?: string; otro?: string }

/** La dirección con la que se entró, para volver después del ingreso o de los términos. */
function backPath(search: ArmarSearch): string {
  const { reserva, fijo, otro } = search
  if (reserva) return `/rival/armar?reserva=${encodeURIComponent(reserva)}`
  if (!fijo) return '/rival/armar'
  return `/rival/armar?fijo=${encodeURIComponent(fijo)}${otro === '1' ? '&otro=1' : ''}`
}

/**
 * `/rival/armar` (IA-RIVAL §3.5): creador único en vidrio Nocturna, single-screen sin scroll.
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
    <GlassRivalRoot>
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
      />
      <RivalCardPrompts playerId={user.playerId} card={card} />
    </GlassRivalRoot>
  )
}
