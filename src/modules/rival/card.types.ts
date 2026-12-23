// Tu Carta (RIVAL Fase 1, Sprint 4, entrega 1, migr. 144). La lee solo su dueño: ningún tipo lleva
// `player_id`, y la división no viaja nunca.
import type { ClubLook } from './club-visual'
import type { ProfilePosition } from './matchday.schema'

/** Lo de los últimos 12 meses, calculado al leer. */
export type CardTotals = {
  played: number
  wins: number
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
}
