import { afterAll, describe, expect, it, vi } from 'vitest'
import { renderResultCardPng } from '@/lib/rival-result-image/render'
import type { ResultCardModel } from '@/lib/rival-result-image/model'

// Mismo motivo que `story-render.test.ts`: un `fetch` mockeado por otro archivo rompe el wasm de
// `next/og`, y sin `fetch` cualquier intento de salir a la red (una fuente o un emoji que falte)
// revienta acá en vez de pasar callado.
const leakedFetch = vi.hoisted(() => {
  const saved = globalThis.fetch
  Reflect.deleteProperty(globalThis, 'fetch')
  return saved
})

afterAll(() => {
  globalThis.fetch = leakedFetch
})

// Render REAL (satori + resvg, sin mocks): PNG bien formado, 1080×1920 y sin red. La fidelidad
// visual se mira a ojo contra las maquetas T1–T2.
const TIMEOUT = 30_000
const PNG_SIGNATURE = '89504e470d0a1a0a'

function expectCardPng(bytes: ArrayBuffer) {
  const buf = Buffer.from(bytes)
  expect(buf.subarray(0, 8).toString('hex')).toBe(PNG_SIGNATURE)
  // IHDR: ancho y alto, big-endian, en los bytes 16-23.
  expect(buf.readUInt32BE(16)).toBe(1080)
  expect(buf.readUInt32BE(20)).toBe(1920)
  expect(buf.length).toBeGreaterThan(20_000)
  expect(buf.length).toBeLessThan(900_000)
}

const BASE: ResultCardModel = {
  venue: 'Complejo Norte · Cancha 2 · F5',
  when: 'Martes 15 dic · 21:00',
  verified: true,
  split: true,
  whiteScore: 7,
  bibScore: 5,
  highlights: null,
}

describe('renderResultCardPng', () => {
  const cases: Array<[string, ResultCardModel]> = [
    ['solo marcador, con turno', BASE],
    [
      'con destacados, tildes y ñ',
      {
        ...BASE,
        venue: 'Club Ñandú de Peñarol · Cancha Única · F7',
        highlights: {
          whiteScorers: ['Nico 2', 'Fede 1', 'Invitado 1'],
          bibScorers: ['Tincho 3', 'Rahul 2'],
          whiteMore: 3,
          bibMore: 0,
          figura: 'Nico',
        },
      },
    ],
    [
      'sin cancha verificada y sin equipos',
      { ...BASE, verified: false, split: false, venue: 'Complejo Norte · Fútbol 5' },
    ],
    ['marcador de dos cifras', { ...BASE, whiteScore: 12, bibScore: 10 }],
  ]

  it.for(cases)('%s', { timeout: TIMEOUT }, async ([, model]) => {
    expectCardPng(await renderResultCardPng(model))
  })
})
