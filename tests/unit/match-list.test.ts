import { describe, expect, it } from 'vitest'
import { fitList, looksLikeMe, parseMatchList, withoutMe } from '@/modules/rival/match-list'

const names = (text: string) => parseMatchList(text).map((p) => p.name)
const keepers = (text: string) =>
  parseMatchList(text)
    .filter((p) => p.goalkeeper)
    .map((p) => p.name)

describe('parseMatchList: la lista como está en WhatsApp', () => {
  it('numerada de todas las formas, con título y guantes', () => {
    const text =
      'Fulbito jueves 21 hs ⚽\n1. Fede 🧤\n2. Juanma\n3- Tomi\n4) Leo\n5. Rama 🧤\n6 Gonza\n7️⃣ Facu\n8° Mati\n9.Lucho\n10.'
    expect(names(text)).toEqual([
      'Fede',
      'Juanma',
      'Tomi',
      'Leo',
      'Rama',
      'Gonza',
      'Facu',
      'Mati',
      'Lucho',
    ])
    expect(keepers(text)).toEqual(['Fede', 'Rama'])
  })

  it('se queda con el nombre de pila; dos iguales llevan la inicial del apellido', () => {
    expect(names('1. Juan Pérez\n2. juan gómez\n3. NICO del Río\n4. El Gordo')).toEqual([
      'Juan P',
      'Juan G',
      'Nico',
      'Gordo',
    ])
    expect(names('1. Nico\n2. Nico')).toEqual(['Nico', 'Nico'])
    expect(names('1. José\n2. Jose Paz')).toEqual(['José', 'Jose P'])
  })

  it('sin números: renglones, viñetas o separados por comas', () => {
    expect(
      names('Partido mañana 20hs en la cancha de siempre\nFede\n- Juanma\n• Tomi (arq)\n✅ Leo'),
    ).toEqual(['Fede', 'Juanma', 'Tomi', 'Leo'])
    expect(keepers('Fede\nTomi (arq)')).toEqual(['Tomi'])
    expect(names('Fede, Juanma, Tomi y Leo')).toEqual(['Fede', 'Juanma', 'Tomi', 'Leo'])
    expect(names('Faltan 2\nAlguien se suma?')).toEqual([])
  })

  it('afuera: los tachados, los suplentes, los lugares vacíos y los +1', () => {
    expect(names('1. Fede\n2. ~Leo~\n3. ❌ Tomi\n4.\n5. Rama +1\nSuplentes:\n6. Gonza')).toEqual([
      'Fede',
      'Rama',
    ])
  })

  it('"Arqueros:" marca a los que siguen hasta el próximo título', () => {
    expect(keepers('Arqueros:\nFede\nRama\n\nJugadores:\nTomi\nLeo')).toEqual(['Fede', 'Rama'])
  })

  it('nunca salen teléfonos, menciones, mails ni marcas invisibles', () => {
    const text =
      '1. \u2060Fede 351 555-1234\n2. @5493515551234\n3. Tomi\u200e tomi@mail.com\n[24/12, 20:15] Leo: 4. Rama'
    expect(names(text)).toEqual(['Fede', 'Tomi', 'Rama'])
    for (const n of names(text)) expect(n).toMatch(/^[\p{L}'’]+( \p{L})?$/u)
  })

  it('"3. Domingo" es una persona y "Domingo 21 hs" no', () => {
    expect(names('Domingo 21 hs\n1. Fede\n2. Domingo')).toEqual(['Fede', 'Domingo'])
    expect(names('Domingo 21 hs\nFede')).toEqual(['Fede'])
  })

  it('un nombre larguísimo entra en los 18 de la base, también con inicial', () => {
    const long = 'Maximilianoalejandro'
    const out = names(`1. ${long} Paz\n2. ${long} Gil`)
    expect(out.every((n) => n.length <= 18)).toBe(true)
    expect(new Set(out).size).toBe(2)
    expect(names('')).toEqual([])
  })
})

describe('withoutMe y fitList', () => {
  const p = (name: string, goalkeeper = false) => ({ name, goalkeeper })

  it('me saca una sola vez, sin mirar tildes ni mayúsculas', () => {
    expect(withoutMe([p('Fede'), p('Nico P'), p('Nico G')], 'NICO')).toEqual({
      players: [p('Fede'), p('Nico G')],
      found: true,
    })
    expect(withoutMe([p('Fede')], 'Nico')).toEqual({ players: [p('Fede')], found: false })
    expect(withoutMe([p('Fede')], ' ').found).toBe(false)
  })

  it('reconoce el nombre corto, y no confunde a dos personas', () => {
    expect(looksLikeMe('Fede', 'Federico')).toBe(true)
    expect(looksLikeMe('Nico P', 'NICO')).toBe(true)
    expect(looksLikeMe('Ana', 'Mariana')).toBe(false)
    expect(looksLikeMe('Jo', 'Jorge')).toBe(false)
    expect(looksLikeMe('Fede', '')).toBe(false)
  })

  it('entran los primeros, y los arqueros de más van de jugadores', () => {
    const list = [p('A', true), p('B', true), p('C', true), p('D')]
    expect(fitList(list, 3, 2)).toEqual([p('A', true), p('B', true), p('C')])
    expect(fitList(list, 9, 1).filter((x) => x.goalkeeper)).toHaveLength(1)
    expect(fitList(list, 0, 2)).toEqual([])
  })
})
