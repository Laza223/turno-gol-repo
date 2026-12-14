import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ResultCardPlate } from '@/lib/rival-result-image/plate'
import { buildResultCardModel, cardNameOf, type ResultCardMode } from '@/modules/rival/result-card'
import type {
  MatchdayPublic,
  MatchdayResult,
  MatchdayRosterEntry,
} from '@/modules/rival/matchday.types'

// Reglas legales de la tarjeta (revisión 2026-12-12) medidas sobre lo que de verdad se dibuja:
// el modelo y el HTML de la placa que satori rasteriza. Si alguien suma una foto, nombra a un
// invitado sin cuenta o dibuja quién hizo un gol en contra, esto se pone rojo.

const MATCHDAY: Pick<MatchdayPublic, 'tenantName' | 'courtName' | 'format' | 'startsAt'> = {
  tenantName: 'Complejo Norte',
  courtName: 'Cancha 2',
  format: 5,
  // Martes 15 dic 2026, 21:00 ART.
  startsAt: new Date('2026-12-16T00:00:00Z'),
}

const PHOTO = 'https://fotos.example/nico.jpg'

function entry(
  id: string,
  displayName: string,
  o: Partial<MatchdayRosterEntry> = {},
): MatchdayRosterEntry {
  return {
    entryId: id,
    origin: 'self',
    role: 'field',
    status: 'starter',
    benchPosition: null,
    displayName,
    avatarUrl: PHOTO,
    guestRelation: null,
    hostName: null,
    isMe: false,
    isMyGuest: false,
    claimed: false,
    canRemove: false,
    canRevert: false,
    canClaim: false,
    ...o,
  }
}

// Sin pechera: Nico (2 goles, Figura), Carlos (invitado sin cuenta, 1 gol), Pedro (0).
// Con pechera: Tincho (1 gol), Rahul (invitado que reclamó con su cuenta, 1 gol), Mati (0).
// Además, 1 gol en contra para cada lado: no tiene persona y no se dibuja.
const ROSTER: MatchdayRosterEntry[] = [
  entry('w1', 'Nico'),
  entry('w2', 'Carlos', { origin: 'guest', avatarUrl: null, guestRelation: 'friend' }),
  entry('w3', 'Pedro'),
  entry('b1', 'Tincho'),
  entry('b2', 'Rahul', { origin: 'guest', claimed: true }),
  entry('b3', 'Mati'),
]

const RESULT: MatchdayResult = {
  whiteScore: 4,
  bibScore: 3,
  split: true,
  ownGoalsWhite: 1,
  ownGoalsBib: 1,
  figuraEntryId: 'w1',
  verified: true,
  firstSavedAt: new Date(),
  correctable: false,
  white: ['w1', 'w2', 'w3'],
  bib: ['b1', 'b2', 'b3'],
  goals: { w1: 2, w2: 1, b1: 1, b2: 1 },
}

function card(mode: ResultCardMode, result: MatchdayResult = RESULT, roster = ROSTER) {
  const model = buildResultCardModel({ matchday: MATCHDAY, result, roster, mode })
  const html = renderToStaticMarkup(<ResultCardPlate model={model} />)
  // Texto visible: sin etiquetas ni atributos.
  const text = html.replace(/<[^>]*>/g, ' ')
  return { model, html, text }
}

describe('cardNameOf', () => {
  it('invitado sin cuenta → "Invitado"; reclamado → su apodo', () => {
    expect(cardNameOf(ROSTER[1]!)).toBe('Invitado')
    expect(cardNameOf(ROSTER[4]!)).toBe('Rahul')
  })

  it('sanea glifos fuera del latín y recorta apodos largos', () => {
    expect(cardNameOf(entry('x', 'Nico ⚽🔥'))).toBe('Nico')
    expect(cardNameOf(entry('x', 'Maximiliano Alejandro'))).toBe('Maximiliano A…')
    expect(cardNameOf(entry('x', '🔥'))).toBe('Invitado')
  })
})

describe('"Solo marcador"', () => {
  it('no lleva ni un nombre del plantel', () => {
    const { model, text } = card('solo')
    expect(model.highlights).toBeNull()
    for (const e of ROSTER) expect(text).not.toContain(e.displayName)
    expect(text).not.toContain('Invitado')
    expect(text).not.toContain('Figura')
  })

  it('marcador, cancha verificada, sello y firma', () => {
    const { text } = card('solo')
    expect(text).toContain('Complejo Norte · Cancha 2 · F5')
    expect(text).toContain('Martes 15 dic · 21:00')
    expect(text).toMatch(/>?\s*4\s/)
    expect(text).toContain('Sin pechera')
    expect(text).toContain('Con pechera')
    expect(text).toContain('Cargado por el equipo')
    expect(text).toContain('powered by TurnoGol')
    expect(text).toContain('turnogol.app')
  })

  it('sin turno: sin cancha, "Fútbol 5" y "Sin cancha verificada"', () => {
    const { text } = card('solo', { ...RESULT, verified: false })
    expect(text).toContain('Complejo Norte · Fútbol 5')
    expect(text).not.toContain('Cancha 2')
    expect(text).toContain('Sin cancha verificada')
    expect(text).not.toContain('Cargado por el equipo')
  })

  it('"Guardar solo el marcador": sin "Sin pechera / Con pechera"', () => {
    const { text } = card('destacados', {
      ...RESULT,
      split: false,
      white: ['w1', 'w2', 'w3', 'b1', 'b2', 'b3'],
      bib: [],
      goals: {},
      ownGoalsWhite: 0,
      ownGoalsBib: 0,
    })
    expect(text).not.toContain('Sin pechera')
    expect(text).not.toContain('Con pechera')
    // La Figura sí se puede elegir sin equipos.
    expect(text).toContain('Figura · Nico')
  })
})

describe('"Con destacados"', () => {
  it('goleadores con su apodo, Figura, y el invitado sin cuenta como "Invitado"', () => {
    const { model, text } = card('destacados')
    expect(model.highlights).toEqual({
      whiteScorers: ['Nico 2', 'Invitado 1'],
      bibScorers: ['Tincho 1', 'Rahul 1'],
      whiteMore: 0,
      bibMore: 0,
      figura: 'Nico',
    })
    expect(text).toContain('Goles')
    expect(text).toContain('Nico 2 · Invitado 1')
    expect(text).toContain('Tincho 1 · Rahul 1')
    expect(text).toContain('Figura · Nico')
  })

  it('nunca el nombre del invitado sin cuenta, ni como goleador ni como Figura', () => {
    const { text } = card('destacados', { ...RESULT, figuraEntryId: 'w2' })
    expect(text).not.toContain('Carlos')
    expect(text).toContain('Figura · Invitado')
  })

  it('nunca quién hizo un gol en contra: ni nombre ni línea de "en contra"', () => {
    // Solo goles en contra: nadie a favor, nadie que nombrar.
    const { model, text } = card('destacados', {
      ...RESULT,
      whiteScore: 2,
      bibScore: 1,
      ownGoalsWhite: 2,
      ownGoalsBib: 1,
      goals: {},
      figuraEntryId: null,
    })
    expect(model.highlights).toBeNull()
    expect(text.toLowerCase()).not.toContain('contra')
    for (const e of ROSTER) expect(text).not.toContain(e.displayName)
  })

  it('quien no hizo goles no aparece; más de 3 goleadores por lado van a "+N"', () => {
    const many = Array.from({ length: 6 }, (_, i) => entry(`m${i}`, `Jugador${i}`))
    const { model, text } = card(
      'destacados',
      {
        ...RESULT,
        whiteScore: 6,
        white: many.map((e) => e.entryId),
        goals: Object.fromEntries(many.map((e) => [e.entryId, 1])),
        figuraEntryId: null,
      },
      [...many, ...ROSTER],
    )
    expect(model.highlights?.whiteScorers).toHaveLength(3)
    expect(model.highlights?.whiteMore).toBe(3)
    expect(text).toContain('+3')
    expect(text).not.toContain('Pedro')
    expect(text).not.toContain('Mati')
  })
})

describe('sin fotos ni precios', () => {
  it.for(['solo', 'destacados'] as const)('%s: ni <img>, ni URL de foto, ni $', (mode) => {
    const { html, model } = card(mode)
    expect(html).not.toMatch(/<img\b/i)
    expect(html).not.toContain(PHOTO)
    expect(html).not.toMatch(/url\(/i)
    expect(html).not.toContain('$')
    // El modelo no tiene ningún campo de imagen.
    expect(JSON.stringify(model)).not.toMatch(/avatar|photo|foto|https?:/i)
  })
})
