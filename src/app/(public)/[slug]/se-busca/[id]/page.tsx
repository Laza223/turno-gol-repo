import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import { RivalEntryGate } from '@/app/(player)/rival/RivalEntryGate'
import {
  sendPlayerMagicLink,
  startGoogleLoginFromReservar,
} from '@/app/(public)/[slug]/reservar/actions'
import { buttonVariants } from '@/components/ui/button'
import { isInAppBrowser } from '@/lib/in-app-browser'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import {
  callDayTime,
  joinerMessage,
  joinLabel,
  needLabel,
} from '@/modules/match-calls/match-call-display'
import { isMatchCallsEnabled } from '@/modules/match-calls/match-call.flags'
import {
  getMatchCallContact,
  getPublicMatchCall,
  matchCallPath,
} from '@/modules/match-calls/match-call.service'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { joinMatchCallAction, leaveMatchCallAction } from './actions'
import { MatchCallView } from './MatchCallView'

type Props = { params: Promise<{ slug: string; id: string }> }

const loadAnonymous = cache((id: string) => getPublicMatchCall(id))

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { id } = await props.params
  const call = await loadAnonymous(id)
  const title = call ? `Se busca ${needLabel(call)}` : 'Se busca'
  const description = call
    ? `${callDayTime(call.startsAt)} en ${call.tenantName}. Anotate en el link.`
    : undefined
  return {
    title,
    description,
    openGraph: { title, description },
    // Un aviso dura horas: no tiene que quedar en Google.
    robots: { index: false, follow: false },
  }
}

/**
 * `/<slug>/se-busca/<id>`: el link que el complejo comparte cuando a un turno le falta rival,
 * arquero o jugadores (migr. 150). Se ve sin cuenta; para sumarse, sí. Sin `loading.tsx`: el
 * `notFound()` quedaría en 200.
 */
export default async function MatchCallPage(props: Props) {
  if (!(await isMatchCallsEnabled())) notFound()
  const [{ slug, id }, user] = await Promise.all([props.params, extractAuthUser()])
  const playerId = user && user.type === 'player' ? user.playerId : null
  if (playerId) await requireAcceptedTerms(playerId, matchCallPath(slug, id))

  const call = playerId ? await getPublicMatchCall(id, playerId) : await loadAnonymous(id)
  if (!call || call.tenantSlug !== slug) notFound()

  const now = new Date()
  const contact =
    playerId && call.viewer === 'joined'
      ? await getMatchCallContact(playerId, id, joinerMessage(call, now))
      : null

  const gate = playerId ? null : (
    <RivalEntryGate
      next={matchCallPath(slug, id)}
      label={joinLabel(call)}
      purpose="sumarse"
      sendMagicLink={sendPlayerMagicLink}
      startGoogle={startGoogleLoginFromReservar}
      inAppBrowser={isInAppBrowser((await headers()).get('user-agent'))}
      className={buttonVariants({ variant: 'pill', size: 'pill', className: 'w-full' })}
    />
  )

  return (
    <MatchCallView
      call={call}
      now={now}
      gate={gate}
      contact={contact}
      joinAction={joinMatchCallAction.bind(null, slug, id)}
      leaveAction={leaveMatchCallAction.bind(null, slug, id)}
    />
  )
}
