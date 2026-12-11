import { describe, expect, it } from 'vitest'
import { assignPitch, defaultPitchView, pitchSlots } from '@/modules/rival/matchday-pitch'

describe('vista por defecto', () => {
  it('F4 a F7 en la cancha; F8 a F11 en la lista', () => {
    expect([4, 5, 6, 7].map(defaultPitchView)).toEqual(['pitch', 'pitch', 'pitch', 'pitch'])
    expect([8, 9, 10, 11].map(defaultPitchView)).toEqual(['list', 'list', 'list', 'list'])
  })
})

describe('pitchSlots', () => {
  it.each([8, 10, 12, 14, 16, 22, 26])(
    '%i lugares: 2 arcos y el resto en el campo, dentro de la cancha',
    (n) => {
      const slots = pitchSlots(n)
      expect(slots).toHaveLength(n)
      expect(slots.filter((s) => s.kind === 'goalkeeper')).toHaveLength(2)
      for (const s of slots) {
        expect(s.x).toBeGreaterThan(0)
        expect(s.x).toBeLessThan(100)
        expect(s.y).toBeGreaterThanOrEqual(0)
        expect(s.y).toBeLessThanOrEqual(80)
      }
      // Sin dos fichas en el mismo lugar.
      expect(new Set(slots.map((s) => `${s.x}:${s.y}`)).size).toBe(n)
    },
  )
})

describe('assignPitch', () => {
  const p = (role: 'field' | 'goalkeeper', name: string) => ({ role, name })

  it('los arqueros a los arcos, los jugadores al campo, el resto "Libre"', () => {
    const out = assignPitch([p('field', 'A'), p('goalkeeper', 'G'), p('field', 'B')], 10)
    expect(out).toHaveLength(10)
    expect(out.find((o) => o.slot.kind === 'goalkeeper' && o.entry)?.entry?.name).toBe('G')
    expect(out.filter((o) => o.slot.kind === 'field' && o.entry).map((o) => o.entry!.name)).toEqual(
      ['A', 'B'],
    )
    expect(out.filter((o) => o.entry === null)).toHaveLength(7)
  })

  it('con el campo lleno y sin arqueros, los jugadores que sobran ocupan los arcos', () => {
    const ten = Array.from({ length: 10 }, (_, i) => p('field', `J${i}`))
    const out = assignPitch(ten, 10)
    expect(out.every((o) => o.entry !== null)).toBe(true)
  })
})
