import type { PlayerCardModel } from '@/lib/rival-result-image/player-card-model'
import { sanitizeName } from '@/modules/tenants/story-summary'
import { cardArt, FRAME_INFO } from './card-awards'
import { nicknameScale, POSITION_LABEL } from './card-display'
import type { PlayerCard } from './card.types'
import { crestDataUri } from './club-crest-svg'

/** El modelo de la imagen 9:16. Todo texto se sanea al subconjunto latino de las fuentes embebidas. */
export function buildPlayerCardModel(card: PlayerCard, photo: string | null): PlayerCardModel {
  const { frame, face, pinned } = card.album
  const nickname = sanitizeName(card.nickname, 'Jugador')
  return {
    position: card.position ? POSITION_LABEL[card.position] : null,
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
    ribbon: frame
      ? {
          text: FRAME_INFO[frame].name,
          from: FRAME_INFO[frame].ribbon[0],
          to: FRAME_INFO[frame].ribbon[1],
        }
      : null,
    art: {
      front: cardArt.front,
      frame: cardArt.frame(frame ?? 'debut'),
      face: face ? cardArt.face(face) : null,
      badges: pinned.map((b) => cardArt.badge(b)),
    },
  }
}
