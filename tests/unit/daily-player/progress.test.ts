import { describe, expect, it } from 'vitest'
import {
  addGuess,
  guessesFor,
  parseProgress,
  type Progress,
} from '@/modules/daily-player/daily-player.progress'
import type { DailyPuzzle } from '@/modules/daily-player/daily-player.types'

const on = (date: string, word = 'RECOBA'): DailyPuzzle => ({
  date,
  player: { word, name: 'Álvaro Recoba', country: 'Uruguay', worldCups: [2002] },
})
const play = (from: Progress, puzzle: DailyPuzzle, ...guesses: string[]) =>
  guesses.reduce((p, g) => addGuess(p, puzzle, g), from)
const EMPTY = parseProgress(null)
const LOSS = Array.from({ length: 6 }, () => 'OKOCHA')

describe('avance del día', () => {
  it('guarda los intentos y, al sacarlo, cuenta en cuántos', () => {
    const p = play(EMPTY, on('2027-01-01'), 'OKOCHA', 'RECOBA')
    expect(p.guesses).toEqual(['OKOCHA', 'RECOBA'])
    expect(p.stats).toMatchObject({ won: 1, streak: 1, best: 1, byGuesses: [0, 1, 0, 0, 0, 0] })
  })

  it('terminado, no suma más', () => {
    const p = play(EMPTY, on('2027-01-01'), 'RECOBA')
    expect(addGuess(p, on('2027-01-01'), 'RECOBA')).toBe(p)
  })

  it('no acepta un largo distinto', () => {
    expect(addGuess(EMPTY, on('2027-01-01'), 'ZOLA')).toBe(EMPTY)
  })

  it('los intentos de ayer no aparecen hoy, y los números quedan', () => {
    const p = play(EMPTY, on('2027-01-01'), 'RECOBA')
    expect(guessesFor(p, on('2027-01-02'))).toEqual([])
    expect(addGuess(p, on('2027-01-02'), 'OKOCHA')).toMatchObject({
      date: '2027-01-02',
      guesses: ['OKOCHA'],
      stats: { won: 1 },
    })
  })

  it('una pestaña vieja no borra la partida de hoy', () => {
    const today = play(EMPTY, on('2027-01-02'), 'OKOCHA')
    expect(addGuess(today, on('2027-01-01'), 'CAMPOS')).toBe(today)
  })

  it('si el jugador del día cambió de largo, los intentos viejos no se muestran', () => {
    const p = play(EMPTY, on('2027-01-01'), 'OKOCHA')
    expect(guessesFor(p, on('2027-01-01', 'ZOLA'))).toEqual([])
  })

  it('si el jugador se reemplaza después de terminar, el día no cuenta dos veces', () => {
    const p = play(EMPTY, on('2027-01-01'), 'RECOBA')
    expect(play(p, on('2027-01-01', 'ZOLA'), 'ZOLA').stats.won).toBe(1)
  })
})

describe('la serie', () => {
  const twoDays = play(play(EMPTY, on('2027-01-31'), 'RECOBA'), on('2027-02-01'), 'RECOBA')

  it('crece en días seguidos, también al cambiar de mes', () => {
    expect(twoDays.stats).toMatchObject({ won: 2, streak: 2, best: 2 })
  })

  it('se corta al saltear un día', () => {
    expect(play(twoDays, on('2027-02-03'), 'RECOBA').stats).toMatchObject({
      won: 3,
      streak: 1,
      best: 2,
    })
  })

  it('se corta al no sacarlo', () => {
    expect(play(twoDays, on('2027-02-02'), ...LOSS).stats).toMatchObject({
      won: 2,
      streak: 0,
      best: 2,
    })
  })
})

describe('lo guardado', () => {
  it('vuelve igual', () => {
    const p = play(EMPTY, on('2027-01-01'), 'OKOCHA', 'RECOBA')
    expect(parseProgress(JSON.stringify(p))).toEqual(p)
  })

  it.each(['', '{', 'null', '[]', '"x"', '{"guesses":3,"stats":{"won":"1"}}', '{"stats":null}'])(
    'roto (%j) arranca de cero',
    (raw) => expect(parseProgress(raw)).toEqual(EMPTY),
  )
})
