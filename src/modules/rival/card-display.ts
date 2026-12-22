// Tu Carta: lo que se muestra y cómo. Puro: lo usan la pantalla y la imagen 9:16.
import type { PlayerCardModel, PlayerCardStat } from '@/lib/rival-result-image/player-card-model'
import { sanitizeName } from '@/modules/tenants/story-summary'
import type { CardTotals, PlayerCard } from './card.types'
import { crestDataUri } from './club-crest-svg'
import type { ProfilePosition } from './matchday.schema'

export const POSITION_LABEL: Record<ProfilePosition, string> = {
  goalkeeper: 'Arquero',
  defender: 'Defensor',
  midfielder: 'Mediocampista',
  forward: 'Delantero',
}

export const POSITION_SHORT: Record<ProfilePosition, string> = {
  goalkeeper: 'ARQ',
  defender: 'DEF',
  midfielder: 'MED',
  forward: 'DEL',
}

/** Una semana sola no es "seguidas". */
const MIN_WEEKS = 2

/** Los números que van en la Carta. Lo que está en cero no se muestra: nunca se lee como una falta. */
export function cardStats(t: CardTotals): PlayerCardStat[] {
  const all: PlayerCardStat[] = [
    { label: t.played === 1 ? 'Partido' : 'Partidos', value: t.played },
    { label: t.wins === 1 ? 'Ganado' : 'Ganados', value: t.wins },
    { label: 'Figura', value: t.figuras, gold: true },
    { label: 'Semanas', value: t.weeks >= MIN_WEEKS ? t.weeks : 0 },
  ]
  return all.filter((s) => s.value > 0)
}

/** "Jugó 11 partidos", para quien maneja el aviso. `null` = no se dice nada. */
export function playedText(played: number | null): string | null {
  if (played === null || played <= 0) return null
  return played === 1 ? 'Jugó 1 partido' : `Jugó ${played} partidos`
}

/**
 * Cuánto se achica el apodo para entrar en un renglón (1 = tamaño de la maqueta). Archivo 900
 * itálica en mayúsculas mide hasta ~0,86 em por letra: a 42 px, 7 letras anchas en 264 px.
 */
export function nicknameScale(nickname: string): number {
  return Math.min(1, 7.3 / Math.max(1, [...nickname].length))
}

/** El modelo de la imagen. Todo texto se sanea al subconjunto latino de las fuentes embebidas. */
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
          line: `${sanitizeName(card.club.name, 'Club')} · ${card.club.number}`,
          initials: /^[A-ZÑ0-9]{2,3}$/.test(card.club.look.initials) ? card.club.look.initials : '',
          crest: crestDataUri(card.club.look),
        }
      : null,
    stats: cardStats(card),
  }
}
