import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { closeSql, getSql, withTenantContext } from '@/shared/db/client'
import { addDays, artTodayStr } from '@/shared/dates/art'
import { operatingDateOf } from '@/shared/time/operating-day'
import {
  cleanupAll,
  createTestPlayer,
  createTestStaffUser,
  createTestTenant,
  ensureRoles,
  linkPlayerToTenant,
  linkStaffToTenant,
} from '../helpers/tenant'

/**
 * La noche en curso en el panel, contra Postgres (decisiones del dueño,
 * 2026-12-01): el último turno de la noche sin cobrar aparece al instante en
 * "turnos no cobrados" de Hoy aunque el worker todavía no lo haya dado por
 * jugado, se puede cobrar desde ahí, y de madrugada se puede mover un turno a un
 * horario de esa misma noche que todavía no empezó.
 */
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  redirect: vi.fn(() => {
    throw new Error('unexpected redirect')
  }),
}))
vi.mock('@/modules/staff/guards', () => ({ requireOperatorStaff: vi.fn() }))

import { requireOperatorStaff } from '@/modules/staff/guards'
import { listUnpaidGridBookingsBefore } from '@/app/(admin)/reservas/queries'
import {
  completeAndChargeBookingAction,
  listRescheduleSlotsAction,
} from '@/app/(admin)/reservas/actions'
import { chargeDebtAction } from '@/app/(admin)/caja/deudas/actions'
import { rescheduleBooking } from '@/modules/bookings/booking.reschedule'
import { BookingDateOutOfRangeError } from '@/modules/bookings/booking.errors'

const PRICE = 800000

/** El instante ART `HH:MM` del día calendario `day`. */
function at(day: string, hhmm: string): Date {
  return new Date(`${day}T${hhmm}:00-03:00`)
}

type Night = {
  tenantId: string
  staffId: string
  playerId: string
  courtId: string
  openingHours: Record<string, { open: string; close: string }>
}

async function setupComplex(close: string, closesNextDay: boolean): Promise<Night> {
  const sql = getSql()
  const tenant = await createTestTenant(sql)
  const staff = await createTestStaffUser(sql)
  const player = await createTestPlayer(sql)
  await linkStaffToTenant(sql, tenant.id, staff.id)
  await linkPlayerToTenant(sql, tenant.id, player.id)
  const day = { open: '08:00', close }
  const openingHours = {
    mon: day,
    tue: day,
    wed: day,
    thu: day,
    fri: day,
    sat: day,
    sun: day,
  }
  await sql`
    UPDATE tenants
    SET opening_hours = ${sql.json(openingHours)}, closes_next_day = ${closesNextDay}
    WHERE id = ${tenant.id}
  `
  const [court] = await sql<{ id: string }[]>`
    INSERT INTO courts (tenant_id, name, capacity, status)
    VALUES (${tenant.id}, 'Cancha 1', 10, 'online') RETURNING id
  `
  vi.mocked(requireOperatorStaff).mockResolvedValue({
    ok: true,
    user: { staffUserId: staff.id },
    tenant: { id: tenant.id, openingHours, closesNextDay, settings: {} },
  } as never)
  return {
    tenantId: tenant.id,
    staffId: staff.id,
    playerId: player.id,
    courtId: court!.id,
    openingHours,
  }
}

async function seed(
  night: Night,
  opts: {
    date: string
    timeStart: string
    timeEnd: string
    /** Día calendario del inicio, si no es `date` (madrugada del día operativo). */
    startDay?: string
    status?: string
    type?: string
    tournamentId?: string
  },
): Promise<string> {
  const sql = getSql()
  const startDay = opts.startDay ?? opts.date
  const [row] = await sql<{ id: string }[]>`
    INSERT INTO bookings (
      tenant_id, court_id, player_id, date, time_start, time_end, starts_at, ends_at,
      type, status, price_snapshot, deposit_amount, deposit_status, tournament_id
    )
    VALUES (
      ${night.tenantId}, ${night.courtId},
      ${opts.type === 'tournament' ? null : night.playerId},
      ${opts.date}::date, ${opts.timeStart}, ${opts.timeEnd},
      (${startDay}::date + ${opts.timeStart}::time) AT TIME ZONE 'America/Argentina/Buenos_Aires',
      (${startDay}::date + ${opts.timeStart}::time + interval '1 hour') AT TIME ZONE 'America/Argentina/Buenos_Aires',
      ${opts.type ?? 'spontaneous'}::booking_type, ${opts.status ?? 'confirmed'}::booking_status,
      ${PRICE}, 0, 'not_required', ${opts.tournamentId ?? null}
    )
    RETURNING id
  `
  return row!.id
}

function unpaid(night: Night, date: string, now: Date) {
  return withTenantContext(night.tenantId, (tx) =>
    listUnpaidGridBookingsBefore(night.tenantId, date, tx, { limit: 50, now }),
  )
}

/** Lo mismo que hace Hoy: el día operativo sale del mismo reloj que la lista. */
async function unpaidAt(night: Night, now: Date, cutoffMins: number): Promise<string[]> {
  const res = await unpaid(night, operatingDateOf(now, cutoffMins), now)
  return res.bookings.map((b) => b.id)
}

beforeAll(async () => {
  await ensureRoles()
  await cleanupAll()
}, 30_000)

afterEach(() => {
  vi.useRealTimers()
})

afterAll(async () => {
  await cleanupAll()
  await closeSql()
})

// La noche D ya pasó de verdad: las Server Actions miran el reloj de la base.
const D = addDays(artTodayStr(), -3)
const NEXT = addDays(D, 1)

describe('turnos no cobrados — el último turno de la noche', () => {
  it('cierre 02:00: a la 01:30 sigue en el tablero; a las 02:00 ya está en la lista', async () => {
    const night = await setupComplex('02:00', true)
    const previousNight = await seed(night, {
      date: addDays(D, -1),
      timeStart: '23:00',
      timeEnd: '24:00',
    })
    const earlierTonight = await seed(night, {
      date: D,
      timeStart: '00:00',
      timeEnd: '01:00',
      startDay: NEXT,
    })
    const last = await seed(night, {
      date: D,
      timeStart: '01:00',
      timeEnd: '02:00',
      startDay: NEXT,
    })

    // 01:30: se trabaja la noche D. Sus turnos están en el tablero de Hoy.
    expect(await unpaidAt(night, at(NEXT, '01:30'), 120)).toEqual([previousNight])
    expect(await unpaidAt(night, at(NEXT, '01:59'), 120)).toEqual([previousNight])
    // Al cierre cambia el día operativo y los dos entran, sin esperar al worker.
    expect(await unpaidAt(night, at(NEXT, '02:00'), 120)).toEqual([
      last,
      earlierTonight,
      previousNight,
    ])
  })

  it('cierre 00:00: a las 00:10 el turno de las 23:00 ya está en la lista', async () => {
    const night = await setupComplex('00:00', false)
    const last = await seed(night, { date: D, timeStart: '23:00', timeEnd: '24:00' })

    expect(await unpaidAt(night, at(NEXT, '00:10'), 0)).toEqual([last])
  })

  it('no entra lo que no terminó, ni una seña sin pagar, ni una hora de torneo', async () => {
    const night = await setupComplex('02:00', true)
    const sql = getSql()
    const [tournament] = await sql<{ id: string }[]>`
      INSERT INTO tournaments (tenant_id, name, slug, format, starts_on)
      VALUES (${night.tenantId}, 'Torneo', ${`t-${randomUUID()}`}, 'league', ${D})
      RETURNING id
    `
    await seed(night, { date: D, timeStart: '01:00', timeEnd: '02:00', startDay: NEXT })
    await seed(night, { date: D, timeStart: '20:00', timeEnd: '21:00', status: 'pending_payment' })
    await seed(night, {
      date: D,
      timeStart: '21:00',
      timeEnd: '22:00',
      type: 'tournament',
      tournamentId: tournament!.id,
    })

    // `date` forzado al día siguiente a la 01:30: el de la 01:00 todavía se juega.
    const res = await unpaid(night, NEXT, at(NEXT, '01:30'))
    expect(res).toEqual({ bookings: [], count: 0, pendingCents: 0 })
  })

  it('cobrarlo desde el aviso, sin darlo por jugado antes, lo cierra y lo saca al saldarse', async () => {
    const night = await setupComplex('02:00', true)
    const bookingId = await seed(night, {
      date: D,
      timeStart: '01:00',
      timeEnd: '02:00',
      startDay: NEXT,
    })
    const now = at(NEXT, '02:05')
    const before = await unpaid(night, NEXT, now)
    expect(before.bookings[0]).toMatchObject({ id: bookingId, status: 'confirmed', pending: PRICE })

    const first = await completeAndChargeBookingAction({
      bookingId,
      charges: [{ amount: 300000, method: 'cash' }],
      clientIdempotencyKey: randomUUID(),
    })
    expect(first).toMatchObject({ success: true })
    const partial = await unpaid(night, NEXT, now)
    expect(partial.bookings[0]).toMatchObject({
      id: bookingId,
      status: 'completed',
      pending: PRICE - 300000,
    })

    const rest = await chargeDebtAction({
      bookingId,
      charges: [{ amount: PRICE - 300000, method: 'transfer' }],
      clientIdempotencyKey: randomUUID(),
    })
    expect(rest).toEqual({ success: true })
    expect((await unpaid(night, NEXT, now)).count).toBe(0)
  })
})

describe('reprogramar en la noche en curso (00:30, cierre 02:00)', () => {
  // La noche es de pasado mañana para que la base también la vea en el futuro.
  const TONIGHT = addDays(artTodayStr(), 2)
  const AFTER_MIDNIGHT = addDays(TONIGHT, 1)

  async function setupMove() {
    const night = await setupComplex('02:00', true)
    const bookingId = await seed(night, { date: TONIGHT, timeStart: '22:00', timeEnd: '23:00' })
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(at(AFTER_MIDNIGHT, '00:30'))
    return { night, bookingId }
  }

  function move(night: Night, bookingId: string, timeStart: string, timeEnd: string) {
    return withTenantContext(night.tenantId, (tx) =>
      rescheduleBooking(
        night.tenantId,
        {
          bookingId,
          courtId: night.courtId,
          date: TONIGHT,
          timeStart,
          timeEnd,
          priceOverride: PRICE,
          staffUserId: night.staffId,
        } as never,
        tx,
      ),
    )
  }

  it('ofrece los horarios de esa noche que todavía no empezaron', async () => {
    const { night } = await setupMove()

    const res = await listRescheduleSlotsAction({ courtId: night.courtId, date: TONIGHT })

    expect(res).toMatchObject({ success: true, minDate: TONIGHT })
    const starts = res.success ? res.slots.map((s) => s.timeStart) : []
    expect(starts).toEqual(['01:00'])
  })

  it('mueve el turno al horario de la 01:00', async () => {
    const { night, bookingId } = await setupMove()

    await move(night, bookingId, '01:00', '02:00')

    const [row] = await getSql()<{ starts_at: Date }[]>`
      SELECT starts_at FROM bookings WHERE id = ${bookingId}
    `
    expect(new Date(row!.starts_at).toISOString()).toBe(at(AFTER_MIDNIGHT, '01:00').toISOString())
  })

  it('un horario de esa noche que ya empezó se sigue rechazando', async () => {
    const { night, bookingId } = await setupMove()

    await expect(move(night, bookingId, '00:00', '01:00')).rejects.toThrow(
      BookingDateOutOfRangeError,
    )
  })
})
