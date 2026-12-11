import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { sql as dsql } from 'drizzle-orm'
import { closeSql, getSql, getWorkerSql, withTenantContext, type DbTx } from '@/shared/db/client'
import {
  cleanupAll,
  createTestPlayer,
  createTestStaffUser,
  createTestTenant,
  ensureRoles,
  linkPlayerToTenant,
  linkStaffToTenant,
} from '../helpers/tenant'
import { getOrCreatePlanId, insertCourt } from '../helpers/factories'

// Dos puestos sobre el mismo turno en el mismo instante. En cada caso, la "otra
// mitad" corre con la fila ya tomada y SIN commitear; la operación probada
// arranca, se frena en el lock y recién ahí la primera commitea. Lo que decida
// con datos leídos antes de esperar el lock queda a la vista. Exige Postgres.
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  redirect: vi.fn(() => {
    throw new Error('unexpected redirect')
  }),
}))
vi.mock('@/modules/staff/guards', () => ({ requireOperatorStaff: vi.fn() }))

import { revalidatePath } from 'next/cache'
import { requireOperatorStaff } from '@/modules/staff/guards'
import {
  addBookingChargeAction,
  createMultiDateEventAction,
  settleBookingsBatchAction,
} from '@/app/(admin)/reservas/actions'
import { createAbonadoAction, settleAbonadoPeriodAction } from '@/app/(admin)/abonados/actions'
import { chargeDebtAction } from '@/app/(admin)/caja/deudas/actions'
import {
  cancelAbonado,
  createAbonado,
  updateAbonadoAgreement,
} from '@/modules/abonados/abonado.service'
import { updateAbonado } from '@/modules/abonados/abonado.update'
import { linkContactToPlayer } from '@/modules/relationships/contact-link.service'
import { runRollingSlotGeneration } from '@/shared/jobs/workers/generate-abonado-slots.worker'
import type { CreateAbonadoInput } from '@/modules/abonados/abonado.types'
import { cancelByAdmin, handleNoShow } from '@/modules/bookings/booking.cancellation'
import { createMultiDateEventBookings } from '@/modules/bookings/booking.service'
import { chargeConflictMessage } from '@/modules/cashflow/cashflow.service'
import { writeOffBooking } from '@/modules/bookings/booking.write-off'
import {
  assignSettlementCoverageForAbonado,
  lockAbonadoForCoverage,
  settleAbonadoPeriod,
  settleBookingsBatch,
  voidSettlement,
} from '@/modules/settlements/settlement.service'
import { addDays, artTodayStr } from '@/shared/dates/art'
import { logger } from '@/shared/lib/logger'

const PRICE = 100_00

async function setupTenant() {
  const sql = getSql()
  const tenant = await createTestTenant(sql)
  const player = await createTestPlayer(sql)
  const staff = await createTestStaffUser(sql)
  await linkStaffToTenant(sql, tenant.id, staff.id, 'admin')
  await linkPlayerToTenant(sql, tenant.id, player.id)
  const planId = await getOrCreatePlanId(sql)
  await sql`
    INSERT INTO tenant_subscriptions (
      tenant_id, plan_id, billing_cycle, status, current_period_start, current_period_end
    )
    VALUES (
      ${tenant.id}, ${planId}, 'monthly'::billing_cycle, 'active'::subscription_status,
      NOW() - INTERVAL '1 day', NOW() + INTERVAL '90 days'
    )
  `
  await sql`UPDATE tenants SET status = 'active'::tenant_status WHERE id = ${tenant.id}`
  const courtId = await insertCourt(sql, tenant.id)
  await sql`
    UPDATE courts
    SET pricing = ${sql.json({
      rules: [
        {
          days: ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
          from: '08:00',
          to: '23:00',
          price: PRICE,
        },
      ],
    })}
    WHERE id = ${courtId}
  `
  vi.mocked(requireOperatorStaff).mockResolvedValue({
    ok: true,
    user: { staffUserId: staff.id },
    tenant: { id: tenant.id },
  } as never)
  return { sql, tenantId: tenant.id, staffId: staff.id, playerId: player.id, courtId }
}

/** Un turno ya jugado (2020) o todavía confirmado, sin nada cobrado. */
async function setupBooking(status: 'confirmed' | 'completed' = 'completed') {
  const base = await setupTenant()
  const [booking] = await base.sql<{ id: string }[]>`
    INSERT INTO bookings (
      tenant_id, court_id, player_id, date, time_start, time_end, starts_at, ends_at,
      price_snapshot, deposit_amount, deposit_status, payment_method, status
    )
    VALUES (
      ${base.tenantId}, ${base.courtId}, ${base.playerId}, ${'2020-01-01'}::date,
      ${'10:00'}::time, ${'11:00'}::time,
      ${'2020-01-01 10:00:00-03'}::timestamptz, ${'2020-01-01 11:00:00-03'}::timestamptz,
      ${PRICE}, 0, 'not_required', NULL, ${status}
    )
    RETURNING id
  `
  return { ...base, bookingId: booking!.id }
}

/** Un turno fijo por pack, sin saldar, con sus próximas fechas ya generadas. */
async function setupAbonado() {
  const base = await setupTenant()
  const startsOn = addDays(artTodayStr(), 2)
  const { abonado } = await withTenantContext(base.tenantId, (tx) =>
    createAbonado(
      base.tenantId,
      base.staffId,
      {
        courtId: base.courtId,
        contactName: 'Equipo de prueba',
        dayOfWeek: new Date(`${startsOn}T12:00:00Z`).getUTCDay(),
        timeStart: '11:00',
        timeEnd: '12:00',
        pricePerSession: PRICE,
        billingMode: 'pack',
        agreedAmount: PRICE,
        startsOn,
      },
      tx,
    ),
  )
  const dates = await base.sql<{ id: string }[]>`
    SELECT id FROM bookings WHERE abonado_id = ${abonado.id} ORDER BY starts_at, id
  `
  return { ...base, abonadoId: abonado.id, first: dates[0]!.id, second: dates[1]!.id }
}

/**
 * Deja `work` hecho dentro de una tx que no commitea hasta `commit()`. Lo que se
 * le pase a `commit` corre en esa misma tx, justo antes de commitear.
 */
async function holdUncommitted(tenantId: string, work: (tx: DbTx) => Promise<unknown>) {
  let release!: (lastStep?: (tx: DbTx) => Promise<unknown>) => void
  const gate = new Promise<((tx: DbTx) => Promise<unknown>) | undefined>((r) => (release = r))
  let ready!: () => void
  const done = new Promise<void>((r) => (ready = r))
  const tx = withTenantContext(tenantId, async (t) => {
    await work(t)
    ready()
    const lastStep = await gate
    await lastStep?.(t)
  })
  await Promise.race([done, tx])
  return {
    commit: async (lastStep?: (tx: DbTx) => Promise<unknown>) => {
      release(lastStep)
      await tx
    },
  }
}

/**
 * Corre `contender` mientras `holder` sigue sin commitear, espera a verlo frenado
 * en un lock (si nunca se frena, la carrera no se armó y el test falla) y recién
 * ahí commitea.
 */
async function race<T>(
  holder: { commit: () => Promise<void> },
  contender: () => Promise<T>,
): Promise<PromiseSettledResult<T>> {
  const settled = Promise.allSettled([contender()])
  let blocked = false
  for (let i = 0; i < 200 && !blocked; i++) {
    const [w] = await getSql()<{ n: number }[]>`
      SELECT COUNT(*)::int AS n FROM pg_stat_activity
      WHERE wait_event_type = 'Lock' AND datname = current_database() AND pid <> pg_backend_pid()
    `
    blocked = w!.n > 0
    if (!blocked) await new Promise((r) => setTimeout(r, 25))
  }
  await holder.commit()
  const [result] = await settled
  expect(blocked).toBe(true)
  return result
}

/** El cobro de otro puesto: toma el turno y registra la línea, como las actions. */
async function chargeInFlight(
  tenantId: string,
  staffId: string,
  bookingId: string,
  key: string | null = null,
) {
  return holdUncommitted(tenantId, async (tx) => {
    await tx.execute(dsql`SELECT id FROM bookings WHERE id = ${bookingId} FOR UPDATE`)
    await tx.execute(dsql`
      INSERT INTO cash_flows (tenant_id, type, category, amount, method, description,
        booking_id, registered_by, occurred_at, client_idempotency_key)
      VALUES (${tenantId}, 'income', 'booking', ${PRICE}, 'cash', 'Cobro de turno',
        ${bookingId}, ${staffId}, NOW(), ${key})
    `)
  })
}

/** Plata anotada en Caja para el complejo, venga de un turno o de un saldado. */
async function cajaTotal(tenantId: string): Promise<number> {
  const [r] = await getSql()<{ total: number }[]>`
    SELECT COALESCE(SUM(amount), 0)::int AS total FROM cash_flows WHERE tenant_id = ${tenantId}
  `
  return r!.total
}

async function settlementOf(bookingId: string): Promise<string | null> {
  const [r] = await getSql()<
    { settlement_id: string | null }[]
  >`SELECT settlement_id FROM bookings WHERE id = ${bookingId}`
  return r!.settlement_id
}

const byCaja = () => ({
  paymentOrigin: 'caja' as const,
  amount: PRICE,
  charges: [{ amount: PRICE, method: 'cash' as const }],
  clientIdempotencyKey: randomUUID(),
})

/** Corre `resend` con el primer pedido sin commitear o ya commiteado. */
async function resendAt<T>(
  moment: 'en vuelo' | 'ya commiteado',
  first: { commit: () => Promise<void> },
  resend: () => Promise<T>,
): Promise<T> {
  if (moment === 'en vuelo') return value(await race(first, resend))
  await first.commit()
  return resend()
}

function refreshed(): string[] {
  return vi.mocked(revalidatePath).mock.calls.map(([path]) => path)
}

function rejection(result: PromiseSettledResult<unknown>): string {
  expect(result.status).toBe('rejected')
  return result.status === 'rejected' ? (result.reason as Error).message : ''
}

function value<T>(result: PromiseSettledResult<T>): T {
  if (result.status === 'rejected') throw result.reason
  return result.value
}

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

describe('cobrar una deuda mientras otro puesto cierra el turno', () => {
  const debtCharge = (bookingId: string, clientIdempotencyKey: string = randomUUID()) =>
    chargeDebtAction({
      bookingId,
      charges: [{ amount: PRICE, method: 'cash' }],
      clientIdempotencyKey,
    })

  it('"ya estaba saldado" en vuelo → rechaza y no carga plata', async () => {
    const { tenantId, staffId, bookingId } = await setupBooking()
    const settle = await holdUncommitted(tenantId, (tx) =>
      settleBookingsBatch(
        tenantId,
        staffId,
        { bookingIds: [bookingId], paymentOrigin: 'already_settled', amount: 0 },
        tx,
      ),
    )

    const res = value(await race(settle, () => debtCharge(bookingId)))

    expect(res).toEqual({ success: false, error: 'Esta reserva ya no tiene saldo pendiente.' })
    expect(await cajaTotal(tenantId)).toBe(0)
  })

  it('saldado cobrado por Caja en vuelo → la plata queda una sola vez', async () => {
    const { tenantId, staffId, bookingId } = await setupBooking()
    const settle = await holdUncommitted(tenantId, (tx) =>
      settleBookingsBatch(
        tenantId,
        staffId,
        {
          bookingIds: [bookingId],
          paymentOrigin: 'caja',
          amount: PRICE,
          charges: [{ amount: PRICE, method: 'cash' }],
          clientIdempotencyKey: randomUUID(),
        },
        tx,
      ),
    )

    const res = value(await race(settle, () => debtCharge(bookingId)))

    expect(res.success).toBe(false)
    expect(await cajaTotal(tenantId)).toBe(PRICE)
  })

  it('"No vino" en vuelo → rechaza: un ausente no se cobra como deuda', async () => {
    const { tenantId, staffId, bookingId } = await setupBooking()
    const noShow = await holdUncommitted(tenantId, (tx) => handleNoShow(bookingId, staffId, tx))

    const res = value(await race(noShow, () => debtCharge(bookingId)))

    expect(res.success).toBe(false)
    if (!res.success) expect(res.error).toMatch(/cambió de estado/)
    expect(await cajaTotal(tenantId)).toBe(0)
  })

  it('el reenvío que llega con el primer cobro sin commitear lo reconoce', async () => {
    const { tenantId, staffId, bookingId } = await setupBooking()
    const key = randomUUID()
    const first = await chargeInFlight(tenantId, staffId, bookingId, `${key}-0`)

    const res = value(await race(first, () => debtCharge(bookingId, key)))

    expect(res).toEqual({ success: true })
    expect(await cajaTotal(tenantId)).toBe(PRICE)
  })
})

describe('agregar un cobro mientras otro puesto cancela', () => {
  it('rechaza: un turno recién cancelado no se cobra', async () => {
    const { tenantId, staffId, bookingId } = await setupBooking('confirmed')
    const cancel = await holdUncommitted(tenantId, (tx) =>
      cancelByAdmin(bookingId, staffId, 'rain', 'complejo', tx),
    )

    const res = value(
      await race(cancel, () =>
        addBookingChargeAction({
          bookingId,
          charges: [{ amount: PRICE, method: 'cash' }],
          clientIdempotencyKey: randomUUID(),
        }),
      ),
    )

    expect(res).toEqual({ success: false, error: 'No se puede cobrar una reserva en este estado.' })
    expect(await cajaTotal(tenantId)).toBe(0)
  })
})

// La respuesta de saldar se perdió y se vuelve a tocar el botón: el servidor
// contesta que ya está hecho, y esa respuesta tiene que traer la pantalla al día.
describe('reintentar un saldado cuya respuesta se perdió', () => {
  it('"Marcar como saldado": rechaza y refresca Hoy, Grilla y la reserva', async () => {
    const { bookingId } = await setupBooking()
    const input = { bookingIds: [bookingId], paymentOrigin: 'already_settled', amount: 0 }
    expect((await settleBookingsBatchAction(input)).success).toBe(true)
    vi.mocked(revalidatePath).mockClear()

    const retry = await settleBookingsBatchAction(input)

    expect(retry).toEqual({
      success: false,
      error: 'Alguno de los turnos seleccionados ya estaba saldado.',
    })
    expect(refreshed()).toEqual(
      expect.arrayContaining(['/dashboard', '/grilla', `/reservas/${bookingId}`]),
    )
  })

  it('saldar el mes de un fijo: rechaza y refresca Turnos fijos', async () => {
    const { abonadoId, first, sql } = await setupAbonado()
    const [b] = await sql<{ month: string }[]>`
      SELECT to_char(date, 'YYYY-MM') AS month FROM bookings WHERE id = ${first}
    `
    const input = {
      abonadoId,
      kind: 'monthly',
      month: b!.month,
      paymentOrigin: 'already_settled',
      amount: 0,
    }
    expect((await settleAbonadoPeriodAction(input)).success).toBe(true)
    vi.mocked(revalidatePath).mockClear()

    const retry = await settleAbonadoPeriodAction(input)

    expect(retry.success).toBe(false)
    expect(refreshed()).toContain('/abonados')
  })
})

describe('saldar mientras otro puesto cobra o resigna el turno', () => {
  it('cobrar junto por Caja con el cobro en vuelo → la plata queda una sola vez', async () => {
    const { tenantId, staffId, bookingId } = await setupBooking()
    const charge = await chargeInFlight(tenantId, staffId, bookingId)

    const result = await race(charge, () =>
      withTenantContext(tenantId, (tx) =>
        settleBookingsBatch(
          tenantId,
          staffId,
          {
            bookingIds: [bookingId],
            paymentOrigin: 'caja',
            amount: PRICE,
            charges: [{ amount: PRICE, method: 'cash' }],
            clientIdempotencyKey: randomUUID(),
          },
          tx,
        ),
      ),
    )

    expect(rejection(result)).toMatch(/ya está pago/)
    expect(await cajaTotal(tenantId)).toBe(PRICE)
    expect(await settlementOf(bookingId)).toBeNull()
  })

  it('"No pagó" en vuelo → no se salda encima de lo resignado', async () => {
    const { tenantId, staffId, bookingId } = await setupBooking()
    const writeOff = await holdUncommitted(tenantId, (tx) =>
      writeOffBooking(tenantId, staffId, bookingId, PRICE, tx),
    )

    const result = await race(writeOff, () =>
      withTenantContext(tenantId, (tx) =>
        settleBookingsBatch(
          tenantId,
          staffId,
          { bookingIds: [bookingId], paymentOrigin: 'already_settled', amount: 0 },
          tx,
        ),
      ),
    )

    expect(rejection(result)).toMatch(/No pagó/)
    expect(await settlementOf(bookingId)).toBeNull()
  })

  it('pack nuevo con un cobro en vuelo → el crédito va a la fecha siguiente', async () => {
    const { tenantId, staffId, abonadoId, first, second } = await setupAbonado()
    const charge = await chargeInFlight(tenantId, staffId, first)

    const outcome = value(
      await race(charge, () =>
        withTenantContext(tenantId, (tx) =>
          settleAbonadoPeriod(
            tenantId,
            staffId,
            {
              abonadoId,
              kind: 'pack',
              creditsTotal: 1,
              paymentOrigin: 'already_settled',
              amount: 0,
            },
            tx,
          ),
        ),
      ),
    )

    expect(outcome.coveredBookingIds).toEqual([second])
    expect(await settlementOf(first)).toBeNull()
  })

  it('cobertura automática con un cobro en vuelo → no gasta el crédito en el cobrado', async () => {
    const { sql, tenantId, staffId, courtId, abonadoId, first, second } = await setupAbonado()
    await sql`
      INSERT INTO booking_settlements (
        tenant_id, abonado_id, court_id, kind, payment_origin, amount, credits_total,
        created_by_staff
      )
      VALUES (${tenantId}, ${abonadoId}, ${courtId}, 'pack', 'already_settled', 0, 1, ${staffId})
    `
    const charge = await chargeInFlight(tenantId, staffId, first)

    const assigned = value(
      await race(charge, () =>
        withTenantContext(tenantId, (tx) =>
          assignSettlementCoverageForAbonado(tenantId, abonadoId, tx),
        ),
      ),
    )

    expect(assigned).toEqual([second])
    expect(await settlementOf(first)).toBeNull()
  })
})

// La respuesta tarda y el botón se vuelve a tocar con el primer pedido todavía
// sin commitear: la plata queda una vez y la respuesta tiene que ser la del éxito.
describe('reenviar un cobro con el primer pedido todavía en vuelo', () => {
  const charge = (bookingId: string, amount: number, clientIdempotencyKey: string) =>
    addBookingChargeAction({
      bookingId,
      charges: [{ amount, method: 'cash' }],
      clientIdempotencyKey,
    })

  it('"Agregar cobro" lo reconoce por su clave', async () => {
    const { tenantId, staffId, bookingId } = await setupBooking('confirmed')
    const key = randomUUID()
    const first = await chargeInFlight(tenantId, staffId, bookingId, `${key}-0`)

    const res = value(await race(first, () => charge(bookingId, PRICE, key)))

    expect(res.success).toBe(true)
    expect(await cajaTotal(tenantId)).toBe(PRICE)
    expect(refreshed()).toContain('/caja/cuentas')
  })

  it('"Agregar cobro" con otro monto bajo la misma clave nombra lo ya registrado', async () => {
    const { tenantId, staffId, bookingId } = await setupBooking('confirmed')
    const key = randomUUID()
    const first = await chargeInFlight(tenantId, staffId, bookingId, `${key}-0`)

    const res = value(await race(first, () => charge(bookingId, PRICE / 2, key)))

    expect(res.success).toBe(false)
    if (!res.success) expect(res.error).toMatch(/ya se había registrado por/)
    expect(await cajaTotal(tenantId)).toBe(PRICE)
  })

  it('cobrar junto por Caja devuelve el mismo saldado', async () => {
    const { tenantId, staffId, bookingId } = await setupBooking()
    const input = { bookingIds: [bookingId], ...byCaja() }
    let firstId = ''
    const first = await holdUncommitted(tenantId, async (tx) => {
      firstId = (await settleBookingsBatch(tenantId, staffId, input, tx)).settlement.id
    })

    const res = value(await race(first, () => settleBookingsBatchAction(input)))

    expect(res).toMatchObject({
      success: true,
      settlement: { id: firstId },
      coveredBookingIds: [bookingId],
    })
    expect(await cajaTotal(tenantId)).toBe(PRICE)
    expect(refreshed()).toContain('/grilla')
  })

  it.each(['en vuelo', 'ya commiteado'] as const)(
    'cobrar junto por Caja OTRO turno bajo la misma clave (%s) nombra lo ya registrado',
    async (moment) => {
      const { sql, tenantId, staffId, bookingId } = await setupBooking()
      const [other] = await sql<{ id: string }[]>`
        INSERT INTO bookings (
          tenant_id, court_id, player_id, date, time_start, time_end, starts_at, ends_at,
          price_snapshot, deposit_amount, deposit_status, payment_method, status
        )
        SELECT tenant_id, court_id, player_id, date + 1, time_start, time_end,
               starts_at + INTERVAL '1 day', ends_at + INTERVAL '1 day',
               price_snapshot, deposit_amount, deposit_status, payment_method, status
        FROM bookings WHERE id = ${bookingId}
        RETURNING id
      `
      const input = { bookingIds: [bookingId], ...byCaja() }
      const first = await holdUncommitted(tenantId, async (tx) => {
        await settleBookingsBatch(tenantId, staffId, input, tx)
      })
      const resend = () => settleBookingsBatchAction({ ...input, bookingIds: [other!.id] })

      let res
      if (moment === 'en vuelo') {
        res = value(await race(first, resend))
      } else {
        await first.commit()
        res = await resend()
      }

      expect(res).toEqual({ success: false, error: chargeConflictMessage(PRICE) })
      expect(await settlementOf(other!.id)).toBeNull()
      expect(await cajaTotal(tenantId)).toBe(PRICE)
      expect(refreshed()).toContain('/grilla')
    },
  )

  const eventByCaja = (courtId: string) => ({
    courtId,
    dates: [addDays(artTodayStr(), 2), addDays(artTodayStr(), 3)],
    timeStart: '15:00',
    timeEnd: '16:00',
    guestName: 'Evento de prueba',
    totalAmount: PRICE,
    paymentMode: 'caja' as const,
    charges: [{ amount: PRICE, method: 'cash' as const }],
    clientIdempotencyKey: randomUUID(),
  })

  async function eventInFlight(
    tenantId: string,
    staffUserId: string,
    input: ReturnType<typeof eventByCaja>,
  ) {
    let created = { settlementId: null as string | null, bookingIds: [] as string[] }
    const holder = await holdUncommitted(tenantId, async (tx) => {
      const out = await createMultiDateEventBookings(tenantId, { ...input, staffUserId }, tx)
      created = { settlementId: out.settlementId, bookingIds: out.bookings.map((b) => b.id) }
    })
    return { holder, created }
  }

  async function eventRows(tenantId: string) {
    const [r] = await getSql()<{ bookings: number; settlements: number }[]>`
      SELECT
        (SELECT COUNT(*) FROM bookings WHERE tenant_id = ${tenantId})::int AS bookings,
        (SELECT COUNT(*) FROM booking_settlements WHERE tenant_id = ${tenantId})::int AS settlements
    `
    return r!
  }

  it('evento de varias fechas cobrado por Caja devuelve el mismo evento', async () => {
    const { tenantId, staffId, courtId } = await setupTenant()
    const input = eventByCaja(courtId)
    const { holder, created } = await eventInFlight(tenantId, staffId, input)

    const res = value(await race(holder, () => createMultiDateEventAction(input)))

    expect(res).toMatchObject({ success: true, settlementId: created.settlementId })
    if (res.success) expect(res.bookings.map((b) => b.id)).toEqual(created.bookingIds)
    expect(await eventRows(tenantId)).toEqual({ bookings: 2, settlements: 1 })
    expect(await cajaTotal(tenantId)).toBe(PRICE)
    expect(refreshed()).toContain('/grilla')
  })

  it.each(['en vuelo', 'ya commiteado'] as const)(
    'evento de varias fechas con otro monto bajo la misma clave (%s) nombra lo ya registrado',
    async (moment) => {
      const { tenantId, staffId, courtId } = await setupTenant()
      const input = eventByCaja(courtId)
      const other = {
        ...input,
        totalAmount: PRICE / 2,
        charges: [{ amount: PRICE / 2, method: 'cash' as const }],
      }
      const { holder } = await eventInFlight(tenantId, staffId, input)

      let res
      if (moment === 'en vuelo') {
        res = value(await race(holder, () => createMultiDateEventAction(other)))
      } else {
        await holder.commit()
        res = await createMultiDateEventAction(other)
      }

      expect(res.success).toBe(false)
      if (!res.success) expect(res.error).toMatch(/ya se había registrado por/)
      expect(await eventRows(tenantId)).toEqual({ bookings: 2, settlements: 1 })
      expect(await cajaTotal(tenantId)).toBe(PRICE)
      expect(refreshed()).toContain('/grilla')
    },
  )

  it('evento de varias fechas reenviado con otra fecha no responde éxito', async () => {
    const { tenantId, staffId, courtId } = await setupTenant()
    const input = eventByCaja(courtId)
    const { holder } = await eventInFlight(tenantId, staffId, input)
    const other = { ...input, dates: [...input.dates, addDays(artTodayStr(), 4)] }

    const res = value(await race(holder, () => createMultiDateEventAction(other)))

    expect(res.success).toBe(false)
    if (!res.success) expect(res.error).toMatch(/ya se había registrado por/)
    expect(await eventRows(tenantId)).toEqual({ bookings: 2, settlements: 1 })
    expect(await cajaTotal(tenantId)).toBe(PRICE)
  })

  it.each([
    ['otra cancha', 'en vuelo'],
    ['otra cancha', 'ya commiteado'],
    ['otra hora', 'en vuelo'],
    ['otra hora', 'ya commiteado'],
  ] as const)(
    'evento de varias fechas reenviado en %s bajo la misma clave (%s) nombra lo ya registrado',
    async (change, moment) => {
      const { sql, tenantId, staffId, courtId } = await setupTenant()
      const secondCourtId = await insertCourt(sql, tenantId)
      await sql`
        UPDATE courts SET pricing = (SELECT pricing FROM courts WHERE id = ${courtId})
        WHERE id = ${secondCourtId}
      `
      const input = eventByCaja(courtId)
      const other =
        change === 'otra cancha'
          ? { ...input, courtId: secondCourtId }
          : { ...input, timeStart: '17:00', timeEnd: '18:00' }
      const { holder } = await eventInFlight(tenantId, staffId, input)
      const resend = () => createMultiDateEventAction(other)

      let res
      if (moment === 'en vuelo') {
        res = value(await race(holder, resend))
      } else {
        await holder.commit()
        res = await resend()
      }

      expect(res).toEqual({ success: false, error: chargeConflictMessage(PRICE) })
      expect(await eventRows(tenantId)).toEqual({ bookings: 2, settlements: 1 })
      expect(await cajaTotal(tenantId)).toBe(PRICE)
      expect(refreshed()).toContain('/grilla')
    },
  )

  const half = { amount: PRICE / 2, method: 'cash' as const }

  it.each([
    ['con una de menos', [half, half], [half]],
    ['con una de más', [half], [half, half]],
    ['juntadas en una', [half, half], [{ amount: PRICE, method: 'cash' as const }]],
  ])(
    'evento de varias fechas reenviado con las líneas %s nombra el total registrado',
    async (_label, sent, resent) => {
      const { tenantId, courtId } = await setupTenant()
      const total = (lines: (typeof half)[]) => lines.reduce((acc, l) => acc + l.amount, 0)
      const input = { ...eventByCaja(courtId), totalAmount: total(sent), charges: sent }
      expect((await createMultiDateEventAction(input)).success).toBe(true)

      const res = await createMultiDateEventAction({
        ...input,
        totalAmount: total(resent),
        charges: resent,
      })

      expect(res).toEqual({ success: false, error: chargeConflictMessage(total(sent)) })
      expect(await eventRows(tenantId)).toEqual({ bookings: 2, settlements: 1 })
      expect(await cajaTotal(tenantId)).toBe(total(sent))
    },
  )

  it.each(['pack', 'monthly'] as const)(
    'saldar un turno fijo por Caja (%s) devuelve el mismo saldado',
    async (kind) => {
      const { sql, tenantId, staffId, abonadoId, first } = await setupAbonado()
      const [b] = await sql<{ month: string }[]>`
        SELECT to_char(date, 'YYYY-MM') AS month FROM bookings WHERE id = ${first}
      `
      const input = {
        abonadoId,
        kind,
        ...(kind === 'pack' ? { creditsTotal: 1 } : { month: b!.month }),
        ...byCaja(),
      }
      let firstId = ''
      const holder = await holdUncommitted(tenantId, async (tx) => {
        firstId = (await settleAbonadoPeriod(tenantId, staffId, input, tx)).settlement.id
      })

      const res = value(await race(holder, () => settleAbonadoPeriodAction(input)))

      expect(res).toMatchObject({ success: true, settlement: { id: firstId } })
      expect(await cajaTotal(tenantId)).toBe(PRICE)
      const [n] = await sql<{ n: number }[]>`
        SELECT COUNT(*)::int AS n FROM booking_settlements WHERE tenant_id = ${tenantId}
      `
      expect(n!.n).toBe(1)
      expect(refreshed()).toContain('/abonados')
    },
  )
})

describe('cambiar el acuerdo de un turno fijo mientras otro puesto cobra una fecha', () => {
  it('pasar a "por mes" no le pisa el precio al turno que se está cobrando', async () => {
    const { sql, tenantId, staffId, abonadoId, first, second } = await setupAbonado()
    const charge = await chargeInFlight(tenantId, staffId, first)

    const { updatedBookings } = value(
      await race(charge, () =>
        withTenantContext(tenantId, (tx) =>
          updateAbonadoAgreement(
            tenantId,
            staffId,
            { abonadoId, billingMode: 'monthly', pricePerSession: PRICE, agreedAmount: PRICE },
            tx,
          ),
        ),
      ),
    )

    const rows = await sql<{ id: string; price_snapshot: number }[]>`
      SELECT id, price_snapshot FROM bookings WHERE abonado_id = ${abonadoId}
    `
    const price = new Map(rows.map((r) => [r.id, r.price_snapshot]))
    expect(price.get(first)).toBe(PRICE)
    expect(price.get(second)).toBe(0)
    expect(updatedBookings).toBe(rows.length - 1)
  })
})

describe('dar de baja un turno fijo mientras otro puesto trabaja sobre él', () => {
  const cancel = (tenantId: string, abonadoId: string, staffId: string) =>
    withTenantContext(tenantId, (tx) =>
      cancelAbonado(tenantId, abonadoId, artTodayStr(), staffId, tx),
    )

  it('con un cobro en vuelo → se da de baja y la fecha cobrada queda', async () => {
    const { sql, tenantId, staffId, abonadoId, first } = await setupAbonado()
    const [b] = await sql<
      { date: string }[]
    >`SELECT date::text AS date FROM bookings WHERE id = ${first}`
    const charge = await chargeInFlight(tenantId, staffId, first)

    const res = value(await race(charge, () => cancel(tenantId, abonadoId, staffId)))

    expect(res.abonado.status).toBe('canceled')
    expect(res.keptDates).toEqual([b!.date])
    const left = await sql<{ id: string }[]>`
      SELECT id FROM bookings WHERE abonado_id = ${abonadoId}
    `
    expect(left.map((r) => r.id)).toEqual([first])
    expect(await cajaTotal(tenantId)).toBe(PRICE)
  })

  // Saldar y la cobertura automática toman el turno fijo y DESPUÉS sus fechas. La
  // baja tiene que respetar ese orden: al revés, Postgres corta a una de las dos.
  it('con el turno fijo ya tomado → espera ahí, sin quedarse con las fechas', async () => {
    const { tenantId, staffId, abonadoId } = await setupAbonado()
    const holder = await holdUncommitted(tenantId, (tx) =>
      lockAbonadoForCoverage(tenantId, abonadoId, tx),
    )

    const res = value(
      await race(
        {
          commit: () =>
            holder.commit((tx) =>
              tx.execute(
                dsql`SELECT id FROM bookings WHERE abonado_id = ${abonadoId} ORDER BY starts_at, id FOR UPDATE`,
              ),
            ),
        },
        () => cancel(tenantId, abonadoId, staffId),
      ),
    )

    expect(res.abonado.status).toBe('canceled')
    expect(res.keptDates).toEqual([])
  })
})

// Una fecha ya saldada no cambia de precio ni se borra, así que no hay que
// tomarla: "Deshacer saldado" las suelta en otro orden y se cruzaban.
describe('las fechas ya saldadas de un turno fijo no se bloquean', () => {
  it.each(['dar de baja', 'cambiar el acuerdo'] as const)(
    '%s no espera por una fecha saldada que otro puesto tiene tomada',
    async (action) => {
      const { tenantId, staffId, abonadoId, first } = await setupAbonado()
      await withTenantContext(tenantId, (tx) =>
        settleAbonadoPeriod(
          tenantId,
          staffId,
          { abonadoId, kind: 'pack', creditsTotal: 1, paymentOrigin: 'already_settled', amount: 0 },
          tx,
        ),
      )
      expect(await settlementOf(first)).not.toBeNull()
      const holder = await holdUncommitted(tenantId, (tx) =>
        tx.execute(dsql`SELECT id FROM bookings WHERE id = ${first} FOR UPDATE`),
      )

      const run = withTenantContext(tenantId, async (tx) => {
        // Si la fecha tomada se pidiera, esto corta en vez de colgar el test.
        await tx.execute(dsql`SET LOCAL lock_timeout = '2s'`)
        return action === 'dar de baja'
          ? cancelAbonado(tenantId, abonadoId, artTodayStr(), staffId, tx)
          : updateAbonadoAgreement(
              tenantId,
              staffId,
              { abonadoId, billingMode: 'monthly', pricePerSession: PRICE, agreedAmount: PRICE },
              tx,
            )
      })
      const [result] = await Promise.allSettled([run])
      await holder.commit()

      expect(result.status).toBe('fulfilled')
    },
  )
})

// El worker arma su lista de fijos antes de abrir la transacción de cada uno. Lo
// que commitea mientras tanto tiene que verse al crear las fechas.
describe('generar fechas de un turno fijo mientras otro puesto lo cambia', () => {
  /** Con 2 fechas por venir el fijo queda bajo el cupo y el worker le crea 4. */
  async function setupUnderQuota() {
    const base = await setupAbonado()
    await base.sql`
      DELETE FROM bookings
      WHERE abonado_id = ${base.abonadoId} AND id NOT IN (${base.first}, ${base.second})
    `
    return base
  }

  async function sessionsOf(abonadoId: string) {
    return getSql()<
      {
        court_id: string
        date: string
        time_start: string
        price_snapshot: number
        player_id: string | null
      }[]
    >`
      SELECT court_id, date::text AS date, time_start::text AS time_start, price_snapshot, player_id
      FROM bookings WHERE abonado_id = ${abonadoId}
      ORDER BY starts_at
    `
  }

  async function generateDuring(holder: Awaited<ReturnType<typeof holdUncommitted>>) {
    value(await race(holder, () => runRollingSlotGeneration()))
  }

  it('con una baja en vuelo no le crea fechas', async () => {
    const { tenantId, staffId, abonadoId } = await setupUnderQuota()
    const holder = await holdUncommitted(tenantId, (tx) =>
      cancelAbonado(tenantId, abonadoId, artTodayStr(), staffId, tx),
    )

    await generateDuring(holder)

    expect(await sessionsOf(abonadoId)).toEqual([])
  })

  it.each([
    { billingMode: 'per_session', pricePerSession: 2 * PRICE, expected: 2 * PRICE },
    { billingMode: 'monthly', pricePerSession: PRICE, expected: 0 },
  ] as const)(
    'con un cambio de acuerdo a $billingMode en vuelo usa el precio nuevo',
    async ({ billingMode, pricePerSession, expected }) => {
      const { tenantId, staffId, abonadoId } = await setupUnderQuota()
      const holder = await holdUncommitted(tenantId, (tx) =>
        updateAbonadoAgreement(
          tenantId,
          staffId,
          { abonadoId, billingMode, pricePerSession, agreedAmount: PRICE },
          tx,
        ),
      )

      await generateDuring(holder)

      const prices = (await sessionsOf(abonadoId)).map((s) => s.price_snapshot)
      expect(prices).toEqual(Array(6).fill(expected))
    },
  )

  it('con un cambio de cancha, día, horario y precio en vuelo sigue el horario nuevo', async () => {
    const { sql, tenantId, staffId, abonadoId } = await setupUnderQuota()
    const otherCourtId = await insertCourt(sql, tenantId)
    const newStart = addDays(artTodayStr(), 3)
    const holder = await holdUncommitted(tenantId, (tx) =>
      updateAbonado(
        tenantId,
        abonadoId,
        staffId,
        {
          courtId: otherCourtId,
          dayOfWeek: new Date(`${newStart}T12:00:00Z`).getUTCDay(),
          timeStart: '15:00',
          timeEnd: '16:00',
          pricePerSession: 3 * PRICE,
        },
        tx,
      ),
    )

    await generateDuring(holder)

    expect(await sessionsOf(abonadoId)).toEqual(
      [0, 7, 14, 21, 28, 35].map((offset) => ({
        court_id: otherCourtId,
        date: addDays(newStart, offset),
        time_start: '15:00:00',
        price_snapshot: 3 * PRICE,
        player_id: null,
      })),
    )
  })

  it('con una vinculación de cuenta en vuelo las fechas nacen a nombre del jugador', async () => {
    const { tenantId, abonadoId, playerId } = await setupUnderQuota()
    const holder = await holdUncommitted(tenantId, (tx) =>
      linkContactToPlayer(tenantId, `id:${abonadoId}`, playerId, tx),
    )

    await generateDuring(holder)

    const players = (await sessionsOf(abonadoId)).map((s) => s.player_id)
    expect(players).toEqual(Array(6).fill(playerId))
  })

  it('si un fijo falla, los demás reciben sus fechas y el job queda en error', async () => {
    const one = await setupUnderQuota()
    const two = await setupUnderQuota()
    const holders = await Promise.all(
      [one, two].map((f) =>
        holdUncommitted(f.tenantId, (tx) => lockAbonadoForCoverage(f.tenantId, f.abonadoId, tx)),
      ),
    )
    // La transacción que está esperando un lock. Por el pool de workers: con los
    // dos fijos tomados y el worker frenado, el otro pool no tiene conexiones.
    const waiter = async () => {
      const [row] = await getWorkerSql()<{ pid: number; since: string }[]>`
        SELECT pid, xact_start::text AS since FROM pg_stat_activity
        WHERE wait_event_type = 'Lock' AND datname = current_database() AND pid <> pg_backend_pid()
      `
      return row
    }
    const eventually = <T>(check: () => Promise<T>) => vi.waitFor(check, { timeout: 10_000 })

    const logged = vi.spyOn(logger, 'error')
    let done = false
    const run = Promise.allSettled([runRollingSlotGeneration()]).finally(() => (done = true))
    try {
      // Se corta la espera del primero que toma, como haría el `lock_timeout`.
      const first = await eventually(async () => {
        const w = await waiter()
        expect(w).toBeDefined()
        return w!
      })
      await getWorkerSql()`SELECT pg_cancel_backend(${first.pid})`
      // Recién se suelta cuando el worker terminó o ya está frenado en el segundo.
      await eventually(async () => {
        if (!done) expect((await waiter())?.since ?? first.since).not.toBe(first.since)
      })
    } finally {
      for (const holder of holders) await holder.commit()
      await run
    }
    const [result] = await run

    expect(rejection(result)).toContain('1/2')
    // El motivo (acá, la espera cortada) queda en el log junto con el complejo.
    expect(logged).toHaveBeenCalledWith(
      'failed abonado slot generation',
      expect.objectContaining({ pgCode: '57014', tenantId: expect.any(String) }),
    )
    logged.mockRestore()
    const counts = await Promise.all(
      [one, two].map(async (f) => (await sessionsOf(f.abonadoId)).length),
    )
    expect(counts.sort()).toEqual([2, 6])
  }, 30_000)
})

describe('reenviar el alta de un turno fijo cobrado por Caja', () => {
  const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay()

  function altaByCaja(courtId: string, kind: 'pack' | 'monthly' = 'pack') {
    const startsOn = addDays(artTodayStr(), 2)
    return {
      courtId,
      contactName: 'Equipo de prueba',
      contactPhone: '11 2345-6789',
      dayOfWeek: weekday(startsOn),
      timeStart: '11:00',
      timeEnd: '12:00',
      pricePerSession: PRICE,
      billingMode: kind,
      agreedAmount: PRICE,
      startsOn,
      initialSettlement: {
        kind,
        ...(kind === 'pack' ? { creditsTotal: 1 } : { month: startsOn.slice(0, 7) }),
        ...byCaja(),
      },
    } satisfies CreateAbonadoInput
  }
  type Alta = ReturnType<typeof altaByCaja>

  async function altaInFlight(tenantId: string, staffId: string, input: Alta) {
    let created!: Awaited<ReturnType<typeof createAbonado>>
    const holder = await holdUncommitted(tenantId, async (tx) => {
      created = await createAbonado(tenantId, staffId, input, tx)
    })
    return { holder, created }
  }

  async function altaRows(tenantId: string) {
    const [r] = await getSql()<{ abonados: number; settlements: number }[]>`
      SELECT
        (SELECT COUNT(*) FROM abonados WHERE tenant_id = ${tenantId})::int AS abonados,
        (SELECT COUNT(*) FROM booking_settlements WHERE tenant_id = ${tenantId})::int AS settlements
    `
    return r!
  }

  it.each([
    ['pack', 'en vuelo'],
    ['pack', 'ya commiteado'],
    ['monthly', 'en vuelo'],
    ['monthly', 'ya commiteado'],
  ] as const)('devuelve el mismo alta (%s, %s)', async (kind, moment) => {
    const { sql, tenantId, staffId, courtId } = await setupTenant()
    const input = altaByCaja(courtId, kind)
    // La segunda semana está ocupada: la respuesta repetida tiene que decirlo igual.
    const taken = addDays(input.startsOn, 7)
    await sql`
      INSERT INTO bookings (
        tenant_id, court_id, date, time_start, time_end, starts_at, ends_at,
        price_snapshot, deposit_amount, deposit_status, status, guest_name
      )
      VALUES (
        ${tenantId}, ${courtId}, ${taken}::date, '11:00'::time, '12:00'::time,
        ${`${taken} 11:00:00-03`}::timestamptz, ${`${taken} 12:00:00-03`}::timestamptz,
        ${PRICE}, 0, 'not_required', 'confirmed', 'Otro equipo'
      )
    `
    const { holder, created } = await altaInFlight(tenantId, staffId, input)

    const res = await resendAt(moment, holder, () => createAbonadoAction(input))

    expect(created.conflictDates).toEqual([taken])
    expect(res).toMatchObject({
      success: true,
      abonado: { id: created.abonado.id },
      slotsGenerated: created.slotsGenerated,
      conflictDates: [taken],
    })
    expect(await altaRows(tenantId)).toEqual({ abonados: 1, settlements: 1 })
    expect(await cajaTotal(tenantId)).toBe(PRICE)
    expect(refreshed()).toContain('/grilla')
  })

  type Change = (input: Alta, otherCourtId: string, playerId: string) => CreateAbonadoInput
  const changes: Array<[string, Change]> = [
    ['en otra cancha', (i, other) => ({ ...i, courtId: other })],
    ['en otra hora', (i) => ({ ...i, timeStart: '17:00', timeEnd: '18:00' })],
    ['una hora más largo', (i) => ({ ...i, timeEnd: '13:00' })],
    [
      'en otro día',
      (i) => {
        const startsOn = addDays(i.startsOn, 1)
        return { ...i, startsOn, dayOfWeek: weekday(startsOn) }
      },
    ],
    ['desde la semana siguiente', (i) => ({ ...i, startsOn: addDays(i.startsOn, 7) })],
    ['con fecha de fin', (i) => ({ ...i, endsOn: addDays(i.startsOn, 21) })],
    ['a otro nombre', (i) => ({ ...i, contactName: 'Otro equipo' })],
    ['con la cuenta de un jugador', (i, _court, playerId) => ({ ...i, playerId })],
    ['con otro medio de pago habitual', (i) => ({ ...i, paymentMethod: 'transfer' })],
    ['con otro modo de cobro', (i) => ({ ...i, billingMode: 'per_session' })],
    ['con otro día de la semana', (i) => ({ ...i, dayOfWeek: (i.dayOfWeek + 1) % 7 })],
    ['con otro teléfono', (i) => ({ ...i, contactPhone: '11 9999-0000' })],
    ['a otro precio por turno', (i) => ({ ...i, pricePerSession: PRICE * 2 })],
    ['con otro monto acordado', (i) => ({ ...i, agreedAmount: PRICE * 2 })],
    [
      'con otro pack',
      (i) => ({ ...i, initialSettlement: { ...i.initialSettlement, creditsTotal: 2 } }),
    ],
    [
      'con otro cobro',
      (i) => ({
        ...i,
        initialSettlement: {
          ...i.initialSettlement,
          amount: PRICE / 2,
          charges: [{ amount: PRICE / 2, method: 'cash' as const }],
        },
      }),
    ],
  ]

  describe.each(['en vuelo', 'ya commiteado'] as const)('con la misma clave (%s)', (moment) => {
    it.each(changes)('otro alta %s nombra lo ya registrado', async (_label, change) => {
      const { sql, tenantId, staffId, playerId, courtId } = await setupTenant()
      const otherCourtId = await insertCourt(sql, tenantId)
      const input = altaByCaja(courtId)
      const { holder } = await altaInFlight(tenantId, staffId, input)

      const res = await resendAt(moment, holder, () =>
        createAbonadoAction(change(input, otherCourtId, playerId)),
      )

      expect(res).toEqual({ success: false, error: chargeConflictMessage(PRICE) })
      expect(await altaRows(tenantId)).toEqual({ abonados: 1, settlements: 1 })
      expect(await cajaTotal(tenantId)).toBe(PRICE)
      expect(refreshed()).toContain('/abonados')
    })
  })

  it('reenviado después de dar de baja ese turno fijo no responde éxito', async () => {
    const { tenantId, staffId, courtId } = await setupTenant()
    const input = altaByCaja(courtId)
    const first = await createAbonadoAction(input)
    if (!first.success) throw new Error(first.error)
    await withTenantContext(tenantId, (tx) =>
      cancelAbonado(tenantId, first.abonado.id, artTodayStr(), staffId, tx),
    )

    const res = await createAbonadoAction(input)

    expect(res).toEqual({ success: false, error: chargeConflictMessage(PRICE) })
    expect(await altaRows(tenantId)).toEqual({ abonados: 1, settlements: 1 })
  })

  it('otra clave sobre el mismo horario sigue diciendo que ya existe', async () => {
    const { tenantId, courtId } = await setupTenant()
    expect((await createAbonadoAction(altaByCaja(courtId))).success).toBe(true)

    const res = await createAbonadoAction(altaByCaja(courtId))

    expect(res).toEqual({ success: false, error: 'Ya existe un turno fijo activo en ese horario.' })
    expect(await cajaTotal(tenantId)).toBe(PRICE)
  })
})

describe('reusar la clave de un saldado de turno fijo en otro saldado', () => {
  type Saldado = Parameters<typeof settleAbonadoPeriod>[2]

  const nextMonth = (ym: string) => addDays(`${ym}-28`, 7).slice(0, 7)

  describe.each(['en vuelo', 'ya commiteado'] as const)('(%s)', (moment) => {
    it.each(['sobre otro turno fijo', 'de otro mes', 'con otro pack', 'de otro tipo'] as const)(
      'uno %s nombra lo ya registrado',
      async (change) => {
        const { sql, tenantId, staffId, courtId, abonadoId, first } = await setupAbonado()
        const startsOn = addDays(artTodayStr(), 2)
        const { abonado: other } = await withTenantContext(tenantId, (tx) =>
          createAbonado(
            tenantId,
            staffId,
            {
              courtId,
              contactName: 'Otro equipo',
              dayOfWeek: new Date(`${startsOn}T12:00:00Z`).getUTCDay(),
              timeStart: '17:00',
              timeEnd: '18:00',
              pricePerSession: PRICE,
              billingMode: 'pack',
              agreedAmount: PRICE,
              startsOn,
            },
            tx,
          ),
        )
        const [b] = await sql<{ month: string }[]>`
          SELECT to_char(date, 'YYYY-MM') AS month FROM bookings WHERE id = ${first}
        `
        const monthly = change === 'de otro mes'
        const input: Saldado = {
          abonadoId,
          ...(monthly ? { kind: 'monthly', month: b!.month } : { kind: 'pack', creditsTotal: 1 }),
          ...byCaja(),
        }
        const resent: Saldado = {
          'sobre otro turno fijo': { ...input, abonadoId: other.id },
          'de otro mes': { ...input, month: nextMonth(b!.month) },
          'con otro pack': { ...input, creditsTotal: 2 },
          'de otro tipo': { ...input, kind: 'monthly' as const, month: b!.month },
        }[change]
        const holder = await holdUncommitted(tenantId, (tx) =>
          settleAbonadoPeriod(tenantId, staffId, input, tx),
        )

        const res = await resendAt(moment, holder, () => settleAbonadoPeriodAction(resent))

        expect(res).toEqual({ success: false, error: chargeConflictMessage(PRICE) })
        const [n] = await sql<{ n: number }[]>`
          SELECT COUNT(*)::int AS n FROM booking_settlements WHERE tenant_id = ${tenantId}
        `
        expect(n!.n).toBe(1)
        expect(await cajaTotal(tenantId)).toBe(PRICE)
        expect(refreshed()).toContain('/abonados')
      },
    )
  })
})

describe('reenviar un saldado o un alta que no pasan por Caja', () => {
  type Saldado = Parameters<typeof settleAbonadoPeriod>[2]

  const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay()

  async function counts(tenantId: string) {
    const [r] = await getSql()<{ abonados: number; settlements: number; covered: number }[]>`
      SELECT
        (SELECT COUNT(*) FROM abonados WHERE tenant_id = ${tenantId})::int AS abonados,
        (SELECT COUNT(*) FROM booking_settlements WHERE tenant_id = ${tenantId})::int AS settlements,
        (SELECT COUNT(*) FROM bookings
          WHERE tenant_id = ${tenantId} AND settlement_id IS NOT NULL)::int AS covered
    `
    return r!
  }

  const marked = (abonadoId: string, kind: 'pack' | 'monthly', month: string): Saldado => ({
    abonadoId,
    ...(kind === 'pack' ? { kind, creditsTotal: 1 } : { kind, month }),
    paymentOrigin: 'already_settled',
    amount: PRICE,
    clientIdempotencyKey: randomUUID(),
  })

  async function monthOf(bookingId: string): Promise<string> {
    const [r] = await getSql()<{ month: string }[]>`
      SELECT to_char(date, 'YYYY-MM') AS month FROM bookings WHERE id = ${bookingId}
    `
    return r!.month
  }

  it.each([
    ['pack', 'en vuelo'],
    ['pack', 'ya commiteado'],
    ['monthly', 'en vuelo'],
    ['monthly', 'ya commiteado'],
  ] as const)(
    'un saldado "Ya estaba saldado" reenviado devuelve el mismo (%s, %s)',
    async (kind, moment) => {
      const { tenantId, staffId, abonadoId, first } = await setupAbonado()
      const input = marked(abonadoId, kind, await monthOf(first))
      let created!: Awaited<ReturnType<typeof settleAbonadoPeriod>>
      const holder = await holdUncommitted(tenantId, async (tx) => {
        created = await settleAbonadoPeriod(tenantId, staffId, input, tx)
      })

      const res = await resendAt(moment, holder, () => settleAbonadoPeriodAction(input))

      expect(res).toMatchObject({
        success: true,
        settlement: { id: created.settlement.id },
        coveredBookingIds: created.coveredBookingIds,
      })
      expect(await counts(tenantId)).toMatchObject({
        settlements: 1,
        covered: created.coveredBookingIds.length,
      })
      expect(await cajaTotal(tenantId)).toBe(0)
    },
  )

  it('otra clave sobre el mismo pack sí saldea otro pack', async () => {
    const { tenantId, abonadoId, first } = await setupAbonado()
    const month = await monthOf(first)
    expect((await settleAbonadoPeriodAction(marked(abonadoId, 'pack', month))).success).toBe(true)
    expect((await settleAbonadoPeriodAction(marked(abonadoId, 'pack', month))).success).toBe(true)

    expect(await counts(tenantId)).toMatchObject({ settlements: 2, covered: 2 })
  })

  it.each([
    ['con otro pack', { creditsTotal: 2 }],
    ['con otro monto', { amount: PRICE * 2 }],
    ['de otro tipo', { kind: 'monthly', month: '2031-01', creditsTotal: undefined }],
    ['cobrado por Caja', { paymentOrigin: 'caja', charges: [{ amount: PRICE, method: 'cash' }] }],
  ] as const)('la misma clave %s no responde éxito ni anota nada', async (_label, change) => {
    const { tenantId, abonadoId, first } = await setupAbonado()
    const input = marked(abonadoId, 'pack', await monthOf(first))
    expect((await settleAbonadoPeriodAction(input)).success).toBe(true)

    const res = await settleAbonadoPeriodAction({ ...input, ...change })

    expect(res).toEqual({ success: false, error: chargeConflictMessage(PRICE) })
    expect(await counts(tenantId)).toMatchObject({ settlements: 1, covered: 1 })
    expect(await cajaTotal(tenantId)).toBe(0)
  })

  it('la clave de un cobro por Caja no sirve para marcar otro pack como saldado', async () => {
    const { tenantId, abonadoId } = await setupAbonado()
    const input: Saldado = { abonadoId, kind: 'pack', creditsTotal: 1, ...byCaja() }
    expect((await settleAbonadoPeriodAction(input)).success).toBe(true)

    const res = await settleAbonadoPeriodAction({
      ...input,
      paymentOrigin: 'already_settled',
      charges: undefined,
    })

    expect(res).toEqual({ success: false, error: chargeConflictMessage(PRICE) })
    expect(await counts(tenantId)).toMatchObject({ settlements: 1, covered: 1 })
    expect(await cajaTotal(tenantId)).toBe(PRICE)
  })

  it('reenviado después de deshacer el saldado no responde éxito ni lo vuelve a crear', async () => {
    const { tenantId, staffId, abonadoId, first } = await setupAbonado()
    const input = marked(abonadoId, 'pack', await monthOf(first))
    const done = await settleAbonadoPeriodAction(input)
    if (!done.success) throw new Error(done.error)
    await withTenantContext(tenantId, (tx) =>
      voidSettlement(tenantId, done.settlement.id, staffId, tx),
    )

    const res = await settleAbonadoPeriodAction(input)

    expect(res).toEqual({ success: false, error: 'Este saldado ya fue anulado.' })
    expect(await counts(tenantId)).toMatchObject({ settlements: 1, covered: 0 })
  })

  function alta(courtId: string, origin: 'already_settled' | 'none'): CreateAbonadoInput {
    const startsOn = addDays(artTodayStr(), 2)
    const key = randomUUID()
    return {
      courtId,
      contactName: 'Equipo de prueba',
      contactPhone: '11 2345-6789',
      dayOfWeek: weekday(startsOn),
      timeStart: '11:00',
      timeEnd: '12:00',
      pricePerSession: PRICE,
      billingMode: origin === 'none' ? 'per_session' : 'pack',
      agreedAmount: origin === 'none' ? 0 : PRICE,
      startsOn,
      clientIdempotencyKey: key,
      ...(origin === 'none'
        ? {}
        : {
            initialSettlement: {
              kind: 'pack' as const,
              creditsTotal: 1,
              paymentOrigin: 'already_settled' as const,
              amount: PRICE,
              clientIdempotencyKey: key,
            },
          }),
    }
  }

  it.each([
    ['none', 'en vuelo'],
    ['none', 'ya commiteado'],
    ['already_settled', 'en vuelo'],
    ['already_settled', 'ya commiteado'],
  ] as const)('un alta sin cobro en Caja reenviada devuelve la misma (%s, %s)', async (...args) => {
    const [origin, moment] = args
    const { tenantId, staffId, courtId } = await setupTenant()
    const input = alta(courtId, origin)
    let created!: Awaited<ReturnType<typeof createAbonado>>
    const holder = await holdUncommitted(tenantId, async (tx) => {
      created = await createAbonado(tenantId, staffId, input, tx)
    })

    const res = await resendAt(moment, holder, () => createAbonadoAction(input))

    expect(res).toMatchObject({
      success: true,
      abonado: { id: created.abonado.id },
      slotsGenerated: created.slotsGenerated,
      conflictDates: created.conflictDates,
    })
    expect(await counts(tenantId)).toMatchObject({
      abonados: 1,
      settlements: origin === 'none' ? 0 : 1,
    })
  })

  it.each(['dado de baja', 'movido de horario'] as const)(
    'un alta sin saldado reenviada con el turno fijo ya %s devuelve esa, sin crear otro',
    async (change) => {
      const { tenantId, staffId, courtId } = await setupTenant()
      const input = alta(courtId, 'none')
      const first = await createAbonadoAction(input)
      if (!first.success) throw new Error(first.error)
      await withTenantContext(tenantId, async (tx) => {
        if (change === 'dado de baja') {
          await cancelAbonado(tenantId, first.abonado.id, artTodayStr(), staffId, tx)
        } else {
          const moved = { timeStart: '15:00', timeEnd: '16:00' }
          await updateAbonado(tenantId, first.abonado.id, staffId, moved, tx)
        }
      })

      const res = await createAbonadoAction(input)

      expect(res).toMatchObject({
        success: true,
        abonado: { id: first.abonado.id },
        slotsGenerated: first.slotsGenerated,
      })
      expect(await counts(tenantId)).toMatchObject({ abonados: 1 })
    },
  )

  // Otro contacto con la misma cancha, horario y precio: no se sabe si cambió el
  // formulario o el turno fijo, así que tampoco se crea un segundo.
  it('un alta sin saldado reenviada con el turno fijo movido y su teléfono corregido no crea otro', async () => {
    const { tenantId, staffId, courtId } = await setupTenant()
    const input = alta(courtId, 'none')
    const first = await createAbonadoAction(input)
    if (!first.success) throw new Error(first.error)
    await withTenantContext(tenantId, async (tx) => {
      const fixed = { contactPhone: '11 9999-0000', timeStart: '15:00', timeEnd: '16:00' }
      await updateAbonado(tenantId, first.abonado.id, staffId, fixed, tx)
    })

    const res = await createAbonadoAction(input)

    expect(res).toEqual({ success: false, error: 'Ya existe un turno fijo activo en ese horario.' })
    expect(await counts(tenantId)).toMatchObject({ abonados: 1 })
  })

  it('la misma clave para otro horario, sin saldado, crea el otro turno fijo', async () => {
    const { tenantId, courtId } = await setupTenant()
    const input = alta(courtId, 'none')
    const first = await createAbonadoAction(input)
    const second = await createAbonadoAction({ ...input, timeStart: '17:00', timeEnd: '18:00' })

    expect(first.success && second.success && first.abonado.id !== second.abonado.id).toBe(true)
    expect(await counts(tenantId)).toMatchObject({ abonados: 2 })
  })

  it.each([
    ['otro precio', { pricePerSession: PRICE * 2 }],
    ['otro nombre', { contactName: 'Otro equipo' }],
  ])('la misma clave para el mismo horario con %s dice que ya existe', async (_label, change) => {
    const { tenantId, courtId } = await setupTenant()
    const input = alta(courtId, 'none')
    expect((await createAbonadoAction(input)).success).toBe(true)

    const res = await createAbonadoAction({ ...input, ...change })

    expect(res).toEqual({ success: false, error: 'Ya existe un turno fijo activo en ese horario.' })
    expect(await counts(tenantId)).toMatchObject({ abonados: 1 })
  })

  // Sin cobro de por medio, el aviso no habla de plata registrada.
  it.each([
    ['otro horario', (i: CreateAbonadoInput) => ({ ...i, timeStart: '17:00', timeEnd: '18:00' })],
    ['otro precio por turno', (i: CreateAbonadoInput) => ({ ...i, pricePerSession: PRICE * 2 })],
    [
      'otro monto acordado',
      (i: CreateAbonadoInput) => ({
        ...i,
        initialSettlement: { ...i.initialSettlement!, amount: PRICE * 2 },
      }),
    ],
  ])('un alta "Ya estaba saldado" reenviada con %s no dice que hubo un cobro', async (_l, edit) => {
    const { tenantId, courtId } = await setupTenant()
    const input = alta(courtId, 'already_settled')
    expect((await createAbonadoAction(input)).success).toBe(true)

    const res = await createAbonadoAction(edit(input))

    expect(res).toEqual({
      success: false,
      error:
        'Este turno fijo ya se había registrado antes del corte. Recargá la pantalla y revisalo en Turnos fijos.',
    })
    expect(await counts(tenantId)).toMatchObject({ abonados: 1, settlements: 1 })
  })

  it('un alta ya saldada, reenviada como "cobrar después", no responde éxito', async () => {
    const { tenantId, courtId } = await setupTenant()
    const input = alta(courtId, 'already_settled')
    expect((await createAbonadoAction(input)).success).toBe(true)

    const res = await createAbonadoAction({ ...input, initialSettlement: undefined })

    expect(res).toEqual({ success: false, error: 'Ya existe un turno fijo activo en ese horario.' })
    expect(await counts(tenantId)).toMatchObject({ abonados: 1, settlements: 1 })
  })
})
