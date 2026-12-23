import { PLAYERS } from './players'
import type { DailyPuzzle } from './daily-player.types'

/** El día del primer jugador de la lista. No se mueve: correrlo cambia el jugador de todos los días. */
export const FIRST_DAY = '2026-12-24'

const DAY_MS = 24 * 60 * 60 * 1000

/** El jugador de un día calendario argentino. El mismo para todos; al terminar la lista, vuelve a empezar. */
export function dailyPuzzleFor(date: string): DailyPuzzle {
  const days = Math.round(
    (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${FIRST_DAY}T00:00:00Z`)) / DAY_MS,
  )
  const index = ((days % PLAYERS.length) + PLAYERS.length) % PLAYERS.length
  return { date, player: PLAYERS[index]! }
}
