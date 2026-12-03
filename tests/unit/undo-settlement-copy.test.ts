import { describe, expect, it } from 'vitest'
import { undoSettlementCopy } from '@/components/booking/slot-panel/undo-settlement-copy'
import type { SettlementVoidScope } from '@/modules/settlements/settlement.types'

function scope(overrides: Partial<SettlementVoidScope>): SettlementVoidScope {
  return {
    kind: 'bookings',
    periodStart: null,
    creditsTotal: null,
    linkedCount: 1,
    releasedCount: 1,
    upcomingCount: 0,
    ...overrides,
  }
}

describe('undoSettlementCopy: un turno solo', () => {
  it('dice que cambia solo este turno', () => {
    expect(undoSettlementCopy(scope({}))).toEqual({
      title: 'Deshacer saldado',
      description: 'Solo este turno vuelve a quedar sin saldar.',
      consequences: [],
      confirmLabel: 'Deshacer saldado',
    })
  })

  it('si quedó ausente no promete que vuelva a quedar sin saldar', () => {
    expect(undoSettlementCopy(scope({ releasedCount: 0 })).description).toBe(
      'Este turno deja de figurar como saldado.',
    )
  })
})

describe('undoSettlementCopy: varios turnos marcados juntos', () => {
  it('dice cuántos son, que no se puede deshacer uno solo y cuántos faltan jugar', () => {
    expect(
      undoSettlementCopy(scope({ linkedCount: 3, releasedCount: 3, upcomingCount: 2 })),
    ).toEqual({
      title: 'Deshacer saldado de varios turnos',
      description: 'Se marcaron 3 turnos juntos. No se puede deshacer uno solo.',
      consequences: ['Vuelven a quedar sin saldar 3 turnos. De esos, 2 todavía no se jugaron.'],
      confirmLabel: 'Deshacer 3 turnos',
    })
  })

  it('con un ausente aclara qué le pasa y el botón cuenta solo los que quedan sin saldar', () => {
    const copy = undoSettlementCopy(scope({ linkedCount: 3, releasedCount: 2 }))
    expect(copy.consequences).toEqual([
      'Vuelven a quedar sin saldar 2 turnos.',
      'Los ausentes y los cancelados dejan de figurar como saldados.',
    ])
    expect(copy.confirmLabel).toBe('Deshacer 2 turnos')
  })

  it('con uno solo para soltar habla en singular', () => {
    const copy = undoSettlementCopy(scope({ linkedCount: 2, releasedCount: 1, upcomingCount: 1 }))
    expect(copy.consequences[0]).toBe('Vuelve a quedar sin saldar 1 turno, que todavía no se jugó.')
    expect(copy.confirmLabel).toBe('Deshacer 1 turno')
  })

  it('sin ninguno para soltar no pone cero en el botón', () => {
    const copy = undoSettlementCopy(scope({ linkedCount: 2, releasedCount: 0 }))
    expect(copy.consequences[0]).toBe('Ahora no cambia ningún turno agendado.')
    expect(copy.confirmLabel).toBe('Deshacer saldado')
  })
})

describe('undoSettlementCopy: mes', () => {
  const monthly = (overrides: Partial<SettlementVoidScope>) =>
    scope({ kind: 'monthly', periodStart: '2026-11-15', ...overrides })

  it('nombra el mes del acuerdo y avisa que se va completo', () => {
    expect(
      undoSettlementCopy(monthly({ linkedCount: 4, releasedCount: 4, upcomingCount: 2 })),
    ).toEqual({
      title: 'Deshacer el mes completo',
      description:
        'Se deshace todo noviembre 2026 de este turno fijo. No se puede deshacer una sola fecha.',
      consequences: ['Vuelven a quedar sin saldar 4 turnos. De esos, 2 todavía no se jugaron.'],
      confirmLabel: 'Deshacer todo el mes',
    })
  })

  it.each([
    [
      { releasedCount: 4, upcomingCount: 4 },
      'Vuelven a quedar sin saldar 4 turnos que todavía no se jugaron.',
    ],
    [
      { releasedCount: 4, upcomingCount: 1 },
      'Vuelven a quedar sin saldar 4 turnos. De esos, 1 todavía no se jugó.',
    ],
    [{ releasedCount: 4, upcomingCount: 0 }, 'Vuelven a quedar sin saldar 4 turnos.'],
    [{ releasedCount: 1, upcomingCount: 0 }, 'Vuelve a quedar sin saldar 1 turno.'],
    [{ releasedCount: 0, upcomingCount: 0 }, 'Ahora no cambia ningún turno agendado.'],
  ])('cuenta los turnos: %o', (counts, line) => {
    expect(
      undoSettlementCopy(monthly({ linkedCount: counts.releasedCount, ...counts })).consequences,
    ).toEqual([line])
  })

  it('con ausentes o cancelados en el mes avisa que dejan de figurar como saldados', () => {
    expect(undoSettlementCopy(monthly({ linkedCount: 2, releasedCount: 0 })).consequences).toEqual([
      'Ahora no cambia ningún turno agendado.',
      'Los ausentes y los cancelados dejan de figurar como saldados.',
    ])
  })
})

describe('undoSettlementCopy: pack', () => {
  const pack = (overrides: Partial<SettlementVoidScope>) =>
    scope({ kind: 'pack', creditsTotal: 8, ...overrides })

  it('dice el tamaño del pack y que se va completo', () => {
    expect(
      undoSettlementCopy(pack({ linkedCount: 8, releasedCount: 8, upcomingCount: 5 })),
    ).toEqual({
      title: 'Deshacer el pack completo',
      description:
        'Se deshace todo el pack de 8 turnos de este turno fijo. No se puede deshacer una sola fecha.',
      consequences: ['Vuelven a quedar sin saldar 8 turnos. De esos, 5 todavía no se jugaron.'],
      confirmLabel: 'Deshacer todo el pack',
    })
  })

  it('avisa por los turnos comprados que todavía no tienen fecha', () => {
    expect(
      undoSettlementCopy(pack({ linkedCount: 4, releasedCount: 3, upcomingCount: 1 })).consequences,
    ).toEqual([
      'Vuelven a quedar sin saldar 3 turnos. De esos, 1 todavía no se jugó.',
      'Los ausentes y los cancelados dejan de figurar como saldados.',
      'Los 4 turnos del pack que todavía no tienen fecha tampoco quedan saldados.',
    ])
  })

  it('con un solo turno sin fecha habla en singular', () => {
    expect(undoSettlementCopy(pack({ linkedCount: 7, releasedCount: 7 })).consequences[1]).toBe(
      'El turno del pack que todavía no tiene fecha tampoco queda saldado.',
    )
  })

  it('un pack de 1 turno no habla de deshacer una sola fecha', () => {
    expect(undoSettlementCopy(pack({ creditsTotal: 1 })).description).toBe(
      'Se deshace el pack de 1 turno de este turno fijo.',
    )
  })
})
