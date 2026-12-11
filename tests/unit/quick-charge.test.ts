import { describe, expect, it } from 'vitest'
import {
  chargeRowLabel,
  initialQuickSelection,
  planQuickCharge,
  quickChargeOptions,
  selectionAmount,
} from '@/components/booking/slot-panel/quick-charge'
import { formatArs } from '@/lib/format'
import type { GridBooking } from '@/lib/booking/grid-cells'

/**
 * Caja Rápida (docs/decisions/2026-12-04-caja-rapida.md): un solo bloque de cobro,
 * sin pestañas. Acá se prueba la regla entera: los atajos, lo que precarga cada uno
 * y qué hace el botón con el monto del campo.
 */

/** Turno de F7: $84.000, sin seña ni cobros. 14 jugadores → $6.000 cada uno. */
function booking(over: Partial<GridBooking> = {}): GridBooking {
  return {
    id: 'b1',
    courtId: 'c1',
    date: '2026-12-04',
    timeStart: '19:00',
    timeEnd: '20:00',
    status: 'confirmed',
    type: 'online',
    guestName: 'Boca',
    playerFirstName: null,
    playerLastName: null,
    priceSnapshot: 8_400_000,
    depositStatus: 'not_required',
    depositAmount: 0,
    totalPaid: 0,
    pending: 8_400_000,
    ...over,
  } as GridBooking
}
const F7 = 14
const PARTE = 600_000

describe('quickChargeOptions', () => {
  it('sin cobros: los dos equipos con su mitad y el valor por jugador', () => {
    const o = quickChargeOptions(booking(), F7)
    expect(o.teams).toEqual([
      { team: 1, dueCents: 4_200_000, paid: false },
      { team: 2, dueCents: 4_200_000, paid: false },
    ])
    expect(o.share).toEqual({ cents: PARTE, maxCount: 14 })
  })

  it('con el Equipo 1 pagado (atribuido), ese queda pagado y el otro con su mitad', () => {
    const o = quickChargeOptions(
      booking({ totalPaid: 4_200_000, pending: 4_200_000, team1Paid: 4_200_000 }),
      F7,
    )
    expect(o.teams).toEqual([
      { team: 1, dueCents: 0, paid: true },
      { team: 2, dueCents: 4_200_000, paid: false },
    ])
  })

  it('la seña no es de ningún equipo: las mitades son sobre lo que se cobra en el mostrador', () => {
    const o = quickChargeOptions(
      booking({
        depositStatus: 'paid',
        depositAmount: 2_400_000,
        totalPaid: 2_400_000,
        pending: 6_000_000,
      }),
      F7,
    )
    expect(o.teams?.map((t) => t.dueCents)).toEqual([3_000_000, 3_000_000])
  })

  it('sin atribución y con más de la mitad cobrada no inventa equipos', () => {
    const o = quickChargeOptions(booking({ totalPaid: 5_000_000, pending: 3_400_000 }), F7)
    expect(o.teams).toBeNull()
  })

  it('sin capacidad no hay contador; sin saldo de cancha no hay atajos', () => {
    expect(quickChargeOptions(booking(), undefined).share).toBeNull()
    expect(quickChargeOptions(booking({ pending: 0, totalPaid: 8_400_000 }), F7)).toEqual({
      teams: null,
      share: null,
    })
  })

  it('el contador no deja cobrar más jugadores que lo que falta', () => {
    const o = quickChargeOptions(booking({ totalPaid: 7_200_000, pending: 1_200_000 }), F7)
    expect(o.share?.maxCount).toBe(2)
  })
})

describe('selectionAmount', () => {
  const o = quickChargeOptions(booking(), F7)
  it('"Todo" suma la cantina', () => {
    expect(selectionAmount({ chip: 'all', players: null }, o, 8_400_000, 500_000)).toBe(8_900_000)
  })
  it('un equipo es su mitad de la cancha, sin la cantina', () => {
    expect(selectionAmount({ chip: 2, players: null }, o, 8_400_000, 500_000)).toBe(4_200_000)
  })
  it('jugadores: n partes, con tope en lo que falta (y en el equipo si hay uno)', () => {
    expect(selectionAmount({ chip: null, players: 3 }, o, 8_400_000, 0)).toBe(3 * PARTE)
    expect(selectionAmount({ chip: null, players: 3 }, o, 1_000_000, 0)).toBe(1_000_000)
    expect(selectionAmount({ chip: 1, players: 2 }, o, 8_400_000, 0)).toBe(2 * PARTE)
  })
  it('nada elegido: monto a mano', () => {
    expect(selectionAmount({ chip: null, players: null }, o, 8_400_000, 0)).toBeNull()
  })
})

describe('initialQuickSelection', () => {
  it('sin cobros arranca en "Todo"', () => {
    const b = booking()
    expect(initialQuickSelection(b, quickChargeOptions(b, F7))).toEqual({
      chip: 'all',
      players: null,
    })
  })
  it('un equipo pagado deja elegido el otro', () => {
    const b = booking({ totalPaid: 4_200_000, pending: 4_200_000, team1Paid: 4_200_000 })
    expect(initialQuickSelection(b, quickChargeOptions(b, F7))).toEqual({ chip: 2, players: null })
  })
  it('ya pagó gente suelta: un jugador', () => {
    const b = booking({ totalPaid: 2 * PARTE, pending: 8_400_000 - 2 * PARTE })
    expect(initialQuickSelection(b, quickChargeOptions(b, F7))).toEqual({ chip: null, players: 1 })
  })
  it('después de cobrar un jugador, otro jugador', () => {
    const b = booking()
    expect(initialQuickSelection(b, quickChargeOptions(b, F7), 'players')).toEqual({
      chip: null,
      players: 1,
    })
  })
  it('después de otro parcial, lo que resta (aunque ya haya pagado gente suelta)', () => {
    const b = booking({ totalPaid: 2 * PARTE, pending: 8_400_000 - 2 * PARTE })
    expect(initialQuickSelection(b, quickChargeOptions(b, F7), 'other')).toEqual({
      chip: 'all',
      players: null,
    })
  })
  it('después de cobrar un equipo, el otro', () => {
    const b = booking({ totalPaid: 4_200_000, pending: 4_200_000, team1Paid: 4_200_000 })
    expect(initialQuickSelection(b, quickChargeOptions(b, F7), 'other')).toEqual({
      chip: 2,
      players: null,
    })
  })
})

describe('planQuickCharge', () => {
  const base = { canchaCents: 8_400_000, canteenCents: 0, method: 'cash' as const }

  it('todo lo que falta: "Cobrar", con el monto en el botón', () => {
    const p = planQuickCharge({ ...base, amountCents: 8_400_000 })
    expect(p).toMatchObject({
      kind: 'full',
      total: 8_400_000,
      withConsumos: false,
      label: `Cobrar ${formatArs(8_400_000)}`,
    })
    if (p.kind === 'full') expect(p.charges).toEqual([{ amount: 8_400_000, method: 'cash' }])
  })

  it('menos: "Sumar pago de", con equipo y jugadores en la línea', () => {
    const p = planQuickCharge({ ...base, amountCents: 1_200_000, team: 1, players: 2 })
    expect(p).toMatchObject({ kind: 'partial', label: `Sumar pago de ${formatArs(1_200_000)}` })
    if (p.kind === 'partial') {
      expect(p.charges).toEqual([{ amount: 1_200_000, method: 'cash', team: 1, players: 2 }])
    }
  })

  it('nunca dice "dar por jugado"', () => {
    const full = planQuickCharge({ ...base, amountCents: 8_400_000 })
    const part = planQuickCharge({ ...base, amountCents: 100 })
    expect(full.label).not.toMatch(/jugado/)
    expect(part.label).not.toMatch(/jugado/)
  })

  it('vacío o más de lo que falta: bloqueado en el campo', () => {
    expect(planQuickCharge({ ...base, amountCents: null })).toMatchObject({
      kind: 'blocked',
      field: 'amount',
    })
    expect(planQuickCharge({ ...base, amountCents: 8_400_001 })).toMatchObject({
      kind: 'blocked',
      field: 'amount',
      reason: `Es más de lo que falta (${formatArs(8_400_000)}).`,
    })
  })

  describe('con cantina', () => {
    const c = { ...base, canteenCents: 500_000 }
    it('todo: salda la cantina y cobra la cancha', () => {
      const p = planQuickCharge({ ...c, amountCents: 8_900_000 })
      expect(p).toMatchObject({ kind: 'full', withConsumos: true, total: 8_900_000 })
      if (p.kind === 'full') expect(p.charges).toEqual([{ amount: 8_400_000, method: 'cash' }])
    })
    it('un parcial de cancha no toca la cantina', () => {
      expect(planQuickCharge({ ...c, amountCents: 4_200_000 })).toMatchObject({ kind: 'partial' })
    })
    it('entre la cancha y el total: bloqueado (la cantina se cobra entera)', () => {
      expect(planQuickCharge({ ...c, amountCents: 8_500_000 })).toMatchObject({
        kind: 'blocked',
        field: 'amount',
      })
    })
    it('con "Otro" no se cobra la cantina', () => {
      expect(planQuickCharge({ ...c, amountCents: 8_900_000, method: 'other' })).toMatchObject({
        kind: 'blocked',
        field: 'method',
      })
    })
    it('si solo queda cantina, se cobra la cantina sola', () => {
      const p = planQuickCharge({ ...c, canchaCents: 0, amountCents: 500_000 })
      expect(p).toMatchObject({ kind: 'full', withConsumos: true, total: 500_000 })
      if (p.kind === 'full') expect(p.charges).toEqual([])
    })
  })
})

describe('chargeRowLabel', () => {
  it('nombra equipo, jugadores, los dos o nada', () => {
    expect(chargeRowLabel({ team: 1, players: null })).toBe('Equipo 1')
    expect(chargeRowLabel({ team: null, players: 1 })).toBe('1 jugador')
    expect(chargeRowLabel({ team: 2, players: 3 })).toBe('3 jugadores · Equipo 2')
    expect(chargeRowLabel({ team: null, players: null })).toBeNull()
  })
})
