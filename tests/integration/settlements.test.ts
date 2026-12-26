import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { sql as drizzleSql } from 'drizzle-orm'
import { closeSql, getSql, getWorkerDb, withTenantContext, type DbTx } from '@/shared/db/client'
import { createAbonado, updateAbonadoAgreement } from '@/modules/abonados/abonado.service'
import {
  cancelByAdmin,
  handleNoShow,
  handleNoShowRevert,
} from '@/modules/bookings/booking.cancellation'
import { createMultiDateEventBookings } from '@/modules/bookings/booking.service'
import { findAutoCreditCandidates } from '@/modules/bookings/booking.auto-credit'
import { getDebts } from '@/modules/bookings/booking.debts'
import { MultiDateSlotConflictError } from '@/modules/bookings/booking.errors'
import { writeOffBooking } from '@/modules/bookings/booking.write-off'
import { getRevenueReport } from '@/modules/reports/report.service'
import {
  assignSettlementCoverageForAbonado,
  getSettlementVoidScope,
  listAbonadoCoverageByIds,
  settleAbonadoPeriod,
  settleBookingsBatch,
  voidSettlement,
} from '@/modules/settlements/settlement.service'
import {
  SettlementNotFoundError,
  SettlementValidationError,
} from '@/modules/settlements/settlement.errors'
import { runRollingSlotGeneration } from '@/shared/jobs/workers/generate-abonado-slots.worker'
import {
  getBookingDetail,
  listDayGridBookings,
  listTenantBookings,
} from '@/app/(admin)/reservas/queries'
import { getPlayerBookingHistory } from '@/app/(admin)/jugadores/queries'
import { listBookingsForExport } from '@/app/(admin)/settings/datos/queries'
import { addDays, artTodayStr } from '@/shared/dates/art'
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

function dayOfWeekOf(dateStr: string): number {
  return new Date(`${dateStr}T12:00:00Z`).getUTCDay()
}

let tenantId: string
let staffId: string
let courtId: string
let playerId: string

beforeAll(async () => {
  const sql = getSql()
  await ensureRoles(sql)
  await cleanupAll(sql)

  const tenant = await createTestTenant(sql)
  tenantId = tenant.id
  const staff = await createTestStaffUser(sql)
  staffId = staff.id
  await linkStaffToTenant(sql, tenantId, staffId, 'admin')

  const player = await createTestPlayer(sql)
  playerId = player.id
  await linkPlayerToTenant(sql, tenantId, playerId)

  const planId = await getOrCreatePlanId(sql)
  await sql`
    INSERT INTO tenant_subscriptions (
      tenant_id, plan_id, billing_cycle, status, current_period_start, current_period_end
    )
    VALUES (
      ${tenantId}, ${planId}, 'monthly'::billing_cycle, 'active'::subscription_status,
      NOW() - INTERVAL '1 day', NOW() + INTERVAL '90 days'
    )
  `
  await sql`UPDATE tenants SET status = 'active'::tenant_status WHERE id = ${tenantId}`

  courtId = await insertCourt(sql, tenantId)
  await sql`
    UPDATE courts
    SET pricing = ${sql.json({
      rules: [
        {
          days: ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
          from: '08:00',
          to: '23:00',
          price: 16_800_000 / 100,
        },
      ],
    })}
    WHERE id = ${courtId}
  `
}, 30_000)

afterAll(async () => {
  await closeSql()
})

describe('booking_settlements + acuerdos mensuales/packs (migr. 121)', () => {
  it('enforce_booking_invariants_fn permite settlement_id en completed solo con app.booking_settlement = on y protege price_snapshot', async () => {
    const sql = getSql()
    const [b] = await sql<{ id: string }[]>`
      INSERT INTO bookings (
        tenant_id, court_id, date, time_start, time_end, starts_at, ends_at,
        price_snapshot, deposit_amount, deposit_status, payment_method, status
      )
      VALUES (
        ${tenantId}, ${courtId}, ${addDays(artTodayStr(), 1)}, '09:00', '10:00',
        NOW() - INTERVAL '2 days', NOW() - INTERVAL '1 day',
        100000, 0, 'not_required', NULL, 'completed'::booking_status
      )
      RETURNING id
    `
    const [s] = await sql<{ id: string }[]>`
      INSERT INTO booking_settlements (
        tenant_id, court_id, kind, payment_origin, amount, created_by_staff
      )
      VALUES (${tenantId}, ${courtId}, 'bookings', 'already_settled', 0, ${staffId})
      RETURNING id
    `

    await expect(
      sql`UPDATE bookings SET settlement_id = ${s!.id} WHERE id = ${b!.id}`,
    ).rejects.toThrow()

    await expect(
      sql.begin(async (tx) => {
        await tx.unsafe(`SET LOCAL app.booking_settlement = 'on'`)
        await tx`UPDATE bookings SET settlement_id = ${s!.id}, price_snapshot = 0 WHERE id = ${b!.id}`
      }),
    ).rejects.toThrow(/price_snapshot es inmutable/)

    await sql.begin(async (tx) => {
      await tx.unsafe(`SET LOCAL app.booking_settlement = 'on'`)
      await tx`UPDATE bookings SET settlement_id = ${s!.id} WHERE id = ${b!.id}`
    })

    const [after] = await sql<{ settlement_id: string | null }[]>`
      SELECT settlement_id FROM bookings WHERE id = ${b!.id}
    `
    expect(after?.settlement_id).toBe(s!.id)
  })

  it('escuelita mensual en already_settled: price_snapshot=0, cubre el mes y no genera cash_flows', async () => {
    const sql = getSql()
    const startsOn = addDays(artTodayStr(), 2)
    const firstYm = startsOn.slice(0, 7)
    const nextYm = addDays(`${firstYm}-28`, 6).slice(0, 7)

    const outcome = await withTenantContext(tenantId, (tx) =>
      createAbonado(
        tenantId,
        staffId,
        {
          courtId,
          contactName: 'Escuelita El Galpón',
          dayOfWeek: dayOfWeekOf(startsOn),
          timeStart: '11:00',
          timeEnd: '12:00',
          pricePerSession: 0,
          billingMode: 'monthly',
          agreedAmount: 250_000_00,
          startsOn,
          initialSettlement: {
            kind: 'monthly',
            paymentOrigin: 'already_settled',
            amount: 250_000_00,
            month: firstYm,
          },
        },
        tx,
      ),
    )

    const rows = await sql<
      { date: string; price_snapshot: number; settlement_id: string | null }[]
    >`
      SELECT date::text AS date, price_snapshot, settlement_id
      FROM bookings
      WHERE abonado_id = ${outcome.abonado.id}
      ORDER BY date ASC
    `
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.every((r) => r.price_snapshot === 0)).toBe(true)
    const inFirstMonth = rows.filter((r) => r.date.startsWith(firstYm))
    expect(inFirstMonth.length).toBeGreaterThan(0)
    expect(inFirstMonth.every((r) => r.settlement_id !== null)).toBe(true)

    const inNextMonth = rows.filter((r) => r.date.startsWith(nextYm))
    expect(inNextMonth.every((r) => r.settlement_id === null)).toBe(true)

    const cfCount = await sql<{ n: number }[]>`
      SELECT COUNT(*)::int AS n
      FROM cash_flows
      WHERE tenant_id = ${tenantId}
        AND settlement_id IN (
          SELECT id FROM booking_settlements WHERE abonado_id = ${outcome.abonado.id}
        )
    `
    expect(cfCount[0]?.n).toBe(0)
  })

  it('pack de 4 turnos: cancelación pasa crédito al 5to turno, no_show consume crédito sin rollover', async () => {
    const sql = getSql()
    const startsOn = addDays(artTodayStr(), 3)

    const { abonado } = await withTenantContext(tenantId, (tx) =>
      createAbonado(
        tenantId,
        staffId,
        {
          courtId,
          contactName: 'Grupo 4 Turnos',
          contactPhone: '1144556677',
          dayOfWeek: dayOfWeekOf(startsOn),
          timeStart: '12:00',
          timeEnd: '13:00',
          pricePerSession: 50_000_00,
          billingMode: 'pack',
          agreedAmount: 200_000_00,
          startsOn,
          initialSettlement: {
            kind: 'pack',
            paymentOrigin: 'caja',
            amount: 200_000_00,
            creditsTotal: 4,
            charges: [{ amount: 200_000_00, method: 'transfer' }],
          },
        },
        tx,
      ),
    )

    const initialSlots = await sql<{ id: string; settlement_id: string | null }[]>`
      SELECT id, settlement_id
      FROM bookings
      WHERE abonado_id = ${abonado.id}
      ORDER BY starts_at ASC
    `
    expect(initialSlots.length).toBeGreaterThanOrEqual(6)
    expect(initialSlots.slice(0, 4).every((s) => s.settlement_id !== null)).toBe(true)
    expect(initialSlots[4]!.settlement_id).toBeNull()
    expect(initialSlots[5]!.settlement_id).toBeNull()

    // Cancelar el 1er turno libera el crédito y lo pasa al 5to
    await withTenantContext(tenantId, (tx) =>
      cancelByAdmin(initialSlots[0]!.id, staffId, 'reschedule', 'jugador', tx),
    )

    const afterCancel = await sql<{ id: string; settlement_id: string | null; status: string }[]>`
      SELECT id, settlement_id, status
      FROM bookings
      WHERE abonado_id = ${abonado.id}
      ORDER BY starts_at ASC
    `
    expect(afterCancel[0]!.status).toBe('canceled_no_refund')
    expect(afterCancel[0]!.settlement_id).toBeNull()
    expect(afterCancel[4]!.settlement_id).not.toBeNull()
    expect(afterCancel[5]!.settlement_id).toBeNull()

    // Marcar no_show en el 2do turno CONSUME el crédito (no pasa al 6to)
    await sql`
      UPDATE bookings
      SET starts_at = NOW() - INTERVAL '3 hours', ends_at = NOW() - INTERVAL '2 hours'
      WHERE id = ${initialSlots[1]!.id}
    `
    await withTenantContext(tenantId, (tx) => handleNoShow(initialSlots[1]!.id, staffId, tx))

    const afterNoShow = await sql<{ id: string; settlement_id: string | null; status: string }[]>`
      SELECT id, settlement_id, status
      FROM bookings
      WHERE abonado_id = ${abonado.id}
      ORDER BY starts_at ASC
    `
    const slotNoShow = afterNoShow.find((r) => r.id === initialSlots[1]!.id)
    const slotSixth = afterNoShow.find((r) => r.id === initialSlots[5]!.id)
    expect(slotNoShow?.status).toBe('no_show')
    expect(slotNoShow?.settlement_id).not.toBeNull()
    expect(slotSixth?.settlement_id).toBeNull()

    const coverage = await withTenantContext(tenantId, (tx) =>
      listAbonadoCoverageByIds(tenantId, [abonado.id], tx),
    )
    // 4 créditos originales - 1 no_show consumido = 3 turnos futuros cubiertos
    expect(coverage.get(abonado.id)?.remainingPackSessions).toBe(3)
  })

  it('rescate de abonado semanal a mensual limpia precios futuros y excluye completados de auto-credit y deudas', async () => {
    const sql = getSql()
    const startsOn = addDays(artTodayStr(), 4)
    const { abonado } = await withTenantContext(tenantId, (tx) =>
      createAbonado(
        tenantId,
        staffId,
        {
          courtId,
          contactName: 'Escuelita Rescatada',
          contactPhone: '1199887766',
          dayOfWeek: dayOfWeekOf(startsOn),
          timeStart: '15:00',
          timeEnd: '16:00',
          pricePerSession: 168_000_00,
          startsOn,
        },
        tx,
      ),
    )

    const updateRes = await withTenantContext(tenantId, (tx) =>
      updateAbonadoAgreement(
        tenantId,
        staffId,
        {
          abonadoId: abonado.id,
          billingMode: 'monthly',
          pricePerSession: 0,
          agreedAmount: 250_000_00,
        },
        tx,
      ),
    )
    expect(updateRes.updatedBookings).toBeGreaterThanOrEqual(1)

    const futurePrices = await sql<{ price_snapshot: number }[]>`
      SELECT price_snapshot FROM bookings WHERE abonado_id = ${abonado.id}
    `
    expect(futurePrices.every((r) => r.price_snapshot === 0)).toBe(true)

    // Un turno completado saldado hace >24h NO entra ni en deudas ni en auto-credit 24h
    const [settledPast] = await sql<{ id: string }[]>`
      INSERT INTO bookings (
        tenant_id, court_id, abonado_id, date, time_start, time_end, starts_at, ends_at,
        price_snapshot, deposit_amount, deposit_status, payment_method, status, updated_at
      )
      VALUES (
        ${tenantId}, ${courtId}, ${abonado.id}, ${artTodayStr()}, '16:00', '17:00',
        NOW() - INTERVAL '30 hours', NOW() - INTERVAL '29 hours',
        16800000, 0, 'not_required', NULL, 'completed'::booking_status,
        NOW() - INTERVAL '28 hours'
      )
      RETURNING id
    `
    await withTenantContext(tenantId, (tx) =>
      settleAbonadoPeriod(
        tenantId,
        staffId,
        {
          abonadoId: abonado.id,
          kind: 'pack',
          paymentOrigin: 'already_settled',
          amount: 0,
          creditsTotal: 2,
        },
        tx,
      ),
    )

    const candidates = await getWorkerDb().transaction((tx) => findAutoCreditCandidates(tx))
    expect(candidates.some((c) => c.bookingId === settledPast!.id)).toBe(false)

    const debts = await withTenantContext(tenantId, (tx) => getDebts(tenantId, tx))
    expect(debts.some((d) => d.id === settledPast!.id)).toBe(false)

    // Caja › Cuentas necesita saber de qué turno fijo es una deuda: con el saldado
    // de ese fijo sin confirmar no la deja cobrar.
    const [owed] = await sql<{ id: string }[]>`
      INSERT INTO bookings (
        tenant_id, court_id, abonado_id, date, time_start, time_end, starts_at, ends_at,
        price_snapshot, deposit_amount, deposit_status, payment_method, status
      )
      VALUES (
        ${tenantId}, ${courtId}, ${abonado.id}, ${addDays(artTodayStr(), -3)}, '14:00', '15:00',
        NOW() - INTERVAL '72 hours', NOW() - INTERVAL '71 hours',
        16800000, 0, 'not_required', NULL, 'completed'::booking_status
      )
      RETURNING id
    `
    const withOwed = await withTenantContext(tenantId, (tx) => getDebts(tenantId, tx))
    expect(withOwed.find((d) => d.id === owed!.id)?.abonadoId).toBe(abonado.id)
  })

  it('eventos multi-fecha atómicos, voidSettlement solo sin Caja y atribución por cancha en reportes', async () => {
    const sql = getSql()
    const d1 = addDays(artTodayStr(), 5)
    const d2 = addDays(artTodayStr(), 6)
    const d3 = addDays(artTodayStr(), 7)

    // Ocupar d2 para verificar rollback atómico de todo el lote
    await sql`
      INSERT INTO bookings (
        tenant_id, court_id, date, time_start, time_end, starts_at, ends_at,
        price_snapshot, deposit_amount, deposit_status, payment_method, status
      )
      VALUES (
        ${tenantId}, ${courtId}, ${d2}, '18:00', '20:00',
        (${d2}::date + '18:00'::time) AT TIME ZONE 'America/Argentina/Buenos_Aires',
        (${d2}::date + '20:00'::time) AT TIME ZONE 'America/Argentina/Buenos_Aires',
        100000, 0, 'not_required', NULL, 'confirmed'::booking_status
      )
    `

    await expect(
      withTenantContext(tenantId, (tx) =>
        createMultiDateEventBookings(
          tenantId,
          {
            courtId,
            dates: [d1, d2, d3],
            timeStart: '18:00',
            timeEnd: '20:00',
            staffUserId: staffId,
            guestName: 'Torneo Choque',
            paymentMode: 'already_settled',
          },
          tx,
        ),
      ),
    ).rejects.toBeInstanceOf(MultiDateSlotConflictError)

    const afterFail = await sql<{ id: string }[]>`
      SELECT id FROM bookings WHERE tenant_id = ${tenantId} AND guest_name = 'Torneo Choque'
    `
    expect(afterFail.length).toBe(0)

    // Sin conflicto + cobro real en Caja -> impacta reporte byCourt y no permite voidSettlement
    const d4 = addDays(artTodayStr(), 8)
    const ok = await withTenantContext(tenantId, (tx) =>
      createMultiDateEventBookings(
        tenantId,
        {
          courtId,
          dates: [d3, d4],
          timeStart: '18:00',
          timeEnd: '20:00',
          staffUserId: staffId,
          guestName: 'Torneo Confirmado',
          totalAmount: 300_000_00,
          paymentMode: 'caja',
          charges: [{ amount: 300_000_00, method: 'cash' }],
        },
        tx,
      ),
    )
    expect(ok.bookings).toHaveLength(2)
    expect(ok.settlementId).toBeTruthy()

    await expect(
      withTenantContext(tenantId, (tx) => voidSettlement(tenantId, ok.settlementId!, staffId, tx)),
    ).rejects.toBeInstanceOf(SettlementValidationError)

    const openingHours = {
      mon: { open: '08:00', close: '23:00' },
      tue: { open: '08:00', close: '23:00' },
      wed: { open: '08:00', close: '23:00' },
      thu: { open: '08:00', close: '23:00' },
      fri: { open: '08:00', close: '23:00' },
      sat: { open: '08:00', close: '23:00' },
      sun: { open: '08:00', close: '23:00' },
    }
    const report = await getRevenueReport(tenantId, artTodayStr().slice(0, 7), openingHours)
    const courtRow = report.byCourt.find((c) => c.courtId === courtId)
    expect(courtRow?.income).toBeGreaterThanOrEqual(500_000_00)
  })

  it('dar por perdido y saldar son excluyentes: un turno saldado no se da por perdido y uno dado por perdido no se salda', async () => {
    const sql = getSql()
    const insertPastCompleted = async (timeStart: string, timeEnd: string): Promise<string> => {
      const [b] = await sql<{ id: string }[]>`
        INSERT INTO bookings (
          tenant_id, court_id, date, time_start, time_end, starts_at, ends_at,
          price_snapshot, deposit_amount, deposit_status, payment_method, status
        )
        VALUES (
          ${tenantId}, ${courtId}, ${addDays(artTodayStr(), -9)}, ${timeStart}, ${timeEnd},
          NOW() - INTERVAL '9 days', NOW() - INTERVAL '9 days' + INTERVAL '1 hour',
          100000, 0, 'not_required', NULL, 'completed'::booking_status
        )
        RETURNING id
      `
      return b!.id
    }
    const settledId = await insertPastCompleted('05:00', '06:00')
    const lostId = await insertPastCompleted('06:00', '07:00')

    // 1) Saldado -> no se da por perdido.
    await withTenantContext(tenantId, (tx) =>
      settleBookingsBatch(
        tenantId,
        staffId,
        { bookingIds: [settledId], paymentOrigin: 'already_settled', amount: 0 },
        tx,
      ),
    )
    await expect(
      withTenantContext(tenantId, (tx) =>
        writeOffBooking(tenantId, staffId, settledId, 100000, tx),
      ),
    ).rejects.toThrow('Este turno ya está saldado.')

    // 2) Dado por perdido -> no se salda, ni en Caja ni como "ya estaba saldado".
    await withTenantContext(tenantId, (tx) =>
      writeOffBooking(tenantId, staffId, lostId, 100000, tx),
    )
    await expect(
      withTenantContext(tenantId, (tx) =>
        settleBookingsBatch(
          tenantId,
          staffId,
          { bookingIds: [lostId], paymentOrigin: 'already_settled', amount: 0 },
          tx,
        ),
      ),
    ).rejects.toThrow('está marcado como "No pagó"')

    const [row] = await sql<{ settlement_id: string | null }[]>`
      SELECT settlement_id FROM bookings WHERE id = ${lostId}
    `
    expect(row?.settlement_id).toBeNull()
  })

  it('getSettlementVoidScope anuncia lo que voidSettlement desvincula y rechaza lo mismo', async () => {
    const sql = getSql()
    const scopeOf = (id: string, tenant = tenantId) =>
      withTenantContext(tenant, (tx) => getSettlementVoidScope(tenant, id, tx))
    const linkedTo = async (id: string): Promise<number> => {
      const [row] = await sql<{ n: number }[]>`
        SELECT COUNT(*)::int AS n FROM bookings WHERE settlement_id = ${id}
      `
      return row!.n
    }

    // Pack más grande que los turnos generados, con uno jugado y uno ausente.
    const startsOn = addDays(artTodayStr(), 2)
    const { abonado } = await withTenantContext(tenantId, (tx) =>
      createAbonado(
        tenantId,
        staffId,
        {
          courtId,
          contactName: 'Pack a deshacer',
          dayOfWeek: dayOfWeekOf(startsOn),
          timeStart: '21:00',
          timeEnd: '22:00',
          pricePerSession: 50_000_00,
          billingMode: 'pack',
          agreedAmount: 1_000_000_00,
          startsOn,
          initialSettlement: {
            kind: 'pack',
            paymentOrigin: 'already_settled',
            amount: 0,
            creditsTotal: 40,
          },
        },
        tx,
      ),
    )
    const slots = await sql<{ id: string; settlement_id: string }[]>`
      SELECT id, settlement_id FROM bookings
      WHERE abonado_id = ${abonado.id} ORDER BY starts_at ASC
    `
    const packId = slots[0]!.settlement_id
    await sql`
      UPDATE bookings
      SET starts_at = NOW() - INTERVAL '6 hours', ends_at = NOW() - INTERVAL '5 hours'
      WHERE id = ${slots[0]!.id}
    `
    await withTenantContext(tenantId, (tx) => handleNoShow(slots[0]!.id, staffId, tx))
    await sql`
      UPDATE bookings
      SET starts_at = NOW() - INTERVAL '75 hours', ends_at = NOW() - INTERVAL '74 hours',
          status = 'completed'::booking_status
      WHERE id = ${slots[1]!.id}
    `

    const linked = await linkedTo(packId)
    expect(linked).toBe(slots.length)
    const packScope = await scopeOf(packId)
    expect(packScope).toEqual({
      kind: 'pack',
      periodStart: null,
      creditsTotal: 40,
      linkedCount: linked,
      releasedCount: linked - 1,
      upcomingCount: linked - 2,
    })

    const otherTenant = await createTestTenant(sql)
    await expect(scopeOf(packId, otherTenant.id)).rejects.toBeInstanceOf(SettlementNotFoundError)

    await withTenantContext(tenantId, (tx) => voidSettlement(tenantId, packId, staffId, tx))
    expect(await linkedTo(packId)).toBe(linked - packScope.releasedCount)
    await expect(scopeOf(packId)).rejects.toThrow('Este saldado ya fue anulado.')

    // Evento de varias fechas "ya saldado": es kind 'bookings' con varios turnos.
    const eventInput = {
      courtId,
      timeStart: '08:00',
      timeEnd: '09:00',
      staffUserId: staffId,
      guestName: 'Evento a deshacer',
    }
    const event = await withTenantContext(tenantId, (tx) =>
      createMultiDateEventBookings(
        tenantId,
        {
          ...eventInput,
          dates: [60, 61, 62].map((n) => addDays(artTodayStr(), n)),
          paymentMode: 'already_settled',
        },
        tx,
      ),
    )
    expect(await scopeOf(event.settlementId!)).toMatchObject({
      kind: 'bookings',
      linkedCount: 3,
      releasedCount: 3,
      upcomingCount: 3,
    })

    // El mes sale del acuerdo.
    const monthly = await withTenantContext(tenantId, (tx) =>
      createAbonado(
        tenantId,
        staffId,
        {
          courtId,
          contactName: 'Mes a deshacer',
          dayOfWeek: dayOfWeekOf(startsOn),
          timeStart: '22:00',
          timeEnd: '23:00',
          pricePerSession: 0,
          billingMode: 'monthly',
          agreedAmount: 100_000_00,
          startsOn,
          initialSettlement: {
            kind: 'monthly',
            paymentOrigin: 'already_settled',
            amount: 0,
            month: startsOn.slice(0, 7),
          },
        },
        tx,
      ),
    )
    const [monthRow] = await sql<{ id: string }[]>`
      SELECT id FROM booking_settlements WHERE abonado_id = ${monthly.abonado.id}
    `
    const monthScope = await scopeOf(monthRow!.id)
    expect(monthScope.kind).toBe('monthly')
    expect(monthScope.periodStart?.slice(0, 7)).toBe(startsOn.slice(0, 7))
    expect(monthScope.releasedCount).toBe(await linkedTo(monthRow!.id))

    // Con cobro en Caja no hay nada que deshacer desde acá.
    const paid = await withTenantContext(tenantId, (tx) =>
      createMultiDateEventBookings(
        tenantId,
        {
          ...eventInput,
          dates: [63, 64].map((n) => addDays(artTodayStr(), n)),
          totalAmount: 200000,
          paymentMode: 'caja',
          charges: [{ amount: 200000, method: 'cash' }],
        },
        tx,
      ),
    )
    await expect(scopeOf(paid.settlementId!)).rejects.toBeInstanceOf(SettlementValidationError)
  })

  it('idempotencia: el mismo clientIdempotencyKey dos veces deja UN solo cash_flow y voidSettlement rechaza origen caja', async () => {
    const sql = getSql()
    const date = addDays(artTodayStr(), 40)
    const [b] = await sql<{ id: string }[]>`
      INSERT INTO bookings (
        tenant_id, court_id, date, time_start, time_end, starts_at, ends_at,
        price_snapshot, deposit_amount, deposit_status, payment_method, status
      )
      VALUES (
        ${tenantId}, ${courtId}, ${date}, '07:00', '08:00',
        (${date}::date + TIME '07:00') AT TIME ZONE 'UTC',
        (${date}::date + TIME '08:00') AT TIME ZONE 'UTC',
        100000, 0, 'not_required', NULL, 'confirmed'::booking_status
      )
      RETURNING id
    `
    const key = randomUUID()
    const input = {
      bookingIds: [b!.id],
      paymentOrigin: 'caja' as const,
      amount: 100000,
      charges: [{ amount: 100000, method: 'cash' as const }],
      clientIdempotencyKey: key,
    }

    const first = await withTenantContext(tenantId, (tx) =>
      settleBookingsBatch(tenantId, staffId, input, tx),
    )
    const second = await withTenantContext(tenantId, (tx) =>
      settleBookingsBatch(tenantId, staffId, input, tx),
    )

    expect(second.settlement.id).toBe(first.settlement.id)
    expect(second.coveredBookingIds).toEqual(first.coveredBookingIds)

    const flows = await sql<{ n: number }[]>`
      SELECT COUNT(*)::int AS n FROM cash_flows
      WHERE tenant_id = ${tenantId} AND settlement_id = ${first.settlement.id}
    `
    expect(flows[0]?.n).toBe(1)

    await expect(
      withTenantContext(tenantId, (tx) =>
        voidSettlement(tenantId, first.settlement.id, staffId, tx),
      ),
    ).rejects.toBeInstanceOf(SettlementValidationError)
  })

  it('reintento del evento de varias fechas con la misma clave devuelve lo ya creado, sin MultiDateSlotConflictError', async () => {
    const sql = getSql()
    const d1 = addDays(artTodayStr(), 50)
    const d2 = addDays(artTodayStr(), 51)
    const input = {
      courtId,
      dates: [d1, d2],
      timeStart: '07:00',
      timeEnd: '09:00',
      staffUserId: staffId,
      guestName: 'Torneo Reintento',
      totalAmount: 200000,
      paymentMode: 'caja' as const,
      charges: [{ amount: 200000, method: 'cash' as const }],
      clientIdempotencyKey: randomUUID(),
    }

    const first = await withTenantContext(tenantId, (tx) =>
      createMultiDateEventBookings(tenantId, input, tx),
    )
    const retry = await withTenantContext(tenantId, (tx) =>
      createMultiDateEventBookings(tenantId, input, tx),
    )

    expect(retry.settlementId).toBe(first.settlementId)
    expect(retry.bookings.map((x) => x.id).sort()).toEqual(first.bookings.map((x) => x.id).sort())

    const rows = await sql<{ n: number }[]>`
      SELECT COUNT(*)::int AS n FROM bookings
      WHERE tenant_id = ${tenantId} AND guest_name = 'Torneo Reintento'
    `
    expect(rows[0]?.n).toBe(2)
  })

  it('reporte por cancha: un saldado de dos canchas aparece como "Varias canchas" y la suma de byCourt cierra con el total', async () => {
    const sql = getSql()
    const courtB = await insertCourt(sql, tenantId)
    const date = addDays(artTodayStr(), 60)
    const insertBooking = async (court: string): Promise<string> => {
      const [b] = await sql<{ id: string }[]>`
        INSERT INTO bookings (
          tenant_id, court_id, date, time_start, time_end, starts_at, ends_at,
          price_snapshot, deposit_amount, deposit_status, payment_method, status
        )
        VALUES (
          ${tenantId}, ${court}, ${date}, '07:00', '08:00',
          (${date}::date + TIME '07:00') AT TIME ZONE 'UTC',
          (${date}::date + TIME '08:00') AT TIME ZONE 'UTC',
          1000000, 0, 'not_required', NULL, 'confirmed'::booking_status
        )
        RETURNING id
      `
      return b!.id
    }
    const idA = await insertBooking(courtId)
    const idB = await insertBooking(courtB)

    const openingHours = {
      mon: { open: '08:00', close: '23:00' },
      tue: { open: '08:00', close: '23:00' },
      wed: { open: '08:00', close: '23:00' },
      thu: { open: '08:00', close: '23:00' },
      fri: { open: '08:00', close: '23:00' },
      sat: { open: '08:00', close: '23:00' },
      sun: { open: '08:00', close: '23:00' },
    }
    const month = artTodayStr().slice(0, 7)
    const before = await getRevenueReport(tenantId, month, openingHours)

    await withTenantContext(tenantId, (tx) =>
      settleBookingsBatch(
        tenantId,
        staffId,
        {
          bookingIds: [idA, idB],
          paymentOrigin: 'caja',
          amount: 2_000_000,
          charges: [{ amount: 2_000_000, method: 'cash' }],
          clientIdempotencyKey: randomUUID(),
        },
        tx,
      ),
    )

    const after = await getRevenueReport(tenantId, month, openingHours)
    const sumCourts = (r: typeof after) => r.byCourt.reduce((acc, c) => acc + c.income, 0)
    const multi = (r: typeof after) => r.byCourt.find((c) => c.multiCourt)?.income ?? 0

    expect(after.income - before.income).toBe(2_000_000)
    expect(sumCourts(after) - sumCourts(before)).toBe(2_000_000)
    expect(multi(after) - multi(before)).toBe(2_000_000)
    expect(after.byCourt.find((c) => c.multiCourt)?.courtName).toBe('Varias canchas')
  })

  it('el worker de fijos asigna cobertura a un turno nuevo dentro de un mes saldado', async () => {
    const sql = getSql()
    const startsOn = addDays(artTodayStr(), 2)
    const firstYm = startsOn.slice(0, 7)

    const { abonado } = await withTenantContext(tenantId, (tx) =>
      createAbonado(
        tenantId,
        staffId,
        {
          courtId,
          contactName: 'Escuelita Worker',
          dayOfWeek: dayOfWeekOf(startsOn),
          timeStart: '13:00',
          timeEnd: '14:00',
          pricePerSession: 0,
          billingMode: 'monthly',
          agreedAmount: 100_000_00,
          startsOn,
          initialSettlement: {
            kind: 'monthly',
            paymentOrigin: 'already_settled',
            amount: 100_000_00,
            month: firstYm,
          },
        },
        tx,
      ),
    )

    // El worker solo genera hacia adelante desde el último turno: sin turnos futuros arranca
    // desde el inicio y el primero (dentro del mes ya saldado) vuelve como turno nuevo.
    await sql`DELETE FROM bookings WHERE abonado_id = ${abonado.id}`
    const gone = await sql<{ n: number }[]>`
      SELECT COUNT(*)::int AS n FROM bookings WHERE abonado_id = ${abonado.id}
    `
    expect(gone[0]?.n).toBe(0)

    await runRollingSlotGeneration()

    const regenerated = await sql<{ settlement_id: string | null }[]>`
      SELECT settlement_id FROM bookings
      WHERE abonado_id = ${abonado.id} AND date = ${startsOn} AND status = 'confirmed'
    `
    expect(regenerated).toHaveLength(1)
    expect(regenerated[0]?.settlement_id).not.toBeNull()
  })
})

// `voidSettlement` solo puede soltar turnos confirmados y jugados: a un ausente o cancelado
// el trigger de turnos terminales no lo deja tocar y queda atado al saldado anulado.
describe('turnos que quedan atados a un saldado anulado', () => {
  let voidCourtId: string

  beforeAll(async () => {
    voidCourtId = await insertCourt(getSql(), tenantId)
  })

  /** Turno confirmado a `dayOffset` días de hoy (negativo = ya se jugó). */
  async function insertConfirmed(dayOffset: number, playerOfBooking: string | null = null) {
    const date = addDays(artTodayStr(), dayOffset)
    const [b] = await getSql()<{ id: string }[]>`
      INSERT INTO bookings (
        tenant_id, court_id, player_id, date, time_start, time_end, starts_at, ends_at,
        price_snapshot, deposit_amount, deposit_status, payment_method, status
      )
      VALUES (
        ${tenantId}, ${voidCourtId}, ${playerOfBooking}, ${date}, '07:00', '08:00',
        NOW() + make_interval(days => ${dayOffset}::int, hours => -2),
        NOW() + make_interval(days => ${dayOffset}::int, hours => -1),
        100000, 0, 'not_required', NULL, 'confirmed'::booking_status
      )
      RETURNING id
    `
    return { id: b!.id, date }
  }

  const settle = (...bookingIds: string[]) =>
    withTenantContext(tenantId, (tx) =>
      settleBookingsBatch(
        tenantId,
        staffId,
        { bookingIds, paymentOrigin: 'already_settled', amount: 0 },
        tx,
      ),
    ).then((outcome) => outcome.settlement.id)

  const markNoShow = (id: string) =>
    withTenantContext(tenantId, (tx) => handleNoShow(id, staffId, tx))
  const revert = (id: string) =>
    withTenantContext(tenantId, (tx) => handleNoShowRevert(id, staffId, tx))
  const undo = (settlementId: string) =>
    withTenantContext(tenantId, (tx) => voidSettlement(tenantId, settlementId, staffId, tx))

  /** Con el rol de la app: los locks nuevos piden sus permisos y policies. */
  const asAppRole = (run: (tx: DbTx) => Promise<unknown>) =>
    withTenantContext(tenantId, async (tx) => {
      await tx.execute(drizzleSql`SET LOCAL ROLE turnogol_app`)
      await run(tx)
    })

  async function linkOf(bookingId: string): Promise<string | null> {
    const [row] = await getSql()<{ settlement_id: string | null }[]>`
      SELECT settlement_id FROM bookings WHERE id = ${bookingId}
    `
    return row!.settlement_id
  }

  /**
   * Anula `settlementId` en una transacción que queda abierta, arranca `other` en otra y
   * recién commitea la anulación cuando `other` terminó o quedó esperando un lock.
   */
  async function raceAgainstOpenVoid(settlementId: string, other: () => Promise<unknown>) {
    const voided = Promise.withResolvers<number>()
    const commit = Promise.withResolvers<void>()
    const voiding = withTenantContext(tenantId, async (tx) => {
      await voidSettlement(tenantId, settlementId, staffId, tx)
      const [me] = (await tx.execute(drizzleSql`SELECT pg_backend_pid() AS pid`)) as unknown as [
        { pid: number },
      ]
      voided.resolve(me.pid)
      await commit.promise
    })
    let second: Promise<unknown> = Promise.resolve()
    try {
      const voidingPid = (await Promise.race([voided.promise, voiding])) as number
      let settled = false
      second = other()
      const markSettled = () => {
        settled = true
      }
      second.then(markSettled, markSettled)
      await vi.waitFor(
        async () => {
          if (settled) return
          // Solo cuenta quien está esperando a ESTA anulación.
          const [row] = await getSql()<{ n: number }[]>`
            SELECT COUNT(*)::int AS n FROM pg_stat_activity
            WHERE ${voidingPid}::int = ANY(pg_blocking_pids(pid))
          `
          expect(row!.n).toBeGreaterThan(0)
        },
        { timeout: 5_000, interval: 25 },
      )
    } finally {
      commit.resolve()
    }
    await Promise.all([voiding, second])
  }

  async function createSettledMonthly(timeStart: string, timeEnd: string) {
    const startsOn = addDays(artTodayStr(), 2)
    const { abonado } = await withTenantContext(tenantId, (tx) =>
      createAbonado(
        tenantId,
        staffId,
        {
          courtId: voidCourtId,
          contactName: 'Mes en carrera',
          dayOfWeek: dayOfWeekOf(startsOn),
          timeStart,
          timeEnd,
          pricePerSession: 0,
          billingMode: 'monthly',
          agreedAmount: 100_000_00,
          startsOn,
          initialSettlement: {
            kind: 'monthly',
            paymentOrigin: 'already_settled',
            amount: 0,
            month: startsOn.slice(0, 7),
          },
        },
        tx,
      ),
    )
    const [first] = await getSql()<{ id: string; settlement_id: string }[]>`
      SELECT id, settlement_id FROM bookings
      WHERE abonado_id = ${abonado.id} AND settlement_id IS NOT NULL
      ORDER BY starts_at ASC LIMIT 1
    `
    return { abonadoId: abonado.id, bookingId: first!.id, settlementId: first!.settlement_id }
  }

  it('deshacer la ausencia de un turno cuyo saldado se anuló lo deja por cobrar', async () => {
    const { id } = await insertConfirmed(-2)
    const settlementId = await settle(id)
    await markNoShow(id)
    await asAppRole((tx) => voidSettlement(tenantId, settlementId, staffId, tx))
    // La anulación no puede tocar un ausente: sigue atado, y es lo esperado.
    expect(await linkOf(id)).toBe(settlementId)

    await asAppRole((tx) => handleNoShowRevert(id, staffId, tx))

    expect(await linkOf(id)).toBeNull()
    const debts = await withTenantContext(tenantId, (tx) => getDebts(tenantId, tx))
    expect(debts.find((d) => d.id === id)?.pending).toBe(100000)
    await expect(settle(id)).resolves.toEqual(expect.any(String))
  })

  it('deshacer la ausencia con el saldado vigente lo conserva', async () => {
    const { id } = await insertConfirmed(-3)
    const settlementId = await settle(id)
    await markNoShow(id)

    await revert(id)

    expect(await linkOf(id)).toBe(settlementId)
    const debts = await withTenantContext(tenantId, (tx) => getDebts(tenantId, tx))
    expect(debts.some((d) => d.id === id)).toBe(false)
  })

  it('deshacer la ausencia mientras se está anulando el saldado también suelta el turno', async () => {
    const { id } = await insertConfirmed(-4)
    const settlementId = await settle(id)
    await markNoShow(id)

    await raceAgainstOpenVoid(settlementId, () => revert(id))

    expect(await linkOf(id)).toBeNull()
  })

  it('la cobertura de un turno fijo no ata turnos a un mes que se está anulando', async () => {
    const monthly = await createSettledMonthly('09:00', '10:00')
    // Como un turno recién generado: confirmado y todavía sin cubrir.
    const uncover = () =>
      getSql()`UPDATE bookings SET settlement_id = NULL WHERE id = ${monthly.bookingId}`
    const cover = () =>
      withTenantContext(tenantId, (tx) =>
        assignSettlementCoverageForAbonado(tenantId, monthly.abonadoId, tx),
      )
    await uncover()
    // Control: sin anulación en curso, la cobertura sí lo ata.
    expect(await cover()).toContain(monthly.bookingId)
    await uncover()

    await raceAgainstOpenVoid(monthly.settlementId, cover)

    const [row] = await getSql()<{ n: number }[]>`
      SELECT COUNT(*)::int AS n FROM bookings WHERE settlement_id = ${monthly.settlementId}
    `
    expect(row!.n).toBe(0)
  })

  it.each([
    ['confirmed', -6],
    ['completed', -7],
  ] as const)(
    'un turno %s que ya había quedado atado a un saldado anulado se muestra como lo leen los cobros',
    async (status, dayOffset) => {
      const { id, date } = await insertConfirmed(dayOffset)
      await getSql()`UPDATE bookings SET status = ${status}::booking_status WHERE id = ${id}`
      const settlementId = await settle(id)
      // Dato como el que podía dejar el código anterior: anulado y todavía atado.
      await getSql()`UPDATE booking_settlements SET voided_at = NOW() WHERE id = ${settlementId}`

      await withTenantContext(tenantId, async (tx) => {
        expect(await getBookingDetail(tenantId, id, tx)).toMatchObject({ status, settlementId })
        const grid = await listDayGridBookings(tenantId, date, tx)
        expect(grid.find((r) => r.id === id)).toMatchObject({ settlementId, pending: 0 })
      })
    },
  )

  it('las pantallas no muestran como saldado un ausente ni un cancelado de un saldado anulado', async () => {
    const absent = await insertConfirmed(-5, playerId)
    const canceled = await insertConfirmed(5, playerId)
    const settlementId = await settle(absent.id, canceled.id)
    await markNoShow(absent.id)
    await withTenantContext(tenantId, (tx) =>
      cancelByAdmin(canceled.id, staffId, 'reschedule', 'jugador', tx),
    )

    vi.doMock('@/server/middleware/with-tenant', () => ({
      withTenant:
        (handler: (req: NextRequest, user: unknown, tx: unknown) => Promise<Response>) =>
        (req: NextRequest) =>
          withTenantContext(tenantId, (tx) => handler(req, { tenantId }, tx)),
    }))
    const { GET } = await import('@/app/api/bookings/route')
    vi.doUnmock('@/server/middleware/with-tenant')
    const apiSettlementOf = async (booking: { id: string; date: string }) => {
      const url = `http://localhost/api/bookings?date=${booking.date}&limit=200`
      const res = await (GET as unknown as (req: NextRequest) => Promise<Response>)(
        new NextRequest(url),
      )
      const body = (await res.json()) as {
        data: Array<{ id: string; settlement_id: string | null }>
      }
      return body.data.find((r) => r.id === booking.id)?.settlement_id
    }

    /** Lo que cada pantalla informa como saldado para los dos turnos. */
    const readScreens = async () => {
      const db = await withTenantContext(tenantId, async (tx) => {
        const now = new Date()
        const past = await listTenantBookings(tenantId, { scope: 'pasados', now }, tx)
        const upcoming = await listTenantBookings(
          tenantId,
          { scope: 'proximos', now, status: 'canceladas' },
          tx,
        )
        const grid = await listDayGridBookings(tenantId, absent.date, tx)
        const exported = await listBookingsForExport(tenantId, null, tx)
        const history = await getPlayerBookingHistory(tenantId, playerId, tx)
        return {
          detailAbsent: (await getBookingDetail(tenantId, absent.id, tx))?.settlementId,
          detailCanceled: (await getBookingDetail(tenantId, canceled.id, tx))?.settlementId,
          listAbsent: past.rows.find((r) => r.id === absent.id)?.settlementId,
          listCanceled: upcoming.rows.find((r) => r.id === canceled.id)?.settlementId,
          gridAbsent: grid.find((r) => r.id === absent.id)?.settlementId,
          exportAbsent: exported.rows.find((r) => r.id === absent.id)?.settlementId,
          exportCanceled: exported.rows.find((r) => r.id === canceled.id)?.settlementId,
          // El historial no expone el vínculo: se lee en el saldo.
          historyPendingAbsent: history.find((r) => r.id === absent.id)?.pending,
        }
      })
      return {
        ...db,
        apiAbsent: await apiSettlementOf(absent),
        apiCanceled: await apiSettlementOf(canceled),
      }
    }
    const everyScreen = (link: string | null, historyPendingAbsent: number) => ({
      detailAbsent: link,
      detailCanceled: link,
      listAbsent: link,
      listCanceled: link,
      gridAbsent: link,
      exportAbsent: link,
      exportCanceled: link,
      historyPendingAbsent,
      apiAbsent: link,
      apiCanceled: link,
    })

    // Control: con el saldado vigente todas lo informan.
    expect(await readScreens()).toEqual(everyScreen(settlementId, 0))

    await undo(settlementId)

    expect(await linkOf(absent.id)).toBe(settlementId)
    expect(await linkOf(canceled.id)).toBe(settlementId)
    expect(await readScreens()).toEqual(everyScreen(null, 100000))
  })
})
