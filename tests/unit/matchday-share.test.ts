import { describe, expect, it } from 'vitest'
import {
  buildMatchdayInviteMessage,
  buildPromotedMessage,
  buildTeamsMessage,
} from '@/modules/rival/matchday-share'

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
        '⚽ *Martes 15/12 · 21:00*',
        '📍 Complejo Norte · Cancha 2 (F5)',
        'Ya estamos 1/10. Confirmá con "Voy" acá:',
        URL_,
      ].join('\n'),
    )
  })
  it('con gente anotada sin cuenta, pide que elijan su nombre', () => {
    const ask = 'Si ya estás en la lista, entrá y elegí tu nombre. Si no, confirmá con "Voy":'
    const withTurn = buildMatchdayInviteMessage(base, URL_, { listed: true })
    expect(withTurn.split('\n').at(-2)).toBe(`Ya estamos 1/10. ${ask}`)
    const without = buildMatchdayInviteMessage({ ...base, bookingState: 'unlinked' }, URL_, {
      listed: true,
    })
    expect(without.split('\n').at(-2)).toBe(ask)
    expect(buildMatchdayInviteMessage(base, URL_)).not.toContain('lista')
  })
  it('un Fijo con el nombre automático se titula con el día, sin repetir complejo ni hora', () => {
    expect(
      buildMatchdayInviteMessage({ ...base, fijoName: 'Martes 21:00 · Complejo Norte' }, URL_),
    ).toMatch(/^⚽ \*Martes 15\/12 · 21:00\*\n📍 Complejo Norte/)
  })
  it('una fecha en otro horario no se titula con el día y la hora del grupo', () => {
    const msg = buildMatchdayInviteMessage(
      { ...base, fijoName: 'Viernes 21:00 · Complejo Norte' },
      URL_,
    )
    expect(msg).toMatch(/^⚽ \*Martes 15\/12 · 21:00\*/)
    expect(msg).not.toContain('Viernes')
    // El nombre propio se queda, sea el horario que sea.
    expect(buildMatchdayInviteMessage({ ...base, fijoName: 'Los pibes' }, URL_)).toMatch(
      /^⚽ \*Los pibes\*\n🗓️ Martes 15\/12 · 21:00\n📍/,
    )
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

describe('equipos para el grupo (maqueta 2G)', () => {
  const p = (name: string, goalkeeper = false) => ({ name, goalkeeper })
  it('los dos equipos con 🧤, el banco y el link; sin precios', () => {
    const msg = buildTeamsMessage(
      base,
      {
        white: [p('Lucho', true), p('Nico')],
        bib: [p('Pato', true), p('Tincho')],
        bench: ['Juampi'],
      },
      URL_,
    )
    expect(msg).toBe(
      [
        '⚽ *Martes 21:00 · Complejo Norte*',
        '⚪ *Sin pechera:* Lucho 🧤, Nico',
        '🎽 *Con pechera:* Pato 🧤, Tincho',
        '⏳ El banco: Juampi',
        URL_,
      ].join('\n'),
    )
    expect(msg).not.toMatch(/\$/)
  })
  it('sin banco, no hay línea del banco', () => {
    const msg = buildTeamsMessage(base, { white: [p('A')], bib: [p('B')], bench: [] }, URL_)
    expect(msg).not.toContain('El banco')
  })
})
