import { describe, expect, it } from 'vitest'
import { summarizeDayRows } from '@/modules/cashflow/day-summary'

const sum = (r: Partial<Record<string, number>>): number =>
  Object.values(r).reduce<number>((acc, v) => acc + (v ?? 0), 0)

// Filas como las devuelve el GROUP BY type, category, method de `getDaySummary`.
const ROWS = [
  { type: 'income', category: 'booking', method: 'cash', total: 3_000_000 },
  { type: 'income', category: 'product_sale', method: 'transfer', total: 500_000 },
  { type: 'adjustment', category: 'other', method: 'cash', total: -100_000 },
  { type: 'expense', category: 'merchandise', method: 'cash', total: 800_000 },
]

describe('summarizeDayRows', () => {
  it('suma totales por tipo y arma cobrado y saldo', () => {
    const s = summarizeDayRows('2026-12-01', ROWS)
    expect(s).toMatchObject({
      date: '2026-12-01',
      totalIncome: 3_500_000,
      totalAdjustments: -100_000,
      totalExpense: 800_000,
      collected: 3_400_000,
      balance: 2_600_000,
    })
    expect(s.byCategory).toEqual({
      booking: 3_000_000,
      product_sale: 500_000,
      other: -100_000,
      merchandise: 800_000,
    })
  })

  it('byMethod es neto: el egreso resta de su método y las partes suman el saldo', () => {
    const s = summarizeDayRows('2026-12-01', ROWS)
    expect(s.byMethod).toEqual({ cash: 2_100_000, transfer: 500_000 })
    expect(sum(s.byMethod)).toBe(s.balance)
  })

  it('collectedByMethod excluye egresos: las partes suman lo cobrado', () => {
    const s = summarizeDayRows('2026-12-01', ROWS)
    expect(s.collectedByMethod).toEqual({ cash: 2_900_000, transfer: 500_000 })
    expect(sum(s.collectedByMethod)).toBe(s.collected)
  })

  it('un día sin movimientos da ceros y desgloses vacíos', () => {
    expect(summarizeDayRows('2026-12-01', [])).toEqual({
      date: '2026-12-01',
      totalIncome: 0,
      totalAdjustments: 0,
      totalExpense: 0,
      collected: 0,
      balance: 0,
      byCategory: {},
      byMethod: {},
      collectedByMethod: {},
    })
  })
})
