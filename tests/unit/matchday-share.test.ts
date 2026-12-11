import { describe, expect, it } from 'vitest'
import { buildMatchdayInviteMessage, buildPromotedMessage } from '@/modules/rival/matchday-share'

const URL_ = 'https://turnogol.app/rival/p/ABCDEFGH23KM'
// Martes 15/12/2026, 21:00 ART.
const STARTS = new Date('2026-12-16T00:00:00Z')

const base = {
  startsAt: STARTS,
  tenantName: 'Complejo Norte',
  courtName: 'Cancha 2',
  format: 5,
  fijoName: null,
  bookingState: 'verified' as const,
  startersCount: 1,
  maxStarters: 10,
}

describe('texto para el grupo', () => {
  it('con turno reservado (plantilla 1): complejo, cancha, día, hora y cupo, sin precios', () => {
    expect(buildMatchdayInviteMessage(base, URL_)).toBe(
      [
        '⚽ *Martes 21:00 · Complejo Norte*',
        '📍 Complejo Norte · Cancha 2 (F5)',
        '🗓️ Martes 15/12 · 21:00',
        'Ya estamos 1/10. Confirmá con "Voy" acá:',
        URL_,
      ].join('\n'),
    )
  })
  it('un Fijo se titula con su nombre', () => {
    expect(
      buildMatchdayInviteMessage({ ...base, fijoName: 'Martes 21:00 · Complejo Norte' }, URL_),
    ).toMatch(/^⚽ \*Martes 21:00 · Complejo Norte\*/)
  })
  it('sin turno (plantilla 3): no promete cancha', () => {
    const msg = buildMatchdayInviteMessage(
      { ...base, bookingState: 'unlinked', courtName: null },
      URL_,
    )
    expect(msg).toBe(
      [
        '⚽ *Armando partido · Martes 21:00 (F5)*',
        '📍 Complejo Norte',
        'Confirmá con "Voy" así cerramos cuántos somos:',
        URL_,
      ].join('\n'),
    )
    expect(msg).not.toMatch(/Cancha 2|\$/)
  })
})

describe('"Subió X del banco"', () => {
  it('uno o varios', () => {
    expect(buildPromotedMessage({ ...base, startersCount: 10 }, ['Juampi'], URL_)).toBe(
      `Me bajé del partido del Martes 21:00 en Complejo Norte. Subió Juampi del banco.\nEstamos 10/10.\n${URL_}`,
    )
    expect(buildPromotedMessage(base, ['Juampi', 'Fede', 'Rahul'], URL_)).toContain(
      'Subieron Juampi, Fede y Rahul del banco.',
    )
  })
})
