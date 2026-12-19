import { describe, expect, it } from 'vitest'
import { suspensionDateOf } from '@/modules/billing/dunning-dates'

/**
 * La fecha que promete el mail de cobro rechazado tiene que ser la del barrido
 * de `dunning-retry` (16:00 UTC) que de verdad pasa la mora a solo lectura: el
 * primero que la encuentra con 7 días cumplidos.
 */
describe('suspensionDateOf', () => {
  it('rechazo antes de la hora del barrido: el barrido del día 7 ya la encuentra', () => {
    // 10:00 UTC del 1/3 → vence el 8/3 10:00 → barrido del 8/3 16:00.
    expect(suspensionDateOf(new Date('2027-03-01T10:00:00Z'))).toBe('08/03/2027')
  })

  it('rechazo después de la hora del barrido: pasa recién al día siguiente', () => {
    // 18:00 UTC del 1/3 → vence el 8/3 18:00 → el barrido del 8/3 16:00 todavía no la ve.
    expect(suspensionDateOf(new Date('2027-03-01T18:00:00Z'))).toBe('09/03/2027')
  })

  it('la fecha se dice en hora argentina', () => {
    // 02:00 UTC del 2/3 (23:00 ART del 1/3) → barrido del 9/3 16:00 UTC = 13:00 ART del 9/3.
    expect(suspensionDateOf(new Date('2027-03-02T02:00:00Z'))).toBe('09/03/2027')
  })

  it('justo a la hora del barrido cuenta como cumplido', () => {
    expect(suspensionDateOf(new Date('2027-03-01T16:00:00Z'))).toBe('08/03/2027')
  })
})
