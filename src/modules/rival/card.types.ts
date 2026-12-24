// Tu Carta (RIVAL Fase 1, Sprint 4, entrega 1, migr. 144). La lee solo su dueño: ningún tipo lleva
// `player_id`, y la división no viaja nunca.
import type { CardBadge, CardFace, CardFrame, CardProgress } from './card-awards'
import type { ClubLook } from './club-visual'
import type { ProfilePosition } from './matchday.schema'

/** Lo de los últimos 12 meses, calculado al leer. */
export type CardTotals = {
  played: number
  wins: number
  goals: number
  figuras: number
  /** Semanas seguidas con al menos un partido que cuenta. */
  weeks: number
}

export type PlayerCard = CardTotals & {
  nickname: string
  termsVersion: string
  position: ProfilePosition | null
  /** Solo una foto propia (subida a TurnoGol); de cualquier otro lado, `null`. */
  photoUrl: string | null
  /** Contestó el cuestionario: no se vuelve a ofrecer. */
  questionnaireDone: boolean
  /** Solo un club oficial. `null` = "Agente libre". */
  club: { name: string; look: ClubLook; number: number } | null
  album: CardAlbum
}

/** Lo que ganó y cómo la eligió (migr. 147). El marco y los logros no se pierden. */
export type CardAlbum = {
  /** La cara dibujada, si eligió una: le gana a la foto. */
  face: CardFace | null
  /** Los logros que lleva en la Carta, hasta 3. */
  pinned: CardBadge[]
  badges: CardBadge[]
  /** `null` = todavía no sumó ningún partido. */
  frame: CardFrame | null
  /** El marco que ganó y todavía no festejó. Si ganó varios, el más alto. */
  newFrame: CardFrame | null
  progress: CardProgress
}
