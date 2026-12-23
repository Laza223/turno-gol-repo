import { describe, expect, it } from 'vitest'
import {
  markGuess,
  markKeys,
  outcomeOf,
  toLetter,
  worldCupsLabel,
} from '@/modules/daily-player/daily-player.game'

const short = (guess: string, word: string) =>
  markGuess(guess, word)
    .map((m) => m[0])
    .join('')

describe('marcas de un intento', () => {
  it.each([
    ['RECOBA', 'RECOBA', 'hhhhhh'],
    // Una sola O en la respuesta: la primera se marca, la segunda no.
    ['OKOCHA', 'RECOBA', 'nmmnmh'],
    // R y O: la R del medio ya no tiene pareja, porque la primera está en su lugar.
    ['REBROV', 'RECOBA', 'hhnmnm'],
    // La que está en su lugar gana aunque venga después.
    ['AAB', 'CAB', 'mhh'],
    ['ABBA', 'BAAB', 'nnnn'],
    ['XYZ', 'ABC', 'mmm'],
    ['CAÑIZA', 'CANIZA', 'hhmhhh'],
  ])('%s contra %s', (guess, word, marks) => {
    expect(short(guess, word)).toBe(marks)
  })

  it('el teclado se queda con lo mejor que se sabe de cada letra', () => {
    const keys = markKeys(['OKOCHA', 'RECOBA'], 'RECOBA')
    expect(keys.get('O')).toBe('hit')
    expect(keys.get('K')).toBe('miss')
    expect(keys.has('Z')).toBe(false)
    // Un intento peor después no la baja.
    expect(markKeys(['RECOBA', 'OKOCHA'], 'RECOBA').get('O')).toBe('hit')
  })
})

describe('teclado físico', () => {
  it.each([
    ['a', 'A'],
    ['Á', 'A'],
    ['ü', 'U'],
    ['ñ', 'Ñ'],
    ['Ñ', 'Ñ'],
  ])('%s es %s', (key, letter) => expect(toLetter(key)).toBe(letter))

  it.each(['1', ' ', '-', 'Enter', ''])('%j no es una letra', (key) =>
    expect(toLetter(key)).toBeNull(),
  )
})

describe('resultado', () => {
  it('se gana aunque sea en el último intento', () => {
    const misses = Array.from({ length: 5 }, () => 'OKOCHA')
    expect(outcomeOf(misses, 'RECOBA')).toBe('playing')
    expect(outcomeOf([...misses, 'RECOBA'], 'RECOBA')).toBe('won')
    expect(outcomeOf([...misses, 'CAMPOS'], 'RECOBA')).toBe('lost')
  })

  it('nombra los Mundiales', () => {
    expect(worldCupsLabel([2002])).toBe('Mundial 2002')
    expect(worldCupsLabel([1994, 1998])).toBe('Mundiales 1994 y 1998')
    expect(worldCupsLabel([1994, 1998, 2002])).toBe('Mundiales 1994, 1998 y 2002')
  })
})
