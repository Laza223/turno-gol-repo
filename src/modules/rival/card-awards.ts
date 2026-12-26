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

export const FACE_INFO: Record<CardFace, { label: string; bg: [string, string] }> = {
  ten: { label: 'Con jopo', bg: ['#1b5d8c', '#0c2140'] },
  headband: { label: 'Con vincha', bg: ['#7a1f36', '#2a0d20'] },
  keeper: { label: 'Con guantes', bg: ['#0f6b52', '#07302e'] },
  curls: { label: 'Con rulos', bg: ['#8a5a12', '#33200a'] },
  veteran: { label: 'Con canas y bigote', bg: ['#39507e', '#141f3b'] },
  beard: { label: 'Con barba', bg: ['#0d5b46', '#062a28'] },
  ponytail: { label: 'Con cola de caballo', bg: ['#4b2a86', '#1b1240'] },
  bald: { label: 'Sin pelo y con barba candado', bg: ['#125e6b', '#082a35'] },
  bun: { label: 'Con rodete', bg: ['#20408f', '#0c1a44'] },
  cap: { label: 'Con gorra', bg: ['#6d2230', '#260d18'] },
  glasses: { label: 'Con anteojos', bg: ['#24528a', '#0d2043'] },
  blonde: { label: 'Con pelo largo y rubio', bg: ['#7a5410', '#2c1d08'] },
}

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

type BadgeInfo = {
  name: string
  /** Ya ganado. */
  won: string
  /** Sin ganar: qué hay que hacer. */
  todo: string
  /** Con un avance empezado: "Vas 2 de 3 complejos". */
  going?: { from: keyof CardProgress; at: number; text: (n: number, at: number) => string }
}

export const BADGE_INFO: Record<CardBadge, BadgeInfo> = {
  debut: { name: 'Debut', won: 'Tu primer partido', todo: 'Jugá tu primer partido' },
  figura: { name: 'Figura', won: 'Te eligieron la figura', todo: 'Que te elijan la figura' },
  hat_trick: { name: 'Triplete', won: '3 goles en un partido', todo: 'Hacé 3 goles en un partido' },
  month: { name: 'Un mes firme', won: '4 semanas seguidas', todo: 'Jugá 4 semanas seguidas' },
  last_slot: { name: 'Último turno', won: 'Jugaste a las 23 o más', todo: 'Jugá a las 23 o más' },
  scorer: {
    name: 'Goleador',
    won: '10 goles',
    todo: 'Hacé 10 goles',
    going: { from: 'goals', at: 10, text: (n, at) => `Vas ${n} de ${at} goles` },
  },
  captain: {
    name: 'Capitán',
    won: 'Armaste 10 partidos',
    todo: 'Armá y jugá 10 partidos',
    going: { from: 'organized', at: 10, text: (n, at) => `Armaste ${n} de ${at} partidos` },
  },
  away: {
    name: 'De visitante',
    won: 'Jugaste en 3 complejos',
    todo: 'Jugá en 3 complejos',
    going: { from: 'venues', at: 3, text: (n, at) => `Vas ${n} de ${at} complejos` },
  },
  three_wins: {
    name: 'Tres al hilo',
    won: 'Ganaste 3 seguidos',
    todo: 'Ganá 3 seguidos',
    going: { from: 'winRun', at: 3, text: (n, at) => `Vas ${n} de ${at} ganados` },
  },
  clean_sheet: {
    name: 'Arco en cero',
    won: 'Atajaste y no te hicieron',
    todo: 'Atajá sin que te conviertan',
  },
  colors: {
    name: 'Por los colores',
    won: '5 partidos con tu club',
    todo: 'Jugá 5 con tu club',
    going: { from: 'clubGames', at: 5, text: (n, at) => `Vas ${n} de ${at} con tu club` },
  },
  official: { name: 'Oficial', won: 'Ganaste con tu club', todo: 'Ganá un partido de club' },
}

/** El texto de abajo de un logro. `going` = ya empezó (va en ámbar). */
export function badgeText(
  badge: CardBadge,
  won: boolean,
  progress: CardProgress,
): { text: string; going: boolean } {
  const info = BADGE_INFO[badge]
  if (won) return { text: info.won, going: false }
  const n = info.going ? progress[info.going.from] : 0
  if (info.going && n > 0) {
    return { text: info.going.text(Math.min(n, info.going.at), info.going.at), going: true }
  }
  return { text: info.todo, going: false }
}

export const matchesText = (n: number) => (n === 1 ? '1 partido' : `${n} partidos`)

/** El marco que sigue y cuánto falta. `null` = ya es Leyenda. `steps` = barritas prendidas, de 10. */
export function nextFrame(
  frame: CardFrame | null,
  played: number,
): { frame: CardFrame; missing: number; steps: number } | null {
  const next = CARD_FRAMES[frame ? CARD_FRAMES.indexOf(frame) + 1 : 0]
  if (!next) return null
  const at = FRAME_INFO[next].at
  // Siempre falta al menos uno: el marco lo da la base, no esta cuenta.
  const missing = Math.max(at - played, 1)
  // Sobre el total y no sobre el tramo: 28 de 50 tiene que verse como más de la mitad.
  return { frame: next, missing, steps: Math.min(Math.floor(((at - missing) / at) * 10), 9) }
}

/** "Llevás 28 de 50 partidos para Ídolo": los de siempre, no solo los 12 meses del dorso. */
export function frameProgressText(next: { frame: CardFrame; missing: number }): string {
  const { at, name } = FRAME_INFO[next.frame]
  const done = at - next.missing
  return done === 0
    ? `Jugá ${matchesText(at)} con turno reservado y sos ${name}`
    : `Llevás ${done} de ${matchesText(at)} para ${name}`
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
