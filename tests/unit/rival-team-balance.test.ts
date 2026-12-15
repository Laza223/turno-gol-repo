import { describe, expect, it } from 'vitest'
import * as engine from '@/modules/rival/team-balance'
import {
  balanceTeams,
  reconcileTeams,
  shuffleTeams,
  teamsProblem,
  type BalancePlayer,
  type Teams,
} from '@/modules/rival/team-balance'

type Pos = BalancePlayer['position']

function p(id: string, weight = 3, goalkeeper = false, position: Pos = null): BalancePlayer {
  return { id, weight, goalkeeper, position }
}

/** El costo del blueprint, calculado acá de forma independiente (con la fantasma si son impares). */
function cost(players: BalancePlayer[], t: Teams): number {
  const by = new Map(players.map((x) => [x.id, x]))
  const side = (ids: string[]) => {
    const xs = ids.map((i) => by.get(i)!)
    return {
      w: xs.reduce((s, x) => s + x.weight, 0),
      def: xs.filter((x) => x.position === 'defender').length,
      fwd: xs.filter((x) => x.position === 'forward').length,
      gk: xs.filter((x) => x.position === 'goalkeeper').length,
    }
  }
  const a = side(t.white)
  const b = side(t.bib)
  if (t.white.length < t.bib.length) a.w += 3
  if (t.bib.length < t.white.length) b.w += 3
  return (
    100 * Math.abs(a.w - b.w) +
    15 * Math.abs(a.def - b.def) +
    15 * Math.abs(a.fwd - b.fwd) +
    10 * Math.abs(a.gk - b.gk)
  )
}

/** Todas las particiones válidas (fuerza bruta independiente del motor). */
function allPartitions(players: BalancePlayer[]): Teams[] {
  const n = players.length
  const out: Teams[] = []
  for (let mask = 0; mask < 1 << n; mask++) {
    const white = players.filter((_, i) => mask & (1 << i)).map((x) => x.id)
    const bib = players.filter((_, i) => !(mask & (1 << i))).map((x) => x.id)
    if (Math.abs(white.length - bib.length) > 1) continue
    const gks = players.filter((x) => x.goalkeeper)
    if (gks.length === 2 && white.includes(gks[0]!.id) === white.includes(gks[1]!.id)) continue
    out.push({ white, bib })
  }
  return out
}

const key = (t: Teams) => [...t.white].sort().join(',')
const sameSplit = (a: Teams, b: Teams) =>
  key(a) === key(b) || key(a) === [...b.bib].sort().join(',')

function squad(n: number, seed = 7): BalancePlayer[] {
  let s = seed
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2 ** 31), s / 2 ** 31)
  const positions: Pos[] = ['defender', 'midfielder', 'forward', 'goalkeeper', null]
  return Array.from({ length: n }, (_, i) =>
    p(`id-${String(i).padStart(2, '0')}`, 1 + Math.floor(rnd() * 6), false, positions[i % 5]!),
  )
}

function expectValid(players: BalancePlayer[], t: Teams) {
  const all = [...t.white, ...t.bib].sort()
  expect(all).toEqual(players.map((x) => x.id).sort())
  expect(Math.abs(t.white.length - t.bib.length)).toBeLessThanOrEqual(1)
  const gks = players.filter((x) => x.goalkeeper).map((x) => x.id)
  if (gks.length === 2) expect(t.white.includes(gks[0]!)).not.toBe(t.white.includes(gks[1]!))
}

describe('balanceTeams', () => {
  it('separa a los dos más fuertes', () => {
    const players = [p('a', 6), p('b', 6), p('c', 1), p('d', 1)]
    const t = balanceTeams(players)
    expect(t.white.includes('a')).not.toBe(t.white.includes('b'))
    expect(cost(players, t)).toBe(0)
  })

  it.for([4, 5, 6, 7, 8, 9, 10, 11, 12])(
    'con %i titulares devuelve el mínimo exacto (fuerza bruta)',
    (n) => {
      const players = squad(n, n * 31)
      const t = balanceTeams(players)
      expectValid(players, t)
      const min = Math.min(...allPartitions(players).map((x) => cost(players, x)))
      expect(cost(players, t)).toBe(min)
    },
  )

  it('defensores y delanteros se reparten aunque el peso ya empate', () => {
    const players = [
      p('a', 3, false, 'defender'),
      p('b', 3, false, 'defender'),
      p('c', 3, false, 'forward'),
      p('d', 3, false, 'forward'),
    ]
    const t = balanceTeams(players)
    expect(t.white.includes('a')).not.toBe(t.white.includes('b'))
    expect(t.white.includes('c')).not.toBe(t.white.includes('d'))
  })

  it('los arqueros de perfil también se reparten', () => {
    const players = [
      p('a', 3, false, 'goalkeeper'),
      p('b', 3, false, 'goalkeeper'),
      p('c', 3),
      p('d', 3),
    ]
    const t = balanceTeams(players)
    expect(t.white.includes('a')).not.toBe(t.white.includes('b'))
  })

  it('con dos arqueros de partido, uno en cada equipo aunque cueste peso', () => {
    // Sin la regla, lo más parejo es juntarlos (4 + 1 contra 2 + 3). Con la regla, quedan separados
    // y la diferencia mínima posible es 2 (4 + 2 contra 1 + 3).
    const players = [p('g1', 4, true), p('g2', 1, true), p('a', 2), p('b', 3)]
    const t = balanceTeams(players)
    expectValid(players, t)
    expect(cost(players, t)).toBe(200)
  })

  it('impares: la fantasma de peso 3 va con el equipo corto', () => {
    // b + fantasma (3 + 3) contra a + c (1 + 4) es lo único con diferencia 1: si la fantasma no
    // pesara 3 o fuera al equipo largo, saldría otro reparto.
    const players = [p('a', 1), p('b', 3), p('c', 4)]
    const t = balanceTeams(players)
    expect(t.white.length + t.bib.length).toBe(3)
    const shortSide = t.white.length < t.bib.length ? t.white : t.bib
    expect(shortSide).toEqual(['b'])
  })

  it('no depende del orden de entrada', () => {
    const players = squad(10, 3)
    const a = balanceTeams(players)
    const b = balanceTeams([...players].reverse())
    expect(a).toEqual(b)
  })

  it.for([18, 5, 77])(
    'con 18 titulares (búsqueda local, plantilla %i) llega al mínimo exacto de la fuerza bruta',
    (seed) => {
      const players = squad(18, seed)
      players[0]!.goalkeeper = true
      players[17]!.goalkeeper = true
      const t = balanceTeams(players)
      expectValid(players, t)
      const min = Math.min(...allPartitions(players).map((x) => cost(players, x)))
      expect(cost(players, t)).toBe(min)
    },
  )

  it.for([20, 22, 26])(
    'con %i titulares (búsqueda local) sale válido y con el peso parejo',
    (n) => {
      const players = squad(n, n)
      players[0]!.goalkeeper = true
      players[n - 1]!.goalkeeper = true
      const t = balanceTeams(players)
      expectValid(players, t)
      const total = players.reduce((s, x) => s + x.weight, 0) + (n % 2 ? 3 : 0)
      // Diferencia de peso mínima posible: 0 si el total es par, 1 si es impar.
      expect(Math.floor(cost(players, t) / 100)).toBe(total % 2)
      expect(balanceTeams([...players].reverse())).toEqual(t)
    },
  )

  it('devuelve solo ids: ni pesos ni costos', () => {
    const t = balanceTeams(squad(6))
    expect(Object.keys(t).sort()).toEqual(['bib', 'white'])
    for (const id of [...t.white, ...t.bib]) expect(id).toMatch(/^id-\d+$/)
    expect(Object.keys(engine).sort()).toEqual([
      'balanceTeams',
      'pickOnPitch',
      'reconcileTeams',
      'sameTeams',
      'shuffleTeams',
      'teamsProblem',
      'teamsUneven',
    ])
  })
})

describe('balanceTeams con muchos titulares (búsqueda local)', () => {
  const tight = (n: number) =>
    squad(n).map((x, i) => ({
      ...x,
      position: (['defender', 'forward', 'goalkeeper'] as const)[i % 3]!,
      weight: i % 2 ? 6 : 1 + (i % 5),
    }))
  // 24 ajustados: un reparto al azar casi nunca queda óptimo; solo mejorando se llega.
  it.for([
    ['20 al azar', squad(20, 23)],
    ['22 al azar', squad(22, 25)],
    ['26 al azar', squad(26, 29)],
    ['24 ajustados', tight(24)],
  ] as const)('%s: ningún cambio de a uno mejora el reparto', ([, players]) => {
    const t = balanceTeams(players)
    const base = cost(players, t)
    for (const a of t.white) {
      for (const b of t.bib) {
        const swapped = {
          white: t.white.map((x) => (x === a ? b : x)),
          bib: t.bib.map((x) => (x === b ? a : x)),
        }
        expect(cost(players, swapped)).toBeGreaterThanOrEqual(base)
      }
    }
  })
})

describe('shuffleTeams ("Mezclar de nuevo")', () => {
  it('otra partición, distinta de la actual y de su espejo, dentro de mínimo + 25', () => {
    const players = squad(10, 11)
    const current = balanceTeams(players)
    const min = cost(players, current)
    for (let seed = 1; seed <= 30; seed++) {
      const next = shuffleTeams(players, current, seed)
      expectValid(players, next)
      expect(sameSplit(next, current)).toBe(false)
      expect(cost(players, next)).toBeLessThanOrEqual(min + 25)
    }
  })

  it('la misma semilla da lo mismo; semillas distintas recorren varias mezclas', () => {
    const players = squad(12, 5).map((x) => ({ ...x, weight: 3, position: null }))
    const current = balanceTeams(players)
    expect(shuffleTeams(players, current, 42)).toEqual(shuffleTeams(players, current, 42))
    const seen = new Set(
      Array.from({ length: 20 }, (_, s) => key(shuffleTeams(players, current, s + 1))),
    )
    expect(seen.size).toBeGreaterThan(3)
  })

  it('con impares también cambia (la fantasma no la confunde)', () => {
    const players = squad(7, 9).map((x) => ({ ...x, weight: 3, position: null }))
    const current = balanceTeams(players)
    for (let seed = 1; seed <= 80; seed++) {
      const next = shuffleTeams(players, current, seed)
      expectValid(players, next)
      expect(sameSplit(next, current)).toBe(false)
    }
  })

  it('si no hay ninguna dentro del margen, igual cambia a la siguiente más pareja', () => {
    const players = [p('a', 6), p('b', 6), p('c', 1), p('d', 1)]
    const current = balanceTeams(players)
    const next = shuffleTeams(players, current, 1)
    expect(sameSplit(next, current)).toBe(false)
    expectValid(players, next)
  })

  it('hasta 16 fichas recorre todas las mezclas del margen, no solo las mejores locales', () => {
    const players = squad(10, 11)
    const current = balanceTeams(players)
    const min = Math.min(...allPartitions(players).map((t) => cost(players, t)))
    const allowed = new Set(
      allPartitions(players)
        .filter((t) => cost(players, t) <= min + 25 && !sameSplit(t, current))
        .map((t) => [key(t), [...t.bib].sort().join(',')].sort()[0]),
    )
    const seen = new Set<string>()
    for (let seed = 1; seed <= 3000; seed++) {
      const t = shuffleTeams(players, current, seed)
      seen.add([key(t), [...t.bib].sort().join(',')].sort()[0]!)
    }
    expect(seen).toEqual(allowed)
  })

  it('en la búsqueda local también evita la actual', () => {
    const players = squad(20, 2)
    const current = balanceTeams(players)
    const next = shuffleTeams(players, current, 8)
    expectValid(players, next)
    expect(sameSplit(next, current)).toBe(false)
  })
})

describe('teamsProblem', () => {
  const starters = [
    { id: 'a', goalkeeper: true },
    { id: 'b', goalkeeper: true },
    { id: 'c', goalkeeper: false },
    { id: 'd', goalkeeper: false },
  ]
  it('válido', () => {
    expect(teamsProblem({ white: ['a', 'c'], bib: ['b', 'd'] }, starters)).toBeNull()
  })
  it('falta uno, sobra uno o repetido: stale', () => {
    expect(teamsProblem({ white: ['a', 'c'], bib: ['b'] }, starters)).toBe('stale')
    expect(teamsProblem({ white: ['a', 'c', 'x'], bib: ['b', 'd'] }, starters)).toBe('stale')
    expect(teamsProblem({ white: ['a', 'c', 'c'], bib: ['b', 'd'] }, starters)).toBe('stale')
  })
  it('tamaños y arqueros', () => {
    expect(teamsProblem({ white: ['a', 'c', 'd'], bib: ['b'] }, starters)).toBe('sizes')
    expect(teamsProblem({ white: ['a', 'b'], bib: ['c', 'd'] }, starters)).toBe('goalkeepers')
  })
  it('menos de 4', () => {
    expect(teamsProblem({ white: ['a'], bib: ['b', 'c'] }, starters.slice(0, 3))).toBe('too_few')
  })
})

describe('reconcileTeams (cambió la lista mientras editaba)', () => {
  it('el que llega ocupa el hueco del que se fue', () => {
    const t = reconcileTeams(
      { white: ['a', 'b', 'c'], bib: ['d', 'e', 'f'] },
      ['a', 'c', 'd', 'e', 'f', 'g'].map((id) => ({ id, goalkeeper: false })),
    )
    expect(t).toEqual({ white: ['a', 'c', 'g'], bib: ['d', 'e', 'f'] })
  })

  it('empate: el nuevo va sin pechera', () => {
    const t = reconcileTeams(
      { white: ['a', 'b'], bib: ['c', 'd'] },
      ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, goalkeeper: false })),
    )
    expect(t).toEqual({ white: ['a', 'b', 'e'], bib: ['c', 'd'] })
  })

  it('empate: sin pechera; un arquero con el arco ocupado va al otro', () => {
    const s = (id: string, goalkeeper = false) => ({ id, goalkeeper })
    const t = reconcileTeams({ white: ['g1', 'b'], bib: ['c', 'd'] }, [
      s('g1', true),
      s('b'),
      s('c'),
      s('d'),
      s('g2', true),
    ])
    expect(t).toEqual({ white: ['g1', 'b'], bib: ['c', 'd', 'g2'] })
  })

  it('si se fueron dos del mismo lado, cruza uno de campo para que la diferencia quede en 1', () => {
    const s = (id: string, goalkeeper = false) => ({ id, goalkeeper })
    const t = reconcileTeams({ white: ['a', 'b', 'c'], bib: ['g', 'e', 'f'] }, [
      s('a'),
      s('g', true),
      s('e'),
      s('f'),
    ])
    expect(Math.abs(t.white.length - t.bib.length)).toBeLessThanOrEqual(1)
    expect(t.bib).toContain('g')
    expect(teamsProblem(t, [s('a'), s('g', true), s('e'), s('f')])).toBeNull()
  })
})

describe('pickOnPitch (tocar en el editor)', () => {
  const t = { white: ['a', 'b', 'c'], bib: ['d', 'e'] }
  it('la primera marca, la misma desmarca, otra del mismo equipo cambia la marca', () => {
    expect(engine.pickOnPitch(t, null, 'white', 'a')).toEqual({
      teams: t,
      selected: 'a',
      moved: false,
    })
    expect(engine.pickOnPitch(t, 'a', 'white', 'a')).toEqual({
      teams: t,
      selected: null,
      moved: false,
    })
    expect(engine.pickOnPitch(t, 'a', 'white', 'b')).toEqual({
      teams: t,
      selected: 'b',
      moved: false,
    })
  })
  it('una del otro equipo las cruza', () => {
    expect(engine.pickOnPitch(t, 'a', 'bib', 'd')).toEqual({
      teams: { white: ['d', 'b', 'c'], bib: ['a', 'e'] },
      selected: null,
      moved: true,
    })
  })
  it('lugar libre: cruza solo si quedan parejos', () => {
    expect(engine.pickOnPitch(t, 'a', 'bib', null)).toEqual({
      teams: { white: ['b', 'c'], bib: ['d', 'e', 'a'] },
      selected: null,
      moved: true,
    })
    expect(engine.pickOnPitch(t, 'd', 'white', null)).toEqual({
      teams: t,
      selected: 'd',
      moved: false,
    })
    expect(engine.pickOnPitch(t, null, 'bib', null)).toEqual({
      teams: t,
      selected: null,
      moved: false,
    })
    expect(engine.pickOnPitch(t, 'a', 'white', null)).toEqual({
      teams: t,
      selected: 'a',
      moved: false,
    })
  })
})

describe('teamsUneven ("Equipos parejos" o no)', () => {
  it('parejos con la misma cantidad o uno de diferencia, de cualquier lado', () => {
    expect(engine.teamsUneven({ white: ['a', 'b'], bib: ['c', 'd'] })).toBe(false)
    expect(engine.teamsUneven({ white: ['a', 'b', 'c'], bib: ['d', 'e'] })).toBe(false)
    expect(engine.teamsUneven({ white: ['a', 'b'], bib: ['c', 'd', 'e'] })).toBe(false)
  })
  it('desparejos con dos o más de diferencia, de cualquier lado', () => {
    expect(engine.teamsUneven({ white: ['a', 'b', 'c', 'd'], bib: ['e', 'f'] })).toBe(true)
    expect(engine.teamsUneven({ white: ['a'], bib: ['b', 'c', 'd'] })).toBe(true)
    expect(engine.teamsUneven({ white: [], bib: ['a', 'b', 'c', 'd', 'e'] })).toBe(true)
  })
})

describe('sameTeams (¿hay cambios sin guardar?)', () => {
  const t = { white: ['a', 'b'], bib: ['c', 'd'] }
  it('el orden dentro de cada lado no cuenta', () => {
    expect(engine.sameTeams(t, { white: ['b', 'a'], bib: ['d', 'c'] })).toBe(true)
  })
  it('un cruce, las pecheras dadas vuelta o uno de más son cambios', () => {
    expect(engine.sameTeams(t, { white: ['a', 'c'], bib: ['b', 'd'] })).toBe(false)
    expect(engine.sameTeams(t, { white: ['c', 'd'], bib: ['a', 'b'] })).toBe(false)
    expect(engine.sameTeams(t, { white: ['a', 'b', 'e'], bib: ['c', 'd'] })).toBe(false)
    expect(engine.sameTeams(t, { white: ['a', 'b'], bib: ['c', 'd', 'e'] })).toBe(false)
  })
})
