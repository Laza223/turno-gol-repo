import { writeFileSync } from 'node:fs'
import { afterAll, describe, expect, it, vi } from 'vitest'
import sharp from 'sharp'

// Mismo motivo que `story-render.test.ts`: un `fetch` mockeado de otro archivo rompe el wasm.
const leakedFetch = vi.hoisted(() => {
  const saved = globalThis.fetch
  Reflect.deleteProperty(globalThis, 'fetch')
  return saved
})
afterAll(() => {
  globalThis.fetch = leakedFetch
})

import { renderMatchCallPng } from '@/lib/story-image/render'
import { matchCallPlateModel } from '@/modules/match-calls/match-call-plate-model'
import type { PublicMatchCall } from '@/modules/match-calls/match-call.types'

const call: PublicMatchCall = {
  id: '11111111-1111-4111-8111-111111111111',
  kind: 'rival',
  playersWanted: null,
  tenantId: '22222222-2222-4222-8222-222222222222',
  tenantSlug: 'la-redonda',
  tenantName: 'Complejo La Redonda',
  tenantAddress: 'Calle 1',
  tenantCity: 'Luján',
  courtName: 'Cancha 1',
  format: 5,
  // Sábado 26/12/2026, 21:00 en Argentina (ya es domingo en UTC).
  startsAt: new Date('2026-12-27T00:00:00Z'),
  isOpen: true,
  isFull: false,
  viewer: null,
}

describe('matchCallPlateModel', () => {
  it('dice "Hoy" el día del partido, con el día argentino', () => {
    const now = new Date('2026-12-26T15:00:00Z')
    expect(matchCallPlateModel(call, { now })).toMatchObject({
      need: 'RIVAL',
      time: '21:00',
      day: 'Hoy sábado 26/12',
      format: 'Fútbol 5',
    })
  })

  it('nunca dice "Mañana": el estado se ve hasta el día siguiente', () => {
    const now = new Date('2026-12-25T15:00:00Z')
    expect(matchCallPlateModel(call, { now }).day).toBe('Sábado 26/12')
  })

  it('la vista previa del link va siempre con la fecha', () => {
    const now = new Date('2026-12-26T15:00:00Z')
    expect(matchCallPlateModel(call, { now, today: false }).day).toBe('Sábado 26/12')
  })
})

describe('renderMatchCallPng', () => {
  const needs = [
    { kind: 'rival', playersWanted: null },
    { kind: 'goalkeeper', playersWanted: null },
    { kind: 'players', playersWanted: 1 },
    { kind: 'players', playersWanted: 12 },
  ] as const

  it.each(needs)(
    'el título entra entero: $kind $playersWanted',
    { timeout: 30_000 },
    async (need) => {
      const png = Buffer.from(
        await renderMatchCallPng(matchCallPlateModel({ ...call, ...need }), 'story'),
      )
      if (process.env.PLATE_OUT) {
        writeFileSync(`${process.env.PLATE_OUT}/${need.kind}-${need.playersWanted}.png`, png)
      }
      expect(await sharp(png).metadata()).toMatchObject({ width: 1080, height: 1920 })
      // La franja del título (y 926-1246), a la derecha del margen: tiene que quedar sin letras.
      // `stats()` mira la imagen de entrada, no lo recortado: el recorte va a un buffer aparte.
      const strip = await sharp(png)
        .extract({ left: 1030, top: 960, width: 50, height: 250 })
        .greyscale()
        .toBuffer()
      const margin = await sharp(strip).stats()
      expect(margin.channels[0]!.max).toBeLessThan(120)
    },
  )

  it('la vista previa mide lo que pide WhatsApp', { timeout: 30_000 }, async () => {
    const png = Buffer.from(await renderMatchCallPng(matchCallPlateModel(call), 'preview'))
    if (process.env.PLATE_OUT) writeFileSync(`${process.env.PLATE_OUT}/preview.png`, png)
    expect(await sharp(png).metadata()).toMatchObject({ width: 1200, height: 630 })
  })
})
