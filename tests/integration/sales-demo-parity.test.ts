import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { closeSql, getSql, withTenantContext } from '@/shared/db/client'
import { listDayGridBookings } from '@/app/(admin)/reservas/queries'
import { createManualBooking as realCreateManualBooking } from '@/modules/bookings/booking.service'
import { BookingDateOutOfRangeError, SlotTakenError } from '@/modules/bookings/booking.errors'
import { getDaySummary } from '@/modules/cashflow/cashflow.service'
import type { CourtPricingData } from '@/modules/courts/court.types'
import { createManualBooking as demoCreateManualBooking } from '@/modules/sales-demo/demo-engine'
import { buildDemoState } from '@/modules/sales-demo/demo-seed'
import { operatingToday } from '@/modules/sales-demo/demo-time'
import {
  dayAvailability,
  daySummary,
  gridBookings,
  weekAvailability,
} from '@/modules/sales-demo/demo-views'
import type { DemoConfig, DemoState } from '@/modules/sales-demo/demo.types'
import {
  getPublicAvailability,
  getPublicWeeklyAvailability,
  type PublicTenant,
} from '@/modules/tenants/public.service'
import { addDays } from '@/shared/dates/art'
import { nightCutoffMins } from '@/shared/time/operating-day'
import {
  cleanupAll,
  createTestStaffUser,
  createTestTenant,
  ensureRoles,
  linkStaffToTenant,
} from '../helpers/tenant'

/**
 * Paridad de la demo de venta con el producto: la misma noche de ejemplo, cargada
 * en la base de verdad, tiene que dar lo mismo con los servicios reales que con el
 * motor en memoria. Si alguien cambia una regla (precio, solapamiento, saldo, caja)
 * en un lado y no en el otro, esto se pone rojo.
 *
 * El reloj se congela (solo `Date`) para que disponibilidad y "ya pasó" usen el
 * mismo instante en los dos lados.
 */

const NOW = Date.parse('2026-12-04T22:30:00-03:00')
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
const PRICING: CourtPricingData = {
  rules: [
    { days: DAYS, from: '08:00', to: '18:00', price: 4_000_000 },
    { days: DAYS, from: '18:00', to: '00:00', price: 5_000_000 },
  ],
}
const hours = { open: '08:00', close: '00:00' }
const OPENING = {
  mon: hours,
  tue: hours,
  wed: hours,
  thu: hours,
  fri: hours,
  sat: hours,
  sun: hours,
}

let tenantId: string
let staffId: string
let state: DemoState
let publicTenant: PublicTenant
let today: string

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)

  const sql = getSql()
  await ensureRoles(sql)
  await cleanupAll(sql)
  const tenant = await createTestTenant(sql)
  const staff = await createTestStaffUser(sql)
  await linkStaffToTenant(sql, tenant.id, staff.id)
  tenantId = tenant.id
  staffId = staff.id
  await sql`
    UPDATE tenants SET opening_hours = ${sql.json(OPENING)}, closes_next_day = false
    WHERE id = ${tenantId}
  `

  const courts = [
    { id: randomUUID(), name: 'Cancha 1', format: 5, pricing: PRICING },
    { id: randomUUID(), name: 'Cancha 2', format: 7, pricing: PRICING },
  ]
  for (const c of courts) {
    await sql`
      INSERT INTO courts (id, tenant_id, name, format, capacity, pricing, status)
      VALUES (${c.id}, ${tenantId}, ${c.name}, ${c.format}, ${c.format * 2},
              ${sql.json(c.pricing)}, 'online')
    `
  }

  const config: DemoConfig = {
    name: 'La Canchita',
    slug: tenant.slug,
    address: 'Calle 1 123',
    city: 'Rosario',
    province: 'Santa Fe',
    openingHours: OPENING,
    closesNextDay: false,
    courts,
    canteenEnabled: true,
  }
  state = buildDemoState(config, NOW)
  publicTenant = { ...state.tenant, id: tenantId }
  today = operatingToday(state.tenant, NOW)

  // La noche de ejemplo, fila por fila, en las tablas reales.
  for (const b of state.bookings) {
    await sql`
      INSERT INTO bookings (
        id, tenant_id, court_id, date, time_start, time_end, starts_at, ends_at,
        type, status, price_snapshot, deposit_amount, deposit_status, guest_name,
        created_by_staff
      ) VALUES (
        ${b.id}, ${tenantId}, ${b.courtId}, ${b.date}, ${b.timeStart}, ${b.timeEnd},
        ${new Date(b.startsAtMs).toISOString()}, ${new Date(b.endsAtMs).toISOString()},
        ${b.type}::booking_type, ${b.status}::booking_status, ${b.priceSnapshot},
        ${b.depositAmount}, ${b.depositStatus}::deposit_status, ${b.guestName},
        ${b.createdByStaff ? staffId : null}
      )
    `
  }
  for (const cf of state.cashFlows) {
    await sql`
      INSERT INTO cash_flows (
        id, tenant_id, type, category, amount, method, description, booking_id,
        booking_team, registered_by, occurred_at
      ) VALUES (
        ${cf.id}, ${tenantId}, ${cf.type}, ${cf.category}, ${cf.amount}, ${cf.method},
        ${cf.description}, ${cf.bookingId}, ${cf.bookingTeam}, ${staffId},
        ${new Date(cf.occurredAtMs).toISOString()}
      )
    `
  }
}, 60_000)

afterAll(async () => {
  vi.useRealTimers()
  await closeSql()
})

describe('paridad de la demo de venta con los servicios reales', () => {
  it('la noche de ejemplo tiene turnos y plata (si no, la paridad no prueba nada)', () => {
    expect(state.bookings.length).toBeGreaterThanOrEqual(5)
    expect(state.cashFlows.length).toBeGreaterThanOrEqual(3)
    expect(today).toBe('2026-12-04')
  })

  it('la grilla: mismos turnos, mismos estados, mismo saldo y cobro por equipo', async () => {
    const real = await withTenantContext(tenantId, (tx) => listDayGridBookings(tenantId, today, tx))
    const pick = (b: {
      id: string
      courtId: string
      timeStart: string
      timeEnd: string
      status: string
      priceSnapshot: number
      totalPaid?: number | null
      pending?: number | null
      team1Paid?: number | null
      team2Paid?: number | null
    }) => ({
      id: b.id,
      courtId: b.courtId,
      timeStart: b.timeStart,
      timeEnd: b.timeEnd,
      status: b.status,
      priceSnapshot: b.priceSnapshot,
      totalPaid: b.totalPaid,
      pending: b.pending,
      team1Paid: b.team1Paid ?? 0,
      team2Paid: b.team2Paid ?? 0,
    })
    const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id)
    expect(gridBookings(state, today).map(pick).sort(byId)).toEqual(real.map(pick).sort(byId))
    // Instantes físicos: los mismos que guardó la base.
    for (const r of real) {
      const d = gridBookings(state, today).find((b) => b.id === r.id)!
      expect(d.startsAtMs).toBe(r.startsAt.getTime())
      expect(d.endsAtMs).toBe(r.endsAt.getTime())
    }
  })

  it('el portal del jugador: misma disponibilidad y precios hoy, mañana y la semana', async () => {
    for (const date of [today, addDays(today, 1)]) {
      const real = await getPublicAvailability(publicTenant, date)
      expect(dayAvailability(state, date, NOW)).toEqual(real)
    }
    const realWeek = await getPublicWeeklyAvailability(publicTenant, today)
    expect(weekAvailability(state, today, NOW)).toEqual(realWeek)
  })

  it('la caja: mismo resumen del día', async () => {
    const cutoff = nightCutoffMins(OPENING, false)
    const real = await withTenantContext(tenantId, (tx) =>
      getDaySummary(tenantId, today, cutoff, tx),
    )
    expect(daySummary(state, today)).toEqual(real)
    expect(real.collected).toBeGreaterThan(0)
  })

  it('agendar desde la grilla: mismo precio y mismo choque de horarios', async () => {
    const tomorrow = addDays(today, 1)
    const playing = state.bookings.find((b) => b.guestName === 'La Banda del Sur')!
    const ended = state.bookings.find((b) => b.status === 'completed')!
    const cases = [
      // Evento de dos horas que cruza el cambio de franja.
      { courtId: playing.courtId, date: tomorrow, timeStart: '17:00', timeEnd: '19:00' },
      // Encima de un turno que se está jugando: choca.
      {
        courtId: playing.courtId,
        date: today,
        timeStart: playing.timeStart,
        timeEnd: playing.timeEnd,
      },
      // Un horario que ya terminó: las dos lo rechazan.
      { courtId: ended.courtId, date: today, timeStart: ended.timeStart, timeEnd: ended.timeEnd },
    ]
    for (const c of cases) {
      const input = { ...c, type: 'spontaneous' as const, guestName: 'Prueba' }
      const demo = demoCreateManualBooking(state, input, NOW).result
      const real = await withTenantContext(tenantId, (tx) =>
        realCreateManualBooking(tenantId, { ...input, staffUserId: staffId }, tx),
      ).then(
        (row) => ({ ok: true as const, price: row.priceSnapshot }),
        (error: unknown) => ({ ok: false as const, error }),
      )
      expect({ case: c, ok: demo.success }).toEqual({ case: c, ok: real.ok })
      if (demo.success && real.ok) expect(demo.booking.priceSnapshot).toBe(real.price)
      if (!real.ok) {
        const expected =
          c.timeStart === ended.timeStart ? BookingDateOutOfRangeError : SlotTakenError
        expect(real.error).toBeInstanceOf(expected)
      }
    }
  })
})
