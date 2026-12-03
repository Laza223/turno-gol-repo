import { describe, expect, it } from 'vitest'
import { isPhysicallyNextDay } from '@/shared/time/physical-range'

// Día operativo: en un complejo que cierra pasada la medianoche, un turno que
// arranca antes de la apertura del día es de madrugada y ocurre al día siguiente.
describe('isPhysicallyNextDay', () => {
  it('un turno de madrugada (antes de la apertura) cae al día siguiente', () => {
    expect(isPhysicallyNextDay('01:00', '18:00')).toBe(true)
    expect(isPhysicallyNextDay('00:00', '08:00')).toBe(true)
  })

  it('el turno de la apertura y los posteriores son del mismo día', () => {
    expect(isPhysicallyNextDay('18:00', '18:00')).toBe(false)
    expect(isPhysicallyNextDay('20:00', '18:00')).toBe(false)
    expect(isPhysicallyNextDay('23:00', '18:00')).toBe(false)
  })

  it('compara también los minutos', () => {
    expect(isPhysicallyNextDay('18:30', '18:45')).toBe(true)
    expect(isPhysicallyNextDay('18:45', '18:30')).toBe(false)
  })

  it('la hora pesa más que los minutos', () => {
    expect(isPhysicallyNextDay('17:50', '18:00')).toBe(true)
    expect(isPhysicallyNextDay('18:10', '17:50')).toBe(false)
  })

  it("tolera la hora con segundos que devuelve Postgres ('01:00:00')", () => {
    expect(isPhysicallyNextDay('01:00:00', '18:00')).toBe(true)
    expect(isPhysicallyNextDay('19:00:00', '18:00:00')).toBe(false)
  })
})
