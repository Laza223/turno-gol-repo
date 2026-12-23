import type { CSSProperties } from 'react'
import { markGuess } from '@/modules/daily-player/daily-player.game'
import type { LetterMark } from '@/modules/daily-player/daily-player.types'

const MARK_TEXT: Record<LetterMark, string> = {
  hit: 'en su lugar',
  near: 'en otro lugar',
  miss: 'no está',
}

/** Un intento dicho en palabras, para el lector de pantalla. */
export function spokenGuess(guess: string, word: string, index: number): string {
  const marks = markGuess(guess, word)
  const letters = [...guess].map((letter, i) => `${letter} ${MARK_TEXT[marks[i]!]}`)
  return `Intento ${index + 1}. ${letters.join(', ')}.`
}

/** Un intento ya probado. El lector de pantalla lee la fila entera, no letra por letra. */
export function GuessRow({
  guess,
  word,
  index,
  fresh,
}: {
  guess: string
  word: string
  index: number
  /** Recién probado: sus letras se destapan una por una. */
  fresh: boolean
}) {
  const marks = markGuess(guess, word)
  return (
    <li className="jd-row" data-fresh={fresh ? '' : undefined}>
      <span className="sr-only">{spokenGuess(guess, word, index)}</span>
      {[...guess].map((letter, i) => (
        <span
          key={i}
          aria-hidden
          className="jd-tile"
          data-mark={marks[i]}
          style={{ '--i': i } as CSSProperties}
        >
          {letter}
        </span>
      ))}
    </li>
  )
}

/** La fila donde se escribe. */
export function TypingRow({
  letters,
  length,
  index,
}: {
  letters: string
  length: number
  index: number
}) {
  return (
    <li className="jd-row" aria-current="step">
      <span className="sr-only">
        Intento {index + 1}, de {length} letras.{' '}
        {letters ? `Escribiste ${[...letters].join(' ')}.` : 'Todavía no escribiste nada.'}
      </span>
      {Array.from({ length }, (_, i) => (
        <span key={i} aria-hidden className="jd-tile" data-typed={letters[i] ? '' : undefined}>
          {letters[i]}
        </span>
      ))}
    </li>
  )
}

export function EmptyRow({ length }: { length: number }) {
  return (
    <li className="jd-row" aria-hidden>
      {Array.from({ length }, (_, i) => (
        <span key={i} className="jd-tile" />
      ))}
    </li>
  )
}
