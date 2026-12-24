import { describe, expect, it } from 'vitest'
import { fitList, indexOfMe, looksLikeMe, parseMatchList } from '@/modules/rival/match-list'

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
    expect(
      names(
        '1. Fede\n2. ~Leo~\n3. ❌ Tomi\n4.\n8. Facu (suplente)\n5. Rama +1\nSuplentes:\n6. Gonza',
      ),
    ).toEqual(['Fede', 'Rama'])
  })

  it('los emojis nunca dejan un nombre invisible ni se comen a la persona', () => {
    expect(names('1. ⚽️ Fede\n2. ⭐️\n3. ♥️ Juan\n4. Leo ❤️\n5. Leo Paz')).toEqual([
      'Fede',
      'Juan',
      'Leo',
      'Leo P',
    ])
    expect(names('9️⃣ Mati\n🔟 Lucho\n1️⃣1️⃣ Leo\n1️⃣2️⃣Santi')).toEqual([
      'Mati',
      'Lucho',
      'Leo',
      'Santi',
    ])
    expect(names('Fede\n❤️\n⚽️')).toEqual(['Fede'])
  })

  it('"Noé" es una persona, "No van" es un título, y un saludo no juega', () => {
    expect(names('Fede\nNoé\nJuan')).toEqual(['Fede', 'Noé', 'Juan'])
    expect(names('1. Che\n2. Nico')).toEqual(['Che', 'Nico'])
    expect(names('Fede\nJuan\nNo van:\nTomi')).toEqual(['Fede', 'Juan'])
    expect(names('Fede\nDale\nGracias\nMe anoto\nChe, se arma el jueves?\nJuan')).toEqual([
      'Fede',
      'Juan',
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

describe('quién soy y quiénes entran', () => {
  const p = (name: string, goalkeeper = false) => ({ name, goalkeeper })

  it('me encuentra una sola vez, sin mirar tildes, mayúsculas ni el artículo', () => {
    expect(indexOfMe([p('Fede'), p('Nico P'), p('Nico G')], 'NICO')).toBe(1)
    expect(indexOfMe([p('Fede'), p('Chino')], 'El Chino')).toBe(1)
    expect(indexOfMe([p('Fede'), p('Juanma')], 'Juan')).toBe(-1)
    expect(indexOfMe([p('Fede')], ' ')).toBe(-1)
  })

  it('reconoce el nombre corto, y no confunde a dos personas', () => {
    expect(looksLikeMe('Fede', 'Federico')).toBe(true)
    expect(looksLikeMe('Nico P', 'NICO')).toBe(true)
    expect(looksLikeMe('Chino', 'El Chino')).toBe(true)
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
