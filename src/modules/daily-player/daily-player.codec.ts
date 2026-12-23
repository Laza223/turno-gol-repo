import type { DailyPlayer, DailyPuzzle } from './daily-player.types'

/**
 * El jugador del día viaja apenas disfrazado (base64), para que no se lea de casualidad en la
 * respuesta. No es un secreto: no hay premios ni tabla de posiciones que proteger.
 */
export type DailyPuzzleResponse = { date: string; clue: string }

export function encodePuzzle({ date, player }: DailyPuzzle): DailyPuzzleResponse {
  const bytes = new TextEncoder().encode(JSON.stringify(player))
  return { date, clue: btoa(String.fromCharCode(...bytes)) }
}

function isPlayer(value: unknown): value is DailyPlayer {
  if (typeof value !== 'object' || value === null) return false
  const p = value as Record<string, unknown>
  return (
    typeof p.word === 'string' &&
    /^[A-ZÑ]+$/.test(p.word) &&
    typeof p.name === 'string' &&
    typeof p.country === 'string' &&
    Array.isArray(p.worldCups) &&
    p.worldCups.length > 0 &&
    p.worldCups.every((year) => typeof year === 'number')
  )
}

/** Lanza si la respuesta no es un jugador del día: quien llama muestra el error de carga. */
export function decodePuzzle(body: unknown): DailyPuzzle {
  const { date, clue } = (body ?? {}) as Record<string, unknown>
  if (typeof date !== 'string' || typeof clue !== 'string')
    throw new Error('daily-player: respuesta')
  const bytes = Uint8Array.from(atob(clue), (char) => char.charCodeAt(0))
  const player: unknown = JSON.parse(new TextDecoder().decode(bytes))
  if (!isPlayer(player)) throw new Error('daily-player: jugador')
  return { date, player }
}
