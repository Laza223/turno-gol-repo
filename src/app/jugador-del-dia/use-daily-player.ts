'use client'

import { useCallback, useEffect, useState } from 'react'
import { usePersistedString } from '@/hooks/use-persisted-flag'
import { decodePuzzle } from '@/modules/daily-player/daily-player.codec'
import { outcomeOf } from '@/modules/daily-player/daily-player.game'
import {
  PROGRESS_STORAGE_KEY,
  addGuess,
  guessesFor,
  parseProgress,
} from '@/modules/daily-player/daily-player.progress'
import type { DailyPuzzle } from '@/modules/daily-player/daily-player.types'
import { artTodayStr } from '@/shared/dates/art'

async function fetchPuzzle(signal: AbortSignal): Promise<DailyPuzzle> {
  const res = await fetch('/api/public/jugador-del-dia', { signal })
  if (!res.ok) throw new Error(String(res.status))
  return decodePuzzle(await res.json())
}

/**
 * El jugador del día y el avance guardado en este navegador.
 *
 * Quien deja la página abierta a la medianoche termina el que empezó: el de hoy se pide al volver a
 * la pestaña solo si no hay una partida por la mitad, o si en otra ventana ya se juega el nuevo.
 */
export function useDailyPlayer() {
  const [puzzle, setPuzzle] = useState<DailyPuzzle | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [raw, setRaw] = usePersistedString(PROGRESS_STORAGE_KEY, null)

  const reload = useCallback(() => {
    setFailed(false)
    setAttempt((n) => n + 1)
  }, [])

  const progress = parseProgress(raw)
  // En otra ventana ya se juega un día más nuevo: esta pide el mismo.
  const newer =
    puzzle && progress.date !== null && progress.date > puzzle.date ? progress.date : null

  useEffect(() => {
    const controller = new AbortController()
    fetchPuzzle(controller.signal)
      .then(setPuzzle)
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true)
      })
    return () => controller.abort()
  }, [attempt, newer])

  const guesses = puzzle ? guessesFor(progress, puzzle) : []
  const outcome = puzzle ? outcomeOf(guesses, puzzle.player.word) : 'playing'
  const halfway = outcome === 'playing' && guesses.length > 0
  const date = puzzle?.date

  useEffect(() => {
    if (!date || halfway) return
    const refresh = () => {
      if (document.visibilityState === 'visible' && artTodayStr() !== date) reload()
    }
    document.addEventListener('visibilitychange', refresh)
    return () => document.removeEventListener('visibilitychange', refresh)
  }, [date, halfway, reload])

  const guess = useCallback(
    (word: string) => {
      if (!puzzle) return
      setRaw((prev) => JSON.stringify(addGuess(parseProgress(prev), puzzle, word)))
    },
    [puzzle, setRaw],
  )

  return {
    puzzle,
    failed: failed && !puzzle,
    guesses,
    outcome,
    stats: progress.stats,
    guess,
    reload,
  }
}
