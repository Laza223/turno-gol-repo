// Tu Carta: lo que se muestra y cómo. Puro: lo usan la pantalla y la imagen 9:16.
import type { PlayerCardStat } from '@/lib/rival-result-image/player-card-model'
import type { CardTotals } from './card.types'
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

/** Ancho disponible sobre el tamaño del apodo en la maqueta: 264 px a 42 px. */
const NAME_ROOM_EM = 264 / 42

/** Ancho aproximado, en em, de una letra en Archivo 900 itálica mayúscula (tirando a ancho). */
function letterEm(ch: string): number {
  if (/[MWmw@%&]/.test(ch)) return 1.08
  if (/[IiÍí1l.,'’ -]/.test(ch)) return 0.5
  return 0.86
}

/** Cuánto se achica el apodo para entrar en un renglón (1 = tamaño de la maqueta). */
export function nicknameScale(nickname: string): number {
  const em = [...nickname].reduce((sum, ch) => sum + letterEm(ch), 0)
  return Math.min(1, NAME_ROOM_EM / Math.max(em, 1))
}
