import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { isInAppBrowser } from '@/lib/in-app-browser'
import { buildWhatsappUrl } from '@/lib/whatsapp'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { getRivalCard } from '@/modules/rival/fijo.service'
import { matchdayDayTime } from '@/modules/rival/matchday-display'
import { getNicknameDefault } from '@/modules/rival/matchday.service'
import { canCreateAnyMatchday, isMatchdayEnabled } from '@/modules/rival/rival.flags'
import { hasOutdatedRivalTerms } from '@/modules/rival/rival-terms'
import { getSearch, getSearchContact } from '@/modules/rival/search.service'
import type { SearchPublic } from '@/modules/rival/search.types'
import { acceptCardAction } from '../../matchday-actions'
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
import { StadiumRoot } from '../../stadium/StadiumRoot'
import { stadiumDisplayFont } from '../../stadium/stadium-font'
import { TermsPrompt } from '../../stadium/TermsPrompt'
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
      className="rs-cta w-full"
    />
  )
}

type Player = { playerId: string; email: string }

/** Lo que depende de quién mira: el WhatsApp, el apodo, la carta y qué botones le tocan. */
async function loadViewer(player: Player | null, id: string, search: SearchPublic) {
  if (!player) {
    const ua = (await headers()).get('user-agent')
    return {
      phone: null,
      card: null,
      nickname: '',
      canBrowse: false,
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
    card,
    nickname: card?.nickname ?? fallback,
    canBrowse: canCreateAnyMatchday(player.email),
    gates: null,
  }
}

/**
 * `/rival/aviso/[id]`: un aviso "Se busca". Se ve sin cuenta (sin personas ni nombres de clubes) y
 * para postularse pide cuenta. Sin loading.tsx en /rival: el notFound() quedaría en 200.
 */
export default async function AvisoPage(props: { params: Promise<{ id: string }> }) {
  if (!(await isMatchdayEnabled())) notFound()
  const [{ id }, user] = await Promise.all([props.params, extractAuthUser()])
  const player = user && user.type === 'player' ? user : null
  if (player) await requireAcceptedTerms(player.playerId, `/rival/aviso/${id}`)

  const search = await getSearch(id, player?.playerId ?? null)
  if (!search) notFound()

  const { phone, card, nickname, canBrowse, gates } = await loadViewer(player, id, search)
  const message = `Hola, me aceptaste para el partido del ${matchdayDayTime(search.startsAt)} en ${search.tenantName}.`

  const now = new Date()

  return (
    <StadiumRoot fontClassName={stadiumDisplayFont.variable}>
      <SearchView
        id={id}
        search={search}
        signedIn={player !== null}
        now={now}
        whatsappHref={phone ? buildWhatsappUrl(phone, message) : null}
        nickname={nickname}
        canBrowse={canBrowse}
        gates={gates}
        actions={{
          applyAction: applyToSearchAction,
          acceptCardAndApplyAction,
          withdrawAction: withdrawApplicationAction,
          reportAction: reportSearchAction,
        }}
      />
      {card && hasOutdatedRivalTerms(card) ? (
        <TermsPrompt nickname={card.nickname} acceptAction={acceptCardAction} />
      ) : null}
    </StadiumRoot>
  )
}
