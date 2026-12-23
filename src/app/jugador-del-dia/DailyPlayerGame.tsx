'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useArtNow } from '@/hooks/use-art-now'
import { MAX_GUESSES, toLetter, worldCupsLabel } from '@/modules/daily-player/daily-player.game'
import type { DailyPlayer } from '@/modules/daily-player/daily-player.types'
import { EmptyRow, GuessRow, TypingRow, spokenGuess } from './GameRows'
import { GameKeyboard } from './GameKeyboard'
import { GameResult } from './GameResult'
import { useDailyPlayer } from './use-daily-player'

/** Con cuántos intentos fallidos aparece cada pista. */
const COUNTRY_AFTER = 2
const WORLD_CUPS_AFTER = 4

/** Lo que mide la grilla mientras llega el jugador: el largo más común de la lista. */
const PLACEHOLDER_LENGTH = 6

function clueFor(player: DailyPlayer, misses: number): string | null {
  if (misses < COUNTRY_AFTER) return null
  if (misses < WORLD_CUPS_AFTER) return player.country
  return `${player.country} · ${worldCupsLabel(player.worldCups)}`
}

export function DailyPlayerGame() {
  const { puzzle, failed, guesses, outcome, stats, guess, reload } = useDailyPlayer()
  const today = useArtNow().date
  // Lo que se está escribiendo vale solo para el jugador de esa fecha.
  const [draft, setDraft] = useState({ date: '', letters: '' })
  const [notice, setNotice] = useState('')
  // Cuántos intentos se hicieron en esta visita: solo esos se animan y mueven el foco al resultado.
  const [played, setPlayed] = useState(0)

  const word = puzzle?.player.word ?? ''
  const typing = puzzle && draft.date === puzzle.date ? draft.letters : ''
  const active = puzzle !== null && outcome === 'playing'

  function write(letters: string) {
    if (!puzzle) return
    setNotice('')
    setDraft({ date: puzzle.date, letters })
  }

  /** Terminó pasada la medianoche: el de hoy ya está. */
  function next() {
    setPlayed(0)
    reload()
  }

  function onLetter(letter: string) {
    if (active && typing.length < word.length) write(typing + letter)
  }

  function onErase() {
    if (active) write(typing.slice(0, -1))
  }

  function onSubmit() {
    if (!active) return
    if (typing.length < word.length) {
      const left = word.length - typing.length
      setNotice(left === 1 ? 'Te falta 1 letra.' : `Te faltan ${left} letras.`)
      return
    }
    guess(typing)
    setPlayed((n) => n + 1)
    write('')
  }

  // El teclado físico. Sin lista de dependencias a propósito: usa lo último que se escribió.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!active || event.ctrlKey || event.metaKey || event.altKey) return
      if (event.key === 'Backspace') return onErase()
      if (event.key === 'Enter') {
        // Con el foco en un botón o un link, Enter es de ese control.
        if (event.target instanceof Element && event.target.closest('a, button')) return
        return onSubmit()
      }
      const letter = event.key.length === 1 ? toLetter(event.key) : null
      if (letter) onLetter(letter)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  if (failed) {
    return (
      <div className="jd-error" role="alert">
        <p>No pudimos cargar el jugador de hoy. Probá de nuevo en un rato.</p>
        <Button variant="pill" size="pill" onClick={reload}>
          Probar de nuevo
        </Button>
      </div>
    )
  }

  const length = word.length || PLACEHOLDER_LENGTH
  const finished = outcome !== 'playing'
  const emptyRows = finished ? 0 : MAX_GUESSES - guesses.length - 1
  const clue = puzzle ? clueFor(puzzle.player, guesses.length) : null

  return (
    <div
      className="jd-game"
      data-loading={puzzle ? undefined : ''}
      style={{ '--jd-n': length } as React.CSSProperties}
    >
      {!finished && (
        <p className="jd-lead">
          Fue a un Mundial. Escribí su apellido o apodo.
          {clue ? (
            <strong>Pista · {clue}</strong>
          ) : (
            <span>Si no sale en {COUNTRY_AFTER} intentos, te damos una pista.</span>
          )}
        </p>
      )}

      {/* Siempre montada: un aviso que aparece ya con texto no lo leen todos los lectores. */}
      <p className="sr-only" role="status">
        {played > 0 && !finished && guesses.length > 0
          ? spokenGuess(guesses.at(-1)!, word, guesses.length - 1)
          : ''}
      </p>

      <ol className="jd-board" aria-label="Tus intentos">
        {guesses.map((g, i) => (
          <GuessRow
            // Dos intentos iguales son posibles: la posición es la identidad.
            key={i}
            guess={g}
            word={word}
            index={i}
            fresh={played > 0 && i === guesses.length - 1}
          />
        ))}
        {!finished && <TypingRow letters={typing} length={length} index={guesses.length} />}
        {Array.from({ length: Math.max(0, emptyRows) }, (_, i) => (
          <EmptyRow key={`empty-${i}`} length={length} />
        ))}
      </ol>

      {finished && puzzle ? (
        <GameResult
          player={puzzle.player}
          won={outcome === 'won'}
          guessCount={guesses.length}
          stats={stats}
          takeFocus={played > 0}
          onNext={today > puzzle.date ? next : undefined}
        />
      ) : (
        <>
          <div className="jd-legend">
            <p role="status">{puzzle ? notice : 'Cargando el jugador de hoy…'}</p>
            {puzzle && !notice && (
              <ul>
                <li data-mark="hit">En su lugar</li>
                <li data-mark="near">En otro lugar</li>
                <li data-mark="miss">No está</li>
              </ul>
            )}
          </div>
          <GameKeyboard
            guesses={guesses}
            word={word}
            disabled={!active}
            onLetter={onLetter}
            onErase={onErase}
            onSubmit={onSubmit}
          />
        </>
      )}
    </div>
  )
}
