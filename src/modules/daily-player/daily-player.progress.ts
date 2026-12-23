import { addDays } from '@/shared/dates/art'
import { MAX_GUESSES, outcomeOf } from './daily-player.game'
import type { DailyPuzzle } from './daily-player.types'

/**
 * El avance del día y los números de quien juega, guardados solo en su navegador (lo dice
 * `/privacidad`). El servidor nunca los recibe: no agregar acá nada que se mande.
 */
export const PROGRESS_STORAGE_KEY = 'turnogol:jugador-del-dia'

export type Stats = {
  won: number
  streak: number
  best: number
  /** Cuántas veces lo sacó en 1, 2, … 6 intentos. */
  byGuesses: number[]
  /** El último día acertado y el último terminado: para la serie y para no contar dos veces. */
  lastWon: string | null
  lastDone: string | null
}

export type Progress = { date: string | null; guesses: string[]; stats: Stats }

const emptyStats = (): Stats => ({
  won: 0,
  streak: 0,
  best: 0,
  byGuesses: Array.from({ length: MAX_GUESSES }, () => 0),
  lastWon: null,
  lastDone: null,
})

const DAY = /^\d{4}-\d{2}-\d{2}$/
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0
const day = (v: unknown): string | null => (typeof v === 'string' && DAY.test(v) ? v : null)

function parseStats(value: unknown): Stats {
  if (typeof value !== 'object' || value === null) return emptyStats()
  const s = value as Record<string, unknown>
  if (!isCount(s.won) || !isCount(s.streak) || !isCount(s.best)) return emptyStats()
  if (!Array.isArray(s.byGuesses) || s.byGuesses.length !== MAX_GUESSES) return emptyStats()
  if (!s.byGuesses.every(isCount)) return emptyStats()
  return {
    won: s.won,
    streak: s.streak,
    best: s.best,
    byGuesses: s.byGuesses,
    lastWon: day(s.lastWon),
    lastDone: day(s.lastDone),
  }
}

/** Nunca falla: con algo roto o vacío, arranca de cero. */
export function parseProgress(raw: string | null): Progress {
  try {
    const data: unknown = raw ? JSON.parse(raw) : null
    if (typeof data === 'object' && data !== null) {
      const { date, guesses, stats } = data as Record<string, unknown>
      return {
        date: day(date),
        guesses: Array.isArray(guesses)
          ? guesses.filter((g): g is string => typeof g === 'string').slice(0, MAX_GUESSES)
          : [],
        stats: parseStats(stats),
      }
    }
  } catch {
    // JSON roto: se arranca de cero.
  }
  return { date: null, guesses: [], stats: emptyStats() }
}

/** Los intentos guardados para este jugador. Si son de otro día o de otro largo, ninguno. */
export function guessesFor(progress: Progress, { date, player }: DailyPuzzle): string[] {
  if (progress.date !== date) return []
  return progress.guesses.every((g) => g.length === player.word.length) ? progress.guesses : []
}

function finish(stats: Stats, date: string, guessCount: number, won: boolean): Stats {
  if (stats.lastDone !== null && stats.lastDone >= date) return stats
  if (!won) return { ...stats, streak: 0, lastDone: date }
  const streak = stats.lastWon === addDays(date, -1) ? stats.streak + 1 : 1
  return {
    won: stats.won + 1,
    streak,
    best: Math.max(stats.best, streak),
    byGuesses: stats.byGuesses.map((n, i) => (i === guessCount - 1 ? n + 1 : n)),
    lastWon: date,
    lastDone: date,
  }
}

/**
 * Suma un intento. No hace nada si el día ya terminó, si el largo no es el justo o si en otra
 * pestaña ya se está jugando un día más nuevo.
 */
export function addGuess(progress: Progress, puzzle: DailyPuzzle, guess: string): Progress {
  const { date, player } = puzzle
  if (progress.date !== null && progress.date > date) return progress
  const previous = guessesFor(progress, puzzle)
  if (guess.length !== player.word.length || outcomeOf(previous, player.word) !== 'playing') {
    return progress
  }
  const guesses = [...previous, guess]
  const outcome = outcomeOf(guesses, player.word)
  const stats =
    outcome === 'playing'
      ? progress.stats
      : finish(progress.stats, date, guesses.length, outcome === 'won')
  return { date, guesses, stats }
}
