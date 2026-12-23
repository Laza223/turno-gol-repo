import { afterEach, describe, expect, it, vi } from 'vitest'
import { GET } from '@/app/api/public/jugador-del-dia/route'
import { decodePuzzle, encodePuzzle } from '@/modules/daily-player/daily-player.codec'
import { FIRST_DAY, dailyPuzzleFor } from '@/modules/daily-player/daily-player.service'
import { PLAYERS } from '@/modules/daily-player/players'
import { addDays } from '@/shared/dates/art'

afterEach(() => vi.useRealTimers())

describe('la lista de jugadores', () => {
  it('cada palabra entra en la pantalla y se puede escribir con el teclado', () => {
    for (const { word } of PLAYERS) expect(word).toMatch(/^[A-ZÑ]{4,10}$/)
  })

  it('no repite palabras', () => {
    expect(new Set(PLAYERS.map((p) => p.word)).size).toBe(PLAYERS.length)
  })

  // El pie del juego dice "datos públicos de los Mundiales": alguien sin Mundiales lo volvería falso.
  it('todos fueron a un Mundial, y los años están ordenados', () => {
    for (const { worldCups } of PLAYERS) {
      expect(worldCups.length).toBeGreaterThan(0)
      expect([...worldCups].sort()).toEqual(worldCups)
      for (const year of worldCups) expect((year - 1978) % 4).toBe(0)
    }
  })

  it('la palabra sale del nombre', () => {
    const plain = (s: string) =>
      s
        .replace(/[łı]/g, (c) => (c === 'ł' ? 'l' : 'i'))
        .toUpperCase()
        .replace(/Ñ/g, '\u0000')
        .normalize('NFD')
        .replace(/[^A-Z\u0000]/g, '')
        .replace(/\u0000/g, 'Ñ')
    for (const { name, word } of PLAYERS) expect(plain(name)).toContain(word)
  })

  // Decisión del dueño (2026-12-23): los dos explotan su nombre como marca.
  it('no están Maradona ni Messi', () => {
    const words = PLAYERS.map((p) => p.word)
    expect(words).not.toContain('MARADONA')
    expect(words).not.toContain('MESSI')
  })
})

describe('el jugador de cada día', () => {
  it('arranca con el primero, avanza de a uno y al terminar vuelve a empezar', () => {
    expect(dailyPuzzleFor(FIRST_DAY).player).toBe(PLAYERS[0])
    expect(dailyPuzzleFor(addDays(FIRST_DAY, 1)).player).toBe(PLAYERS[1])
    expect(dailyPuzzleFor(addDays(FIRST_DAY, PLAYERS.length)).player).toBe(PLAYERS[0])
    expect(dailyPuzzleFor(addDays(FIRST_DAY, -1)).player).toBe(PLAYERS.at(-1))
  })

  it('va y vuelve por la API con acentos', () => {
    const puzzle = {
      date: '2027-01-01',
      player: PLAYERS.find((p) => /[^\u0000-\u00ff]/.test(p.name))!,
    }
    expect(decodePuzzle(JSON.parse(JSON.stringify(encodePuzzle(puzzle))))).toEqual(puzzle)
  })

  it.each([null, {}, { date: '2027-01-01' }, { date: '2027-01-01', clue: btoa('{}') }])(
    'una respuesta que no sirve lanza: %j',
    (body) => expect(() => decodePuzzle(body)).toThrow(),
  )

  // El cambio es a la medianoche argentina (03:00 UTC), no a la de UTC.
  it.each([
    ['2027-01-02T02:59:59Z', '2027-01-01'],
    ['2027-01-02T03:00:00Z', '2027-01-02'],
  ])('a las %s es el del %s, y no se guarda en caché', async (now, date) => {
    vi.useFakeTimers({ now: new Date(now) })
    const res = GET()
    expect(res.headers.get('cache-control')).toBe('private, no-store')
    expect(decodePuzzle(await res.json())).toEqual(dailyPuzzleFor(date))
  })
})
