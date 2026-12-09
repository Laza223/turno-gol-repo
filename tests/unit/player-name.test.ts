import { describe, expect, it, vi } from 'vitest'

vi.mock('@/shared/db/client', () => ({ withPlayerContext: vi.fn() }))

import {
  needsPlayerName,
  optionalPlayerPhone,
  playerNameSchema,
} from '@/modules/players/player-name'

const parse = (firstName: string, lastName: string) =>
  playerNameSchema.safeParse({ firstName, lastName })

describe('playerNameSchema', () => {
  it.each([
    ['Juan', 'Pérez'],
    ['Tano', "D'Angelo"],
    ['María José', 'Núñez-Ruiz'],
    ['Juan B.', 'Ibáñez'],
  ])('acepta %s %s', (first, last) => {
    expect(parse(first, last).success).toBe(true)
  })

  it.each([
    ['vacío', '', 'Pérez'],
    ['solo espacios', '   ', 'Pérez'],
    ['una letra', 'J', 'Pérez'],
    ['sin apellido ("Boca")', 'Boca', ''],
    ['con números', 'Juan10', 'Pérez'],
    ['con emoji', 'Juan ⚽', 'Pérez'],
    ['empieza con símbolo', '-Juan', 'Pérez'],
    ['más de 40', 'a'.repeat(41), 'Pérez'],
  ])('rechaza %s', (_case, first, last) => {
    expect(parse(first, last).success).toBe(false)
  })

  it('un "José" con la tilde aparte (NFD, pegado de una nota) pasa y se guarda compuesto', () => {
    const r = parse('Jose\u0301', 'Pérez')
    expect(r.success && r.data.firstName).toBe('José')
  })

  it('recorta y colapsa los espacios', () => {
    const r = parse('  María   José ', ' Pérez ')
    expect(r.success && r.data).toEqual({ firstName: 'María José', lastName: 'Pérez' })
  })

  it('el mensaje dice qué campo falta', () => {
    const r = parse('Juan', '')
    expect(r.success).toBe(false)
    expect(!r.success && r.error.issues[0]?.message).toBe('Completá tu apellido.')
  })
})

describe('optionalPlayerPhone', () => {
  it('vacío o ausente es null', () => {
    expect(optionalPlayerPhone.parse('')).toBeNull()
    expect(optionalPlayerPhone.parse('  ')).toBeNull()
    expect(optionalPlayerPhone.parse(undefined)).toBeNull()
  })

  it('sin código de país toma Argentina', () => {
    expect(optionalPlayerPhone.parse('11 2345-6789')).toBe('+54 11 2345 6789')
  })

  it('acepta paréntesis, puntos y guiones, como se escribe acá', () => {
    expect(optionalPlayerPhone.parse('(011) 15-2345-6789')).toMatch(/^\+54 /)
    expect(optionalPlayerPhone.parse('+54 (11) 2345-6789')).toBe('+54 11 2345 6789')
    expect(optionalPlayerPhone.parse('11 2345.6789')).toBe('+54 11 2345 6789')
  })

  it('con código de país lo respeta', () => {
    expect(optionalPlayerPhone.parse('+598 99 123 456')).toBe('+598 99 123 456')
  })

  it('incompleto o con letras no pasa', () => {
    expect(optionalPlayerPhone.safeParse('1234').success).toBe(false)
    expect(optionalPlayerPhone.safeParse('mi celu').success).toBe(false)
  })
})

describe('needsPlayerName', () => {
  it('sin apellido (vacío, espacios o null) se le pide', () => {
    expect(needsPlayerName('')).toBe(true)
    expect(needsPlayerName('  ')).toBe(true)
    expect(needsPlayerName(null)).toBe(true)
  })

  it('con apellido no', () => {
    expect(needsPlayerName('Pérez')).toBe(false)
  })
})
