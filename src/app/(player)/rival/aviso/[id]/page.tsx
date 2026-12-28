import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { buttonVariants } from '@/components/ui/button'
import { isInAppBrowser } from '@/lib/in-app-browser'
import { buildWhatsappUrl } from '@/lib/whatsapp'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { getRivalCard } from '@/modules/rival/fijo.service'
import { matchdayDayTime } from '@/modules/rival/matchday-display'
import { getNicknameDefault } from '@/modules/rival/matchday.service'
import { isMatchdayEnabled } from '@/modules/rival/rival.flags'
import { getSearch, getSearchContact } from '@/modules/rival/search.service'
import type { SearchPublic } from '@/modules/rival/search.types'
import {
  sendRivalMagicLinkAction,
  startGoogleLoginFromRivalAction,
} from '../../p/[code]/login-actions'
import { RivalEntryGate } from '../../RivalEntryGate'
import {
  acceptCardAndApplyAction,
  applyToSearchAction,
  reportSearchAction,
  withdrawApplicationAction,
} from '../../search-actions'
import { safetyActions } from '../../safety/safety-props'
import { SearchView } from './SearchView'

export const metadata: Metadata = {
  title: 'Se busca · RIVAL',
  robots: { index: false, follow: false },
}

function gateFor(id: string, search: SearchPublic, inAppBrowser: boolean) {
  return (
    <RivalEntryGate
      next={`/rival/aviso/${id}`}
      label={search.rival ? 'Jugarles' : 'Postularme'}
      purpose="postular"
      sendMagicLink={sendRivalMagicLinkAction}
      startGoogle={startGoogleLoginFromRivalAction}
      inAppBrowser={inAppBrowser}
      className={buttonVariants({ variant: 'pill', size: 'pill', className: 'w-full' })}
    />
  )
}

type Player = { playerId: string; email: string }

async function loadViewer(player: Player | null, id: string, search: SearchPublic) {
  if (!player) {
    const ua = (await headers()).get('user-agent')
    return {
      phone: null,
      nickname: '',
      gates: gateFor(id, search, isInAppBrowser(ua)),
    }
  }
  const [phone, card, fallback] = await Promise.all([
    search.myStatus === 'accepted' ? getSearchContact(player.playerId, id) : null,
    getRivalCard(player.playerId),
    getNicknameDefault(player.playerId),
  ])
  return {
    phone,
    nickname: card?.nickname ?? fallback,
    gates: null,
  }
}

/**
 * `/rival/aviso/[id]`: detalle unificado de aviso "Se busca" en vidrio Nocturna (IA-RIVAL §3.7).
 * Sin personas ni teléfonos sin sesión; sin `loading.tsx` en `/rival/*`.
 */
export default async function AvisoPage(props: { params: Promise<{ id: string }> }) {
  if (!(await isMatchdayEnabled())) notFound()
  const [{ id }, user] = await Promise.all([props.params, extractAuthUser()])
  const player = user && user.type === 'player' ? user : null
  if (player) await requireAcceptedTerms(player.playerId, `/rival/aviso/${id}`)

  const search = await getSearch(id, player?.playerId ?? null)
  if (!search) notFound()

  const { phone, nickname, gates } = await loadViewer(player, id, search)
  const message = `Hola, me aceptaste para el partido del ${matchdayDayTime(search.startsAt)} en ${search.tenantName}.`
  const now = new Date()

  return (
    <SearchView
      id={id}
      search={search}
      signedIn={player !== null}
      now={now}
      whatsappHref={phone ? buildWhatsappUrl(phone, message) : null}
      nickname={nickname}
      gates={gates}
      actions={{
        applyAction: applyToSearchAction,
        acceptCardAndApplyAction,
        withdrawAction: withdrawApplicationAction,
        reportAction: reportSearchAction,
      }}
      safety={player ? safetyActions : undefined}
    />
  )
}
