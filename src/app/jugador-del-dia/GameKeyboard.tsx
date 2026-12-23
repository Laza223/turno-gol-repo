import type { PointerEvent } from 'react'
import { KEYBOARD_ROWS, markKeys } from '@/modules/daily-player/daily-player.game'
import type { LetterMark } from '@/modules/daily-player/daily-player.types'

const KEY_TEXT: Record<LetterMark, string> = {
  hit: 'en su lugar',
  near: 'está en otro lugar',
  miss: 'no está',
}

/** Con el mouse o el dedo la tecla no se queda con el foco: Enter sigue siendo "Probar". */
const keepFocus = (event: PointerEvent) => event.preventDefault()

export function GameKeyboard({
  guesses,
  word,
  disabled,
  onLetter,
  onErase,
  onSubmit,
}: {
  guesses: readonly string[]
  word: string
  disabled: boolean
  onLetter: (letter: string) => void
  onErase: () => void
  onSubmit: () => void
}) {
  const marks = markKeys(guesses, word)
  const letters = (row: string) =>
    [...row].map((letter) => {
      const mark = marks.get(letter)
      return (
        <button
          key={letter}
          type="button"
          className="jd-key"
          data-mark={mark}
          disabled={disabled}
          aria-label={mark ? `${letter}, ${KEY_TEXT[mark]}` : letter}
          onPointerDown={keepFocus}
          onClick={() => onLetter(letter)}
        >
          {letter}
        </button>
      )
    })
  return (
    <div className="jd-keys" role="group" aria-label="Teclado">
      <div>{letters(KEYBOARD_ROWS[0])}</div>
      <div>{letters(KEYBOARD_ROWS[1])}</div>
      <div>
        <button
          type="button"
          className="jd-key jd-key--wide"
          disabled={disabled}
          onPointerDown={keepFocus}
          onClick={onErase}
        >
          Borrar
        </button>
        {letters(KEYBOARD_ROWS[2])}
        <button
          type="button"
          className="jd-key jd-key--wide jd-key--go"
          disabled={disabled}
          onPointerDown={keepFocus}
          onClick={onSubmit}
        >
          Probar
        </button>
      </div>
    </div>
  )
}
