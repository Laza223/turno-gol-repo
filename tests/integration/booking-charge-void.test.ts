/**
 * Caja Rápida (docs/decisions/2026-12-04-caja-rapida.md, migr. 125):
 * - cada cobro de turno guarda cuántos jugadores pagó;
 * - un pago se ANULA con un asiento en contra (fila negativa que apunta a la
 *   original), nunca se borra; solo los de esta noche; la seña, los saldados, los
 *   "No pagó" y los acreditados solos no se anulan.
 *
 * Lo que importa probar es que con la anulación TODO se netea: el saldo del turno,
 * los equipos, la caja de la noche y los listados, y que la acreditación automática
 * no entra en un bucle.
 *
 * Requires a running Supabase instance (`supabase start`) con DATABASE_URL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeSql, getSql, withTenantContext } from '@/shared/db/client'
import {
  cleanupAll,
  createTestStaffUser,
  createTestTenant,
  ensureRoles,
  linkStaffToTenant,
} from '../helpers/tenant'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  redirect: vi.fn(() => {
    throw new Error('unexpected redirect')
  }),
}))
vi.mock('@/modules/staff/guards', () => ({ requireOperatorStaff: vi.fn() }))

import { requireOperatorStaff } from '@/modules/staff/guards'
import {
  addBookingChargeAction,
  listBookingChargesAction,
  voidBookingChargeAction,
} from '@/app/(admin)/reservas/actions'
import { getBookingCharges, sumBookingChargesByBooking } from '@/app/(admin)/reservas/queries'
import {
  countCashFlows,
  createCashFlow,
  getCashFlows,
  getDaySummary,
} from '@/modules/cashflow/cashflow.service'
import { CashFlowIdempotencyConflictError } from '@/modules/cashflow/cashflow.errors'
import {
  autoCreditIdempotencyKey,
  findAutoCreditCandidates,
} from '@/modules/bookings/booking.auto-credit'
import { depositCashFlowDescription } from '@/modules/bookings/booking-balance'
import { artTodayStr } from '@/shared/dates/art'

const PRICE = 84_000_00
const HOUR = 3600_000
const ago = (hours: number) => new Date(Date.now() - hours * HOUR).toISOString()

type Ctx = { tenantId: string; staffId: string; courtId: string }

async function setup(): Promise<Ctx> {
  const sql = getSql()
  const tenant = await createTestTenant(sql)
  const staff = await createTestStaffUser(sql)
  await linkStaffToTenant(sql, tenant.id, staff.id)
  const [court] = await sql<{ id: string }[]>`
    INSERT INTO courts (tenant_id, name, capacity, pricing, status)
    VALUES (${tenant.id}, 'Cancha CR', 14, ${sql.json({ rules: [] })}, 'online')
    RETURNING id
  `
  vi.mocked(requireOperatorStaff).mockResolvedValue({
    ok: true,
    user: { staffUserId: staff.id },
    tenant: { id: tenant.id, openingHours: {}, closesNextDay: false },
  } as never)
  return { tenantId: tenant.id, staffId: staff.id, courtId: court!.id }
}

async function seedBooking(
  c: Ctx,
  opts: { status?: 'completed' | 'confirmed'; endedHoursAgo?: number; depositPaid?: number } = {},
) {
  const endedHoursAgo = opts.endedHoursAgo ?? 1
  const endsAt = ago(endedHoursAgo)
  const startsAt = ago(endedHoursAgo + 1)
  const deposit = opts.depositPaid ?? 0
  const [row] = await getSql()<{ id: string }[]>`
    INSERT INTO bookings (
      tenant_id, court_id, date, time_start, time_end, starts_at, ends_at,
      type, status, price_snapshot, deposit_amount, deposit_status, guest_name, updated_at
    )
    VALUES (
      ${c.tenantId}, ${c.courtId}, ${startsAt.slice(0, 10)}::date, '19:00', '20:00',
      ${startsAt}::timestamptz, ${endsAt}::timestamptz,
      'spontaneous', ${opts.status ?? 'completed'}::booking_status, ${PRICE}, ${deposit},
      ${deposit > 0 ? 'paid' : 'not_required'}::deposit_status, 'Boca', ${endsAt}::timestamptz
    )
    RETURNING id
  `
  return row!.id
}

async function seedCharge(
  c: Ctx,
  bookingId: string,
  amount: number,
  opts: {
    team?: 1 | 2
    players?: number
    occurredAt?: string
    description?: string
    key?: string
  } = {},
) {
  const [row] = await getSql()<{ id: string }[]>`
    INSERT INTO cash_flows (tenant_id, type, category, amount, method, description,
                            booking_id, booking_team, booking_player_count, registered_by,
                            occurred_at, client_idempotency_key)
    VALUES (${c.tenantId}, 'income', 'booking', ${amount}, 'cash',
            ${opts.description ?? 'Cobro de turno'}, ${bookingId}, ${opts.team ?? null},
            ${opts.players ?? null}, ${c.staffId}, ${opts.occurredAt ?? new Date().toISOString()},
            ${opts.key ?? null})
    RETURNING id
  `
  return row!.id
}

const asTenant = <T>(c: Ctx, fn: Parameters<typeof withTenantContext<T>>[1]) =>
  withTenantContext(c.tenantId, fn)

beforeAll(async () => {
  await ensureRoles()
})
beforeEach(async () => {
  vi.clearAllMocks()
  await cleanupAll()
})
afterAll(async () => {
  await cleanupAll()
  await closeSql()
})

describe('cobro con cantidad de jugadores', () => {
  it('addBookingChargeAction guarda equipo y jugadores; la misma clave con otros jugadores es conflicto', async () => {
    const c = await setup()
    const bookingId = await seedBooking(c)
    const key = crypto.randomUUID()
    const res = await addBookingChargeAction({
      bookingId,
      charges: [{ amount: 12_000_00, method: 'cash', team: 1, players: 2 }],
      clientIdempotencyKey: key,
    } as never)
    expect(res.success).toBe(true)
    const rows = await getSql()<{ booking_team: number; booking_player_count: number }[]>`
      SELECT booking_team, booking_player_count FROM cash_flows WHERE booking_id = ${bookingId}
    `
    expect(rows).toEqual([{ booking_team: 1, booking_player_count: 2 }])

    const replay = await addBookingChargeAction({
      bookingId,
      charges: [{ amount: 12_000_00, method: 'cash', team: 1, players: 3 }],
      clientIdempotencyKey: key,
    } as never)
    expect(replay.success).toBe(false)
  })

  it('el reintento de un cobro ya anulado no se da por bueno ni vuelve a entrar', async () => {
    const c = await setup()
    const bookingId = await seedBooking(c)
    const key = crypto.randomUUID()
    const charge = { amount: 12_000_00, method: 'cash' as const, team: 1 as const }
    const first = await addBookingChargeAction({
      bookingId,
      charges: [charge],
      clientIdempotencyKey: key,
    } as never)
    expect(first.success).toBe(true)
    const [row] = await getSql()<{ id: string }[]>`
      SELECT id FROM cash_flows WHERE booking_id = ${bookingId} AND amount > 0
    `
    expect((await voidBookingChargeAction({ bookingId, cashFlowId: row!.id })).success).toBe(true)

    const replay = await addBookingChargeAction({
      bookingId,
      charges: [charge],
      clientIdempotencyKey: key,
    } as never)
    expect(replay.success).toBe(false)

    // Última puerta: createCashFlow con la misma clave y el mismo contenido.
    await expect(
      asTenant(c, (tx) =>
        createCashFlow(
          c.tenantId,
          c.staffId,
          {
            type: 'income',
            category: 'booking',
            amount: charge.amount,
            method: 'cash',
            description: 'Cobro de turno',
            bookingId,
            bookingTeam: 1,
            clientIdempotencyKey: `${key}-0`,
          },
          tx,
        ),
      ),
    ).rejects.toBeInstanceOf(CashFlowIdempotencyConflictError)

    const rows = await getSql()`SELECT 1 FROM cash_flows WHERE booking_id = ${bookingId}`
    expect(rows).toHaveLength(2)
  })
})

describe('esquema de la anulación', () => {
  it('rechaza un monto negativo sin anulación y una anulación que no es espejo', async () => {
    const c = await setup()
    const bookingId = await seedBooking(c)
    const original = await seedCharge(c, bookingId, 42_000_00, { team: 1 })
    const sql = getSql()
    await expect(sql`
      INSERT INTO cash_flows (tenant_id, type, category, amount, method, description, booking_id, registered_by, occurred_at)
      VALUES (${c.tenantId}, 'income', 'booking', -100, 'cash', 'x', ${bookingId}, ${c.staffId}, NOW())
    `).rejects.toThrow()
    // Monto distinto del de la original.
    await expect(sql`
      INSERT INTO cash_flows (tenant_id, type, category, amount, method, description, booking_id,
                              booking_team, reverses_cash_flow_id, registered_by, occurred_at)
      SELECT tenant_id, type, category, -100, method, 'x', booking_id, booking_team, id, ${c.staffId}, occurred_at
      FROM cash_flows WHERE id = ${original}
    `).rejects.toThrow(/cash_flow_reversal_mismatch/)
    // Equipo distinto.
    await expect(sql`
      INSERT INTO cash_flows (tenant_id, type, category, amount, method, description, booking_id,
                              booking_team, reverses_cash_flow_id, registered_by, occurred_at)
      SELECT tenant_id, type, category, -amount, method, 'x', booking_id, 2, id, ${c.staffId}, occurred_at
      FROM cash_flows WHERE id = ${original}
    `).rejects.toThrow(/cash_flow_reversal_mismatch/)
  })

  it('jugadores solo en cobros de turno; un alta con la forma vieja sigue entrando', async () => {
    const c = await setup()
    const sql = getSql()
    await expect(sql`
      INSERT INTO cash_flows (tenant_id, type, category, amount, method, description, booking_player_count, registered_by, occurred_at)
      VALUES (${c.tenantId}, 'income', 'product_sale', 100, 'cash', 'Cantina', 2, ${c.staffId}, NOW())
    `).rejects.toThrow()
    await sql`
      INSERT INTO cash_flows (tenant_id, type, category, amount, method, description, registered_by, occurred_at)
      VALUES (${c.tenantId}, 'income', 'product_sale', 100, 'cash', 'Cantina', ${c.staffId}, NOW())
    `
  })

  it('el borrado por complejo se lleva el par sin trabarse', async () => {
    const c = await setup()
    const bookingId = await seedBooking(c)
    const original = await seedCharge(c, bookingId, 10_000_00)
    expect((await voidBookingChargeAction({ bookingId, cashFlowId: original })).success).toBe(true)
    await getSql()`DELETE FROM cash_flows WHERE tenant_id = ${c.tenantId}`
    const left = await getSql()`SELECT 1 FROM cash_flows WHERE tenant_id = ${c.tenantId}`
    expect(left).toHaveLength(0)
  })
})

describe('anular un pago: todo se netea', () => {
  it('saldo, equipos, caja de la noche y listados', async () => {
    const c = await setup()
    const bookingId = await seedBooking(c)
    const team1 = await seedCharge(c, bookingId, 42_000_00, { team: 1 })
    await seedCharge(c, bookingId, 6_000_00, { players: 1 })

    const res = await voidBookingChargeAction({ bookingId, cashFlowId: team1 })
    expect(res).toEqual({ success: true, amount: 42_000_00 })

    await asTenant(c, async (tx) => {
      const charges = await getBookingCharges(c.tenantId, bookingId, tx)
      expect(charges.chargesTotal).toBe(6_000_00)
      expect(charges.charges.map((r) => r.amount)).toEqual([6_000_00])
      expect(charges.charges[0]?.bookingPlayerCount).toBe(1)

      const sums = await sumBookingChargesByBooking(c.tenantId, [bookingId], tx)
      expect(sums.get(bookingId)).toMatchObject({ total: 6_000_00, team1: 0, team2: 0 })

      const today = artTodayStr()
      const summary = await getDaySummary(c.tenantId, today, 0, tx)
      expect(summary.collected).toBe(6_000_00)
      expect(summary.collectedByMethod.cash).toBe(6_000_00)

      const list = await getCashFlows(c.tenantId, today, 0, tx)
      expect(list).toHaveLength(2)
      expect(list.every((r) => r.amount > 0)).toBe(true)
      expect(list.find((r) => r.id === team1)?.voidedAt).toBeInstanceOf(Date)
      expect(await countCashFlows(c.tenantId, today, 0, tx)).toBe(2)
    })

    const audit = await getSql()<{ action: string }[]>`
      SELECT action FROM audit_logs WHERE tenant_id = ${c.tenantId} AND action = 'booking.charge_voided'
    `
    expect(audit).toHaveLength(1)
  })

  it('anular dos veces (seguido o a la vez) deja una sola anulación y responde bien las dos', async () => {
    const c = await setup()
    const bookingId = await seedBooking(c)
    const charge = await seedCharge(c, bookingId, 20_000_00)
    const [a, b] = await Promise.all([
      voidBookingChargeAction({ bookingId, cashFlowId: charge }),
      voidBookingChargeAction({ bookingId, cashFlowId: charge }),
    ])
    expect(a.success).toBe(true)
    expect(b.success).toBe(true)
    expect((await voidBookingChargeAction({ bookingId, cashFlowId: charge })).success).toBe(true)
    const reversals = await getSql()`
      SELECT 1 FROM cash_flows WHERE reverses_cash_flow_id = ${charge}
    `
    expect(reversals).toHaveLength(1)
  })
})

describe('anular un pago: lo que no se anula', () => {
  it('un pago de otra noche', async () => {
    const c = await setup()
    const bookingId = await seedBooking(c, { endedHoursAgo: 30 })
    const charge = await seedCharge(c, bookingId, 10_000_00, { occurredAt: ago(30) })
    const res = await voidBookingChargeAction({ bookingId, cashFlowId: charge })
    expect(res).toEqual({ success: false, error: 'Solo se pueden anular los pagos de esta noche.' })
  })

  it('la seña', async () => {
    const c = await setup()
    const bookingId = await seedBooking(c, { depositPaid: 25_000_00 })
    const deposit = await seedCharge(c, bookingId, 25_000_00, {
      description: depositCashFlowDescription(bookingId),
    })
    const res = await voidBookingChargeAction({ bookingId, cashFlowId: deposit })
    expect(res.success).toBe(false)
  })

  it('un turno con No pagó', async () => {
    const c = await setup()
    const bookingId = await seedBooking(c)
    const charge = await seedCharge(c, bookingId, 10_000_00)
    await getSql()`
      INSERT INTO booking_write_offs (tenant_id, booking_id, amount, written_off_by)
      VALUES (${c.tenantId}, ${bookingId}, ${PRICE - 10_000_00}, ${c.staffId})
    `
    const res = await voidBookingChargeAction({ bookingId, cashFlowId: charge })
    expect(res).toEqual({
      success: false,
      error: 'Este turno se cerró con No pagó. Sus pagos no se anulan desde acá.',
    })
  })

  it('un turno que ya se acreditó solo, y el cron no lo vuelve a buscar', async () => {
    const c = await setup()
    const bookingId = await seedBooking(c, { endedHoursAgo: 30 })
    // Acreditado solo (fila con la clave fija) y después un cobro de esta noche.
    await seedCharge(c, bookingId, 50_000_00, {
      occurredAt: ago(5),
      key: autoCreditIdempotencyKey(bookingId),
    })
    const tonight = await seedCharge(c, bookingId, 34_000_00)
    const res = await voidBookingChargeAction({ bookingId, cashFlowId: tonight })
    expect(res.success).toBe(false)

    // Aunque el saldo se reabriera por cualquier otro camino, no es candidato.
    await getSql()`DELETE FROM cash_flows WHERE id = ${tonight}`
    const candidates = await withTenantContext(c.tenantId, (tx) => findAutoCreditCandidates(tx))
    expect(candidates.map((r) => r.bookingId)).not.toContain(bookingId)
  })

  it('un turno saldado', async () => {
    const c = await setup()
    const bookingId = await seedBooking(c)
    const charge = await seedCharge(c, bookingId, 10_000_00)
    const [s] = await getSql()<{ id: string }[]>`
      INSERT INTO booking_settlements (tenant_id, kind, payment_origin, amount, created_by_staff)
      VALUES (${c.tenantId}, 'bookings', 'already_settled', 0, ${c.staffId})
      RETURNING id
    `
    await getSql().begin(async (tx) => {
      await tx`SELECT set_config('app.booking_settlement', 'on', true)`
      await tx`UPDATE bookings SET settlement_id = ${s!.id} WHERE id = ${bookingId}`
    })
    const res = await voidBookingChargeAction({ bookingId, cashFlowId: charge })
    expect(res).toEqual({
      success: false,
      error: 'Este turno ya está saldado. Sus pagos no se anulan desde acá.',
    })
  })
})

describe('aislamiento', () => {
  it('otro complejo no ve ni anula los pagos de este', async () => {
    const a = await setup()
    const bookingId = await seedBooking(a)
    const charge = await seedCharge(a, bookingId, 10_000_00)
    await setup() // el guard queda apuntando al complejo B
    expect((await voidBookingChargeAction({ bookingId, cashFlowId: charge })).success).toBe(false)
    expect((await listBookingChargesAction({ bookingId })).success).toBe(false)
    const reversals =
      await getSql()`SELECT 1 FROM cash_flows WHERE reverses_cash_flow_id = ${charge}`
    expect(reversals).toHaveLength(0)
  })
})

describe('historial del turno', () => {
  it('lista los pagos vivos con equipo y jugadores, y cuáles se pueden anular', async () => {
    const c = await setup()
    const bookingId = await seedBooking(c)
    const team1 = await seedCharge(c, bookingId, 42_000_00, { team: 1 })
    const players = await seedCharge(c, bookingId, 12_000_00, { players: 2, team: 2 })
    const old = await seedCharge(c, bookingId, 6_000_00, { occurredAt: ago(30) })
    const voided = await seedCharge(c, bookingId, 1_000_00)
    await voidBookingChargeAction({ bookingId, cashFlowId: voided })

    const res = await listBookingChargesAction({ bookingId })
    if (!res.success) throw new Error(res.error)
    const byId = new Map(res.charges.map((e) => [e.id, e]))
    expect(byId.has(voided)).toBe(false)
    expect(byId.get(team1)).toMatchObject({ team: 1, players: null, voidable: true })
    expect(byId.get(players)).toMatchObject({ team: 2, players: 2, voidable: true })
    expect(byId.get(old)?.voidable).toBe(false)
  })
})
