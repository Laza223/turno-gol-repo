import { describe, expect, it } from 'vitest'
import {
  assignPitch,
  assignTeamHalf,
  defaultPitchView,
  isDensePitch,
  landscapeSlots,
  pitchSlots,
  teamCapacity,
} from '@/modules/rival/matchday-pitch'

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

describe('cancha con equipos', () => {
  const f = (id: string) => ({ id, role: 'field' as const })
  const g = (id: string) => ({ id, role: 'goalkeeper' as const })
  it('sin pechera arriba y con pechera abajo, cada uno con su arco', () => {
    const white = assignTeamHalf('white', [f('a'), g('k'), f('b')], 5)
    const bib = assignTeamHalf('bib', [f('c'), f('d')], 5)
    expect(white[0]!.entry?.id).toBe('k')
    expect(white.every((s) => s.slot.y < 50)).toBe(true)
    expect(bib.every((s) => s.slot.y > 50)).toBe(true)
    // Sin arquero, los jugadores ocupan el campo primero y el arco queda libre.
    expect(bib[0]!.slot.kind).toBe('goalkeeper')
    expect(bib[0]!.entry).toBeNull()
    expect(bib.filter((s) => s.entry).map((s) => s.entry!.id)).toEqual(['c', 'd'])
    expect(bib.filter((s) => s.entry === null)).toHaveLength(3)
  })
  it('si un equipo tiene más que su mitad, igual entran todos', () => {
    expect(
      assignTeamHalf('white', [f('a'), f('b'), f('c'), f('d')], 2).filter((s) => s.entry),
    ).toHaveLength(4)
  })
  it('la mitad del cupo: sin pechera se lleva el impar', () => {
    expect([teamCapacity(11, 'white'), teamCapacity(11, 'bib')]).toEqual([6, 5])
  })
})

describe('rotando el arco (migr. 149)', () => {
  const f = (id: string) => ({ id, role: 'field' as const })
  it('de F4 a F11 con 4 de más: todos de campo, dentro de la cancha y sin repetir lugar', () => {
    for (let max = 8; max <= 26; max++) {
      const slots = pitchSlots(max, true)
      expect(slots).toHaveLength(max)
      expect(slots.every((s) => s.kind === 'field' && s.y >= 5 && s.y <= 80)).toBe(true)
      expect(new Set(slots.map((s) => `${s.x}:${s.y}`)).size).toBe(max)
    }
  })
  it('con equipos, cada mitad de su lado y sin arco', () => {
    const five = ['a', 'b', 'c', 'd', 'e'].map(f)
    for (const side of ['white', 'bib'] as const) {
      const out = assignTeamHalf(side, five, 5, true)
      expect(out.every((s) => s.slot.kind === 'field' && s.entry !== null)).toBe(true)
      expect(out.every((s) => (side === 'white' ? s.slot.y < 45 : s.slot.y > 50))).toBe(true)
    }
  })
})

describe('landscapeSlots: la cancha acostada de Armar', () => {
  it.each([false, true])(
    'de F4 a F11 con 4 de más, un lugar por persona sin pisarse (rotan: %s)',
    (rotating) => {
      for (let max = 8; max <= 26; max++) {
        const slots = landscapeSlots(max, rotating)
        expect(slots).toHaveLength(max)
        const goals = slots.flatMap((s, i) => (s.kind === 'goalkeeper' ? [i] : []))
        expect(goals).toEqual(rotating ? [] : [0, 1])
        // 356 px de ancho; el alto depende de la densidad. La ficha mide 38 (32 en la densa).
        const dense = isDensePitch(max, rotating)
        const [w, h, size] = dense ? [356, 260, 32] : [356, 232, 38]
        for (let i = 0; i < slots.length; i++) {
          for (let j = i + 1; j < slots.length; j++) {
            const dx = ((slots[i]!.x - slots[j]!.x) * w) / 100
            const dy = ((slots[i]!.y - slots[j]!.y) * h) / 100
            expect(Math.hypot(dx, dy), `${max}: ${i} y ${j}`).toBeGreaterThanOrEqual(size)
            // El nombre va debajo de la ficha (15 px): la de abajo no lo tapa.
            if (Math.abs(dx) < 1)
              expect(Math.abs(dy), `${max}: ${i}`).toBeGreaterThanOrEqual(size + 15)
          }
        }
      }
    },
  )
})
