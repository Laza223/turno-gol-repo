import type { PlayerCardModel } from '@/lib/rival-result-image/player-card-model'
import { sanitizeName } from '@/modules/tenants/story-summary'
import { cardStats, nicknameScale, POSITION_SHORT } from './card-display'
import type { PlayerCard } from './card.types'
import { crestDataUri } from './club-crest-svg'

/** El modelo de la imagen 9:16. Todo texto se sanea al subconjunto latino de las fuentes embebidas. */
export function buildPlayerCardModel(card: PlayerCard, photo: string | null): PlayerCardModel {
  const nickname = sanitizeName(card.nickname, 'Jugador')
  return {
    position: card.position ? POSITION_SHORT[card.position] : null,
    nickname,
    nicknameScale: nicknameScale(nickname),
    initial: [...nickname][0]!.toUpperCase(),
    photo,
    club: card.club
      ? {
          name: sanitizeName(card.club.name, 'Club'),
          number: card.club.number,
          initials: /^[A-ZÑ0-9]{2,3}$/.test(card.club.look.initials) ? card.club.look.initials : '',
          crest: crestDataUri(card.club.look),
        }
      : null,
    stats: cardStats(card),
  }
}
