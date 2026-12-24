import { inflateSync } from 'node:zlib'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { renderPlayerCardPng, renderResultCardPng } from '@/lib/rival-result-image/render'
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

/** Decodifica un PNG RGBA de 8 bits (lo que saca resvg) a filas de píxeles. Sin dependencias. */
function decodeRgba(bytes: ArrayBuffer): { width: number; height: number; px: Uint8Array } {
  const buf = Buffer.from(bytes)
  const width = buf.readUInt32BE(16)
  const height = buf.readUInt32BE(20)
  expect(buf[24]).toBe(8) // bits por canal
  expect(buf[25]).toBe(6) // RGBA
  const idat: Buffer[] = []
  for (let o = 8; o < buf.length;) {
    const len = buf.readUInt32BE(o)
    const type = buf.toString('ascii', o + 4, o + 8)
    if (type === 'IDAT') idat.push(buf.subarray(o + 8, o + 8 + len))
    o += 12 + len
  }
  const raw = inflateSync(Buffer.concat(idat))
  const stride = width * 4
  const px = new Uint8Array(stride * height)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!
    for (let x = 0; x < stride; x++) {
      const cur = raw[y * (stride + 1) + 1 + x]!
      const a = x >= 4 ? px[y * stride + x - 4]! : 0
      const b = y > 0 ? px[(y - 1) * stride + x]! : 0
      const c = x >= 4 && y > 0 ? px[(y - 1) * stride + x - 4]! : 0
      const p = a + b - c
      const pa = Math.abs(p - a)
      const pb = Math.abs(p - b)
      const pc = Math.abs(p - c)
      const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      const pred = [0, a, b, (a + b) >> 1, paeth][filter]!
      px[y * stride + x] = (cur + pred) & 0xff
    }
  }
  return { width, height, px }
}

/**
 * Filas del número del lado sin pechera (columnas 280-460): blanco en un tramo seguido de 50 px o
 * más, que solo tiene el marcador (los textos son mucho más finos).
 */
function scoreRows(bytes: ArrayBuffer): { top: number; bottom: number } {
  const { width, height, px } = decodeRgba(bytes)
  let top = -1
  let bottom = -1
  for (let y = 0; y < height; y++) {
    let run = 0
    for (let x = 280; x < 460 && run < 50; x++) {
      const i = (y * width + x) * 4
      run = px[i]! > 235 && px[i + 1]! > 235 && px[i + 2]! > 235 ? run + 1 : 0
    }
    if (run >= 50) {
      if (top < 0) top = y
      bottom = y
    }
  }
  return { top, bottom }
}

describe('tarjeta sin goleadores ni Figura (decisión del dueño, 2026-12-14)', () => {
  it(
    'el recuadro se achica y el marcador queda al centro; con destacados, más arriba',
    { timeout: TIMEOUT },
    async () => {
      const solo = scoreRows(await renderResultCardPng({ ...BASE, split: false }))
      const center = (solo.top + solo.bottom) / 2
      expect(Math.abs(center - 960)).toBeLessThan(40)
      const withHighlights = scoreRows(
        await renderResultCardPng({
          ...BASE,
          highlights: {
            whiteScorers: ['Nico 2'],
            bibScorers: [],
            whiteMore: 0,
            bibMore: 0,
            figura: null,
          },
        }),
      )
      // Control: con destacados el marcador sube para dejar lugar a goles y Figura.
      expect((withHighlights.top + withHighlights.bottom) / 2).toBeLessThan(center - 120)
    },
  )
})

describe('imagen de Tu Carta', () => {
  // 8×8 px, todo rojo.
  const RED =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGM4oKCAFTEMLQkAKj9AAXjm1WMAAAAASUVORK5CYII='
  const CARD = {
    position: 'DEL',
    nickname: 'Nico',
    nicknameScale: 1,
    initial: 'N',
    club: null,
    ribbon: { text: 'Referente', from: '#ffffff', to: '#a7b8d4' },
    art: {
      front: '/brand-assets/rival/carta/front.svg',
      frame: '/brand-assets/rival/carta/frame-leader.svg',
      face: null,
      badges: ['/brand-assets/rival/carta/badge-figura.svg'],
    },
  }

  it('dibuja la foto en su marco; sin foto, no', { timeout: TIMEOUT }, async () => {
    for (const photo of [RED, null]) {
      const bytes = await renderPlayerCardPng({ ...CARD, photo })
      expectCardPng(bytes)
      const { width, px } = decodeRgba(bytes)
      const red = px[(420 * width + 640) * 4]!
      if (photo) expect(red).toBeGreaterThan(150)
      else expect(red).toBeLessThan(60)
    }
  })
})
