import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DbTx } from '@/shared/db/client'

vi.mock('@/modules/bookings/paid-period.guard', () => ({
  assertWithinPaidPeriod: vi.fn(),
}))

import {
  createManualBooking,
  createMultiDateEventBookings,
} from '@/modules/bookings/booking.service'
import { BookingDateOutOfRangeError } from '@/modules/bookings/booking.errors'

// La carga del staff acepta un turno en curso y rechaza uno que ya terminó.
// El `tx` falso llega hasta el INSERT: ahí tira `REACHED_INSERT`, que prueba que pasó.
const REACHED_INSERT = new Error('reached insert')

function fakeTx(closesNextDay = false): DbTx {
  const court = { id: 'court', tenantId: 'tenant', status: 'online', pricing: {}, name: 'Cancha 1' }
  const hours = { open: '08:00', close: closesNextDay ? '02:00' : '00:00' }
  const openingHours = Object.fromEntries(
    ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, hours]),
  )
  let executed = 0
  return {
    // 1º el lock de la cancha; después, el chequeo de solapamiento (vacío).
    execute: async () => (executed++ === 0 ? [court] : []),
    select: () => ({
      from: () => ({ where: () => ({ limit: async () => [{ openingHours, closesNextDay }] }) }),
    }),
    insert: () => {
      throw REACHED_INSERT
    },
  } as unknown as DbTx
}

function load(date: string, timeStart: string, timeEnd: string, closesNextDay = false) {
  return createManualBooking(
    'tenant',
    { courtId: 'court', date, timeStart, timeEnd, type: 'block', staffUserId: 'staff' },
    fakeTx(closesNextDay),
  )
}

/** `art` es hora de Argentina (UTC-3). */
function setNow(art: string): void {
  vi.setSystemTime(new Date(`${art}:00-03:00`))
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('createManualBooking — turno ya terminado', () => {
  it('rechaza uno que terminó, incluido el que termina justo ahora', async () => {
    setNow('2026-12-10T21:00')
    for (const [date, start, end] of [
      ['2026-12-09', '20:00', '21:00'],
      ['2026-12-10', '20:00', '21:00'],
    ] as const) {
      const rejected = load(date, start, end)
      await expect(rejected).rejects.toBeInstanceOf(BookingDateOutOfRangeError)
      await expect(rejected).rejects.toMatchObject({ reason: 'past_slot' })
    }
  })

  it('acepta uno en curso', async () => {
    setNow('2026-12-10T20:40')
    await expect(load('2026-12-10', '20:00', '21:00')).rejects.toBe(REACHED_INSERT)
  })

  it('con cierre de madrugada, mira la hora física y no el día operativo', async () => {
    // 00:30 del viernes 11: el turno 00:00 a 01:00 del jueves 10 se está jugando.
    setNow('2026-12-11T00:30')
    await expect(load('2026-12-10', '00:00', '01:00', true)).rejects.toBe(REACHED_INSERT)
    setNow('2026-12-11T01:00')
    await expect(load('2026-12-10', '00:00', '01:00', true)).rejects.toMatchObject({
      reason: 'past_slot',
    })
  })
})

describe('createMultiDateEventBookings — fechas ya terminadas', () => {
  it('rechaza el evento entero si una fecha ya pasó', async () => {
    setNow('2026-12-10T12:00')
    await expect(
      createMultiDateEventBookings(
        'tenant',
        {
          courtId: 'court',
          dates: ['2026-12-09', '2026-12-12'],
          timeStart: '20:00',
          timeEnd: '21:00',
          staffUserId: 'staff',
          totalAmount: 0,
          paymentMode: 'unpaid',
        },
        fakeTx(),
      ),
    ).rejects.toMatchObject({ reason: 'past_slot' })
  })
})
