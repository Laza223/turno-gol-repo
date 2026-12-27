// Marcos y logros de Tu Carta: nombres, números y textos. Puro. Los números son los de
// `rival_card_award` (migr. 147): si cambia uno, cambia el otro.

export const CARD_FRAMES = ['debut', 'starter', 'leader', 'idol', 'legend'] as const
export type CardFrame = (typeof CARD_FRAMES)[number]

export const FRAME_INFO: Record<
  CardFrame,
  { name: string; metal: string; at: number; ribbon: [string, string] }
> = {
  debut: { name: 'Debutante', metal: 'de hierro', at: 1, ribbon: ['#93a4c4', '#5b6c8d'] },
  starter: { name: 'Titular', metal: 'de bronce', at: 10, ribbon: ['#ffd6ad', '#c47b48'] },
  leader: { name: 'Referente', metal: 'de plata', at: 25, ribbon: ['#ffffff', '#a7b8d4'] },
  idol: { name: 'Ídolo', metal: 'de oro', at: 50, ribbon: ['#fff0b8', '#e0a423'] },
  legend: { name: 'Leyenda', metal: 'de neón', at: 100, ribbon: ['#b6ffe1', '#19e08c'] },
}

/** En el orden del álbum (maqueta 2C). */
export const CARD_BADGES = [
  'debut',
  'figura',
  'hat_trick',
  'month',
  'last_slot',
  'scorer',
  'captain',
  'away',
  'three_wins',
  'clean_sheet',
  'colors',
  'official',
] as const
export type CardBadge = (typeof CARD_BADGES)[number]

export const MAX_PINNED = 3

/** Las 12 caras dibujadas (CHECK `rival_player_cards_face_check`), con el fondo de cada una. */
export const CARD_FACES = [
  'ten',
  'headband',
  'keeper',
  'curls',
  'veteran',
  'beard',
  'ponytail',
  'bald',
  'bun',
  'cap',
  'glasses',
  'blonde',
] as const
export type CardFace = (typeof CARD_FACES)[number]

/** El avance de lo que todavía no ganó. */
export type CardProgress = {
  /** Todos sus partidos, también los que ya se borraron. */
  played: number
  goals: number
  organized: number
  venues: number
  /** Ganados seguidos, ahora. */
  winRun: number
  clubGames: number
}

const ART = '/brand-assets/rival/carta'
export const cardArt = {
  front: `${ART}/front.svg`,
  back: `${ART}/back.svg`,
  frame: (f: CardFrame) => `${ART}/frame-${f}.svg`,
  mini: (f: CardFrame) => `${ART}/mini-${f}.svg`,
  face: (f: CardFace) => `${ART}/face-${f}.svg`,
  badge: (b: CardBadge, won = true) =>
    `${ART}/badge-${b.replaceAll('_', '-')}${won ? '' : '-off'}.svg`,
}
