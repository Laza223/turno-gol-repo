import type { LetterMark } from './daily-player.types'

export const MAX_GUESSES = 6

export const KEYBOARD_ROWS = ['QWERTYUIOP', 'ASDFGHJKLÑ', 'ZXCVBNM'] as const

/** Una tecla física como letra del juego (`á` es A, `ñ` es Ñ), o `null` si no es una letra. */
export function toLetter(key: string): string | null {
  const upper = key.toUpperCase()
  if (upper === 'Ñ') return upper
  const plain = upper.normalize('NFD').replace(/\p{M}/gu, '')
  return /^[A-Z]$/.test(plain) ? plain : null
}

/**
 * Marca cada letra de un intento. Una letra repetida se marca tantas veces como está en la
 * respuesta, y las que están en su lugar tienen prioridad.
 */
export function markGuess(guess: string, word: string): LetterMark[] {
  const letters = [...guess]
  const pending = new Map<string, number>()
  ;[...word].forEach((letter, i) => {
    if (letters[i] !== letter) pending.set(letter, (pending.get(letter) ?? 0) + 1)
  })
  return letters.map((letter, i) => {
    if (word[i] === letter) return 'hit'
    const left = pending.get(letter) ?? 0
    if (left === 0) return 'miss'
    pending.set(letter, left - 1)
    return 'near'
  })
}

const RANK: Record<LetterMark, number> = { miss: 0, near: 1, hit: 2 }

/** Lo mejor que se sabe de cada letra probada, para pintar el teclado. */
export function markKeys(guesses: readonly string[], word: string): Map<string, LetterMark> {
  const keys = new Map<string, LetterMark>()
  for (const guess of guesses) {
    const marks = markGuess(guess, word)
    ;[...guess].forEach((letter, i) => {
      const mark = marks[i]!
      const known = keys.get(letter)
      if (!known || RANK[mark] > RANK[known]) keys.set(letter, mark)
    })
  }
  return keys
}

export type Outcome = 'playing' | 'won' | 'lost'

export function outcomeOf(guesses: readonly string[], word: string): Outcome {
  if (guesses.includes(word)) return 'won'
  return guesses.length >= MAX_GUESSES ? 'lost' : 'playing'
}

/** "Mundial 2002", "Mundiales 1994 y 1998", "Mundiales 1994, 1998 y 2002". */
export function worldCupsLabel(years: readonly number[]): string {
  if (years.length === 1) return `Mundial ${years[0]}`
  return `Mundiales ${years.slice(0, -1).join(', ')} y ${years.at(-1)}`
}
