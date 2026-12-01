import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DbTx } from '@/shared/db/client'
import { BookingDateOutOfRangeError } from '@/modules/bookings/booking.errors'
import { assertWithinPaidPeriod, paidPeriodCutoffFrom } from '@/modules/bookings/paid-period.guard'

/**
 * Tope del período pago de un complejo dado de baja, con instantes fijos. Los
 * tests de integración (`tests/integration/paid-period-guard.test.ts`) arman el
 * fin de período como "ahora + N días" y prueban un día antes y uno después del
 * corte: no fijan ni la zona horaria del corte ni el día del corte en sí.
 */
describe('paidPeriodCutoffFrom', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('el corte es el día ARGENTINO del fin de período, no el día UTC', () => {
    // 02:00 UTC del 1/12 son las 23:00 ART del 30/11: el último día pago es el 30.
    expect(paidPeriodCutoffFrom('canceled', '2026-12-01T02:00:00Z')).toBe('2026-11-30')
    // Una hora después ya es medianoche ART: el corte pasa al 1/12.
    expect(paidPeriodCutoffFrom('canceled', '2026-12-01T03:00:00Z')).toBe('2026-12-01')
  })

  it('acepta el Date que devuelve Drizzle además del string de tx.execute', () => {
    expect(paidPeriodCutoffFrom('canceled', new Date('2026-12-01T02:00:00Z'))).toBe('2026-11-30')
  })

  it('cualquier estado que no sea canceled no tiene tope', () => {
    expect(paidPeriodCutoffFrom('active', '2026-12-01T02:00:00Z')).toBeNull()
    expect(paidPeriodCutoffFrom('past_due', null)).toBeNull()
  })

  it('canceled sin período legible cae en el lado restrictivo: hoy en ART', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-01T02:30:00Z')) // 23:30 ART del 30/11
    expect(paidPeriodCutoffFrom('canceled', null)).toBe('2026-11-30')
  })
})

describe('assertWithinPaidPeriod', () => {
  // 03:00 UTC del 11/12 = medianoche ART: corte el 2026-12-11.
  const fakeTx = (status: string) =>
    ({
      execute: vi.fn(async () => [{ status, current_period_end: '2026-12-11T03:00:00Z' }]),
    }) as unknown as DbTx

  it('el último día pago se puede ocupar', async () => {
    await expect(
      assertWithinPaidPeriod('t1', ['2026-12-10', '2026-12-11'], fakeTx('canceled')),
    ).resolves.toBeUndefined()
  })

  it('un día después del corte rechaza el lote entero y dice la fecha de corte', async () => {
    const err = await assertWithinPaidPeriod(
      't1',
      ['2026-12-11', '2026-12-12'],
      fakeTx('canceled'),
    ).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(BookingDateOutOfRangeError)
    expect(err).toMatchObject({ reason: 'after_period_end', cutoff: '2026-12-11' })
  })

  it('un complejo activo no tiene tope', async () => {
    await expect(
      assertWithinPaidPeriod('t1', ['2027-06-01'], fakeTx('active')),
    ).resolves.toBeUndefined()
  })
})
