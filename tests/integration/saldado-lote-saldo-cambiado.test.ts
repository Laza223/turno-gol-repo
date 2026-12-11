import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { sql as dsql } from 'drizzle-orm'
import { closeSql, getSql, withTenantContext } from '@/shared/db/client'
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

// "Cobrar juntos en Caja" arma el monto al abrir la ventana. Si mientras tanto otro
// puesto cobra, anula un pago o cambia el precio de esos turnos, grabar ese monto deja
// plata de más (o de menos) en Caja: el servidor compara lo que el staff VIO con los
// turnos ya bloqueados. El monto en sí es libre (un precio acordado). Exige Postgres.
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  redirect: vi.fn(() => {
    throw new Error('unexpected redirect')
  }),
}))
vi.mock('@/modules/staff/guards', () => ({ requireOperatorStaff: vi.fn() }))

import { requireOperatorStaff } from '@/modules/staff/guards'
import { addBookingChargeAction, settleBookingsBatchAction } from '@/app/(admin)/reservas/actions'
import { voidBookingCharge } from '@/modules/bookings/booking.charge-void'
import { formatArs } from '@/lib/format'

const PRICE = 100_00
const HALF = PRICE / 2

beforeAll(async () => {
  await ensureRoles(getSql())
})
beforeEach(async () => {
  await cleanupAll(getSql())
})
afterAll(async () => {
  await closeSql()
})

/**
 * Un complejo con N turnos, sin nada cobrado en el mostrador. Por defecto ya jugados; con `deposit`
 * llevan esa seña ya cobrada; `confirmed` los deja por jugar (único estado donde se puede
 * tocar el precio).
 */
async function setupBookings(
  count: number,
  opts: { deposit?: number; status?: 'completed' | 'confirmed' } = {},
) {
  const { deposit = 0, status = 'completed' } = opts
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

  const bookingIds: string[] = []
  for (let i = 0; i < count; i++) {
    const from = `${10 + i}:00`
    const to = `${11 + i}:00`
    const [booking] = await sql<{ id: string }[]>`
      INSERT INTO bookings (
        tenant_id, court_id, player_id, date, time_start, time_end, starts_at, ends_at,
        price_snapshot, deposit_amount, deposit_status, payment_method, status
      )
      VALUES (
        ${tenant.id}, ${courtId}, ${player.id}, ${'2020-01-01'}::date,
        ${from}::time, ${to}::time,
        ${`2020-01-01 ${from}:00-03`}::timestamptz, ${`2020-01-01 ${to}:00-03`}::timestamptz,
        ${PRICE}, ${deposit}, ${deposit > 0 ? 'paid' : 'not_required'},
        ${deposit > 0 ? 'cash' : null}::payment_method, ${status}
      )
      RETURNING id
    `
    bookingIds.push(booking!.id)
  }

  vi.mocked(requireOperatorStaff).mockResolvedValue({
    ok: true,
    user: { staffUserId: staff.id },
    tenant: { id: tenant.id },
  } as never)
  return { sql, tenantId: tenant.id, staffId: staff.id, bookingIds }
}

async function cajaTotal(tenantId: string): Promise<number> {
  const [row] = await getSql()<{ total: number }[]>`
    SELECT COALESCE(SUM(amount), 0)::int AS total
    FROM cash_flows WHERE tenant_id = ${tenantId} AND type = 'income'
  `
  return row!.total
}

async function settlementCount(tenantId: string): Promise<number> {
  const [row] = await getSql()<{ n: number }[]>`
    SELECT COUNT(*)::int AS n FROM booking_settlements WHERE tenant_id = ${tenantId}
  `
  return row!.n
}

/** El cobro que entra desde otro dispositivo, con su propia clave. */
async function chargeFromAnotherDevice(bookingId: string, amount: number) {
  const res = await addBookingChargeAction({
    bookingId,
    charges: [{ amount, method: 'transfer' }],
    clientIdempotencyKey: randomUUID(),
  })
  expect(res.success).toBe(true)
}

/** Lo que mandó la ventana: lo que el staff vio al abrirla y el monto armado. */
function batchCharge(
  bookingIds: string[],
  amount: number,
  seen: { pendingCents: number; paidCents: number },
  clientIdempotencyKey = randomUUID(),
) {
  return {
    bookingIds,
    paymentOrigin: 'caja',
    amount,
    charges: [{ amount, method: 'cash' }],
    clientIdempotencyKey,
    expectedPendingCents: seen.pendingCents,
    expectedPaidCents: seen.paidCents,
  }
}

describe('cobrar juntos en Caja después de que otro dispositivo cobró', () => {
  it('un turno con la mitad cobrada: no anota, dice el saldo de ahora y Caja no se mueve', async () => {
    const { tenantId, bookingIds } = await setupBookings(1)
    const seen = { pendingCents: PRICE, paidCents: 0 }
    await chargeFromAnotherDevice(bookingIds[0]!, HALF)

    const res = await settleBookingsBatchAction(batchCharge(bookingIds, PRICE, seen))

    expect(res.success).toBe(false)
    if (res.success) return
    expect(res.error).toContain('No anotamos el cobro')
    expect(res.error).toContain(`ahora faltan ${formatArs(HALF)}`)
    expect(res.changedBalance).toEqual({ pendingCents: HALF, paidCents: HALF })
    expect(await cajaTotal(tenantId)).toBe(HALF)
    expect(await settlementCount(tenantId)).toBe(0)
  })

  it('con el saldo de ahora, el cobro entra y Caja queda en el precio una sola vez', async () => {
    const { tenantId, bookingIds } = await setupBookings(1)
    await chargeFromAnotherDevice(bookingIds[0]!, HALF)
    const key = randomUUID()
    const stale = await settleBookingsBatchAction(
      batchCharge(bookingIds, PRICE, { pendingCents: PRICE, paidCents: 0 }, key),
    )
    expect(stale.success).toBe(false)
    if (stale.success) return

    // La ventana toma el saldo nuevo y el staff vuelve a deslizar, con la misma clave.
    const again = await settleBookingsBatchAction(
      batchCharge(bookingIds, HALF, stale.changedBalance!, key),
    )

    expect(again.success).toBe(true)
    expect(await cajaTotal(tenantId)).toBe(PRICE)
  })

  it('dos turnos y uno con cobro parcial: no anota nada de ninguno', async () => {
    const { tenantId, bookingIds } = await setupBookings(2)
    await chargeFromAnotherDevice(bookingIds[1]!, HALF)

    const res = await settleBookingsBatchAction(
      batchCharge(bookingIds, PRICE * 2, { pendingCents: PRICE * 2, paidCents: 0 }),
    )

    expect(res.success).toBe(false)
    if (res.success) return
    expect(res.changedBalance).toEqual({ pendingCents: PRICE + HALF, paidCents: HALF })
    expect(await cajaTotal(tenantId)).toBe(HALF)
    expect(await settlementCount(tenantId)).toBe(0)
  })

  it('si otro anula un pago mientras tanto, también frena: lo que falta subió', async () => {
    const { sql, tenantId, staffId, bookingIds } = await setupBookings(1)
    await chargeFromAnotherDevice(bookingIds[0]!, HALF)
    // La ventana se abre con la mitad cobrada...
    const seen = { pendingCents: HALF, paidCents: HALF }
    // ...y antes de deslizar anulan ese pago.
    const [charge] = await sql<{ id: string }[]>`
      SELECT id FROM cash_flows WHERE tenant_id = ${tenantId} AND booking_id = ${bookingIds[0]!}
    `
    const now = Date.now()
    await withTenantContext(tenantId, (tx) =>
      voidBookingCharge(
        tenantId,
        staffId,
        {
          bookingId: bookingIds[0]!,
          cashFlowId: charge!.id,
          night: { fromUtc: new Date(now - 3_600_000), toUtc: new Date(now + 3_600_000) },
        },
        tx,
      ),
    )

    const res = await settleBookingsBatchAction(batchCharge(bookingIds, HALF, seen))

    expect(res.success).toBe(false)
    if (res.success) return
    expect(res.changedBalance).toEqual({ pendingCents: PRICE, paidCents: 0 })
    expect(await cajaTotal(tenantId)).toBe(0)
  })
})

/**
 * El cobro de otro puesto, a medio hacer: toma el turno y registra la mitad, pero no commitea
 * hasta que se lo pida. Mismo armado que `cobro-carrera-bajo-lock.test.ts`.
 */
async function halfChargeInFlight(tenantId: string, staffId: string, bookingId: string) {
  let release!: () => void
  const gate = new Promise<void>((r) => (release = r))
  let ready!: () => void
  const done = new Promise<void>((r) => (ready = r))
  const tx = withTenantContext(tenantId, async (t) => {
    await t.execute(dsql`SELECT id FROM bookings WHERE id = ${bookingId} FOR UPDATE`)
    await t.execute(dsql`
      INSERT INTO cash_flows (tenant_id, type, category, amount, method, description,
        booking_id, registered_by, occurred_at)
      VALUES (${tenantId}, 'income', 'booking', ${HALF}, 'cash', 'Cobro de turno',
        ${bookingId}, ${staffId}, NOW())
    `)
    ready()
    await gate
  })
  await Promise.race([done, tx])
  return async () => {
    release()
    await tx
  }
}

describe('cobrar juntos con el cobro del otro puesto todavía en vuelo', () => {
  it('espera el turno, lo ve cobrado a medias y no anota: la decisión es con el turno bloqueado', async () => {
    const { tenantId, staffId, bookingIds } = await setupBookings(1)
    const commit = await halfChargeInFlight(tenantId, staffId, bookingIds[0]!)

    // Lo que la ventana vio: el turno entero sin cobrar (el otro puesto todavía no commiteó).
    const settling = settleBookingsBatchAction(
      batchCharge(bookingIds, PRICE, { pendingCents: PRICE, paidCents: 0 }),
    )
    // Se espera a verlo frenado en el lock: si nunca se frena, la carrera no se armó.
    let blocked = false
    for (let i = 0; i < 200 && !blocked; i++) {
      const [w] = await getSql()<{ n: number }[]>`
        SELECT COUNT(*)::int AS n FROM pg_stat_activity
        WHERE wait_event_type = 'Lock' AND datname = current_database() AND pid <> pg_backend_pid()
      `
      blocked = w!.n > 0
      if (!blocked) await new Promise((r) => setTimeout(r, 25))
    }
    await commit()
    const res = await settling

    expect(blocked).toBe(true)
    expect(res.success).toBe(false)
    if (res.success) return
    expect(res.changedBalance).toEqual({ pendingCents: HALF, paidCents: HALF })
    expect(await cajaTotal(tenantId)).toBe(HALF)
    expect(await settlementCount(tenantId)).toBe(0)
  })
})

describe('la seña y el precio también cuentan como saldo', () => {
  it('con una seña cobrada, lo que se vio ya la descuenta y el cobro entra', async () => {
    const DEPOSIT = 30_00
    const { tenantId, bookingIds } = await setupBookings(1, { deposit: DEPOSIT })

    const res = await settleBookingsBatchAction(
      batchCharge(bookingIds, PRICE - DEPOSIT, {
        pendingCents: PRICE - DEPOSIT,
        paidCents: DEPOSIT,
      }),
    )

    expect(res.success).toBe(true)
    expect(await cajaTotal(tenantId)).toBe(PRICE - DEPOSIT)
  })

  it('una ventana que no vio la seña (turno recién llegado) frena una vez y el saldo vuelve completo', async () => {
    const DEPOSIT = 30_00
    const { tenantId, bookingIds } = await setupBookings(1, { deposit: DEPOSIT })

    const res = await settleBookingsBatchAction(
      batchCharge(bookingIds, PRICE, { pendingCents: PRICE, paidCents: 0 }),
    )

    expect(res.success).toBe(false)
    if (res.success) return
    expect(res.changedBalance).toEqual({ pendingCents: PRICE - DEPOSIT, paidCents: DEPOSIT })
    expect(await cajaTotal(tenantId)).toBe(0)
  })

  it('si suben el precio del turno mientras tanto, frena: lo que falta cambió', async () => {
    const { sql, tenantId, bookingIds } = await setupBookings(1, { status: 'confirmed' })
    // Lo que hace "Editar turno": el precio solo se toca con el marcador de edición de la migración 089.
    await sql.begin(async (tx) => {
      await tx`SELECT set_config('app.booking_edit', 'on', true)`
      await tx`UPDATE bookings SET price_snapshot = ${PRICE + HALF} WHERE id = ${bookingIds[0]!}`
    })

    const res = await settleBookingsBatchAction(
      batchCharge(bookingIds, PRICE, { pendingCents: PRICE, paidCents: 0 }),
    )

    expect(res.success).toBe(false)
    if (res.success) return
    expect(res.changedBalance).toEqual({ pendingCents: PRICE + HALF, paidCents: 0 })
    expect(await cajaTotal(tenantId)).toBe(0)
  })
})

describe('lo que no cambia', () => {
  it('un precio acordado distinto de la suma pasa si el saldo es el que se vio', async () => {
    const { tenantId, bookingIds } = await setupBookings(2)
    const agreed = PRICE + HALF

    const res = await settleBookingsBatchAction(
      batchCharge(bookingIds, agreed, { pendingCents: PRICE * 2, paidCents: 0 }),
    )

    expect(res.success).toBe(true)
    expect(await cajaTotal(tenantId)).toBe(agreed)
  })

  it('el reenvío de un cobro que ya entró contesta éxito, aunque el saldo cambió por ese cobro', async () => {
    const { tenantId, bookingIds } = await setupBookings(1)
    const input = batchCharge(bookingIds, PRICE, { pendingCents: PRICE, paidCents: 0 })
    expect((await settleBookingsBatchAction(input)).success).toBe(true)

    const resend = await settleBookingsBatchAction(input)

    expect(resend.success).toBe(true)
    expect(await cajaTotal(tenantId)).toBe(PRICE)
  })

  it('"Ya estaban saldados" no mueve Caja y no compara: pasa aunque otro haya cobrado', async () => {
    const { tenantId, bookingIds } = await setupBookings(1)
    await chargeFromAnotherDevice(bookingIds[0]!, HALF)

    const res = await settleBookingsBatchAction({
      bookingIds,
      paymentOrigin: 'already_settled',
      amount: 0,
    })

    expect(res.success).toBe(true)
    expect(await cajaTotal(tenantId)).toBe(HALF)
  })

  it('sin lo que el staff vio no hay con qué comparar: el alta de turnos nuevos sigue igual', async () => {
    const { tenantId, bookingIds } = await setupBookings(1)

    const res = await settleBookingsBatchAction({
      bookingIds,
      paymentOrigin: 'caja',
      amount: PRICE,
      charges: [{ amount: PRICE, method: 'cash' }],
      clientIdempotencyKey: randomUUID(),
    })

    expect(res.success).toBe(true)
    expect(await cajaTotal(tenantId)).toBe(PRICE)
  })
})
