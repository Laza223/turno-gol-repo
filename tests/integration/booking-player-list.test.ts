/**
 * `listPlayerBookings`: el servicio detrás de `/mis-reservas` (y de la API móvil que viene).
 *
 * Lo central: SIEMPRE filtra por `player_id`, además de la policy `player_own_bookings_select`.
 * Estos tests corren con un rol sin RLS (superusuario), así que si el filtro explícito faltara, las
 * reservas del otro jugador —del MISMO complejo— aparecerían acá. Lo que lo hace con el rol
 * restringido real es `mis-reservas-app-role.test.ts`.
 *
 * Requires a running Supabase instance con DATABASE_URL (o una base propia vía
 * TURNOGOL_TEST_ENV_FILE). Falla si la DB no está disponible: sin base no hay señal que dar.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeSql, getSql } from '@/shared/db/client'
import { listPlayerBookings, nextPlayerBooking } from '@/modules/bookings/booking.player-list'
import {
  cleanupAll,
  createTestPlayer,
  createTestTenant,
  ensureRoles,
  linkPlayerToTenant,
} from '../helpers/tenant'

const PRICING = {
  rules: [
    {
      days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
      from: '00:00',
      to: '23:00',
      price: 900000,
    },
  ],
}

/** El día ART de hoy. */
function artToday(): string {
  return new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10)
}

/** `date` a N días de hoy (negativo = pasado). */
function dayOffset(n: number): string {
  const base = new Date(`${artToday()}T12:00:00Z`)
  base.setUTCDate(base.getUTCDate() + n)
  return base.toISOString().slice(0, 10)
}

let tenantId: string
let courtId: string
let playerA: string
let playerB: string

/** N reservas de `player` en días consecutivos desde `fromOffset`. */
async function seed(player: string, n: number, fromOffset: number, status: string): Promise<void> {
  const sql = getSql()
  await sql`
    INSERT INTO bookings (
      tenant_id, court_id, player_id, date, time_start, time_end,
      starts_at, ends_at, type, status, price_snapshot, deposit_amount, deposit_status
    )
    SELECT
      ${tenantId}, ${courtId}, ${player},
      (${dayOffset(fromOffset)}::date + (i - 1)) AS d,
      '10:00'::time, '11:00'::time,
      ((${dayOffset(fromOffset)}::date + (i - 1)) + '10:00'::time)
        AT TIME ZONE 'America/Argentina/Buenos_Aires',
      ((${dayOffset(fromOffset)}::date + (i - 1)) + '11:00'::time)
        AT TIME ZONE 'America/Argentina/Buenos_Aires',
      'spontaneous', ${status}::booking_status, 900000, 0, 'not_required'
    FROM generate_series(1, ${n}) i
  `
}

const list = (playerId: string, tab: 'proximos' | 'historial', page = 0, pageSize = 20) =>
  listPlayerBookings({ playerId, tab, page, pageSize, today: artToday() })

beforeAll(async () => {
  const sql = getSql()
  await sql`SELECT 1`
  await ensureRoles(sql)
  await cleanupAll(sql)

  const tenant = await createTestTenant(sql)
  tenantId = tenant.id
  const court = await sql<{ id: string }[]>`
    INSERT INTO courts (tenant_id, name, capacity, pricing, status)
    VALUES (${tenantId}, ${'Cancha lista'}, ${10}, ${sql.json(PRICING)}, 'online')
    RETURNING id
  `
  courtId = court[0]!.id
  playerA = (await createTestPlayer(sql)).id
  playerB = (await createTestPlayer(sql)).id
  await linkPlayerToTenant(sql, tenantId, playerA)
  await linkPlayerToTenant(sql, tenantId, playerB)

  // A: 3 por jugar, 1 por jugar pendiente de seña, 2 jugadas, 1 cancelada futura (va a Historial).
  await seed(playerA, 3, 5, 'confirmed')
  await seed(playerA, 1, 20, 'pending_payment')
  await seed(playerA, 2, -10, 'completed')
  await seed(playerA, 1, 30, 'canceled_no_refund')
  // B, en el MISMO complejo: 5 por jugar y 4 jugadas. Nada de esto puede aparecerle a A.
  await seed(playerB, 5, 40, 'confirmed')
  await seed(playerB, 4, -30, 'completed')
}, 60_000)

afterAll(async () => {
  await closeSql()
})

describe('nextPlayerBooking', () => {
  it('muestra el primer turno futuro de cada jugador, incluso si comparten complejo', async () => {
    const first = await nextPlayerBooking(playerA)
    expect(first).toMatchObject({
      startsOn: dayOffset(5),
      court: 'Cancha lista',
      status: 'confirmed',
    })
    expect(first).not.toHaveProperty('price_snapshot')
    expect(await nextPlayerBooking(playerB)).toMatchObject({ startsOn: dayOffset(40) })
    expect(await nextPlayerBooking(crypto.randomUUID())).toBeNull()
  })

  it('un turno que se está jugando sigue siendo el próximo hasta que termina', async () => {
    const sql = getSql()
    const playing = (await createTestPlayer(sql)).id
    await linkPlayerToTenant(sql, tenantId, playing)
    await sql`
      INSERT INTO bookings (
        tenant_id, court_id, player_id, date, time_start, time_end,
        starts_at, ends_at, type, status, price_snapshot, deposit_amount, deposit_status
      ) VALUES (
        ${tenantId}, ${courtId}, ${playing}, ${artToday()}, '10:00', '11:00',
        now() - interval '30 minutes', now() + interval '30 minutes',
        'spontaneous', 'confirmed', 900000, 0, 'not_required'
      )
    `
    expect(await nextPlayerBooking(playing)).toMatchObject({ status: 'confirmed' })
  })
})

describe('listPlayerBookings', () => {
  it('Próximos: solo las reservas por jugar del jugador pedido', async () => {
    const r = await list(playerA, 'proximos')
    expect(r.total).toBe(4)
    expect(r.rows).toHaveLength(4)
    expect(r.rows.every((x) => ['confirmed', 'pending_payment'].includes(x.status))).toBe(true)
  })

  it('Historial: lo jugado y lo cancelado, nunca lo del otro jugador del mismo complejo', async () => {
    const r = await list(playerA, 'historial')
    expect(r.total).toBe(3)
    expect(r.rows.map((x) => x.status).sort()).toEqual([
      'canceled_no_refund',
      'completed',
      'completed',
    ])
  })

  it('el aislamiento es por player_id: cada jugador ve SOLO lo suyo', async () => {
    const a = await list(playerA, 'proximos')
    const b = await list(playerB, 'proximos')
    const idsA = new Set(a.rows.map((x) => x.id))
    expect(b.rows.some((x) => idsA.has(x.id))).toBe(false)
    expect(a.total).toBe(4)
    expect(b.total).toBe(5)
    // Y el contador de turnos por jugar tampoco mezcla.
    expect(a.upcoming).toBe(4)
    expect(b.upcoming).toBe(5)
  })

  it('un jugador sin reservas (o que no existe) recibe todo en cero, no las de otro', async () => {
    const nadie = '00000000-0000-4000-8000-000000000000'
    expect(await list(nadie, 'proximos')).toEqual({ rows: [], total: 0, upcoming: 0 })
    expect(await list(nadie, 'historial')).toEqual({ rows: [], total: 0, upcoming: 0 })
  })

  it('"turnos por jugar" no depende de la pestaña', async () => {
    expect((await list(playerA, 'historial')).upcoming).toBe(4)
    expect((await list(playerA, 'proximos')).upcoming).toBe(4)
  })

  it('pagina: el total es el de la pestaña entera y las páginas no se pisan', async () => {
    const p0 = await list(playerA, 'proximos', 0, 3)
    const p1 = await list(playerA, 'proximos', 1, 3)
    expect(p0.rows).toHaveLength(3)
    expect(p1.rows).toHaveLength(1)
    expect(p0.total).toBe(4)
    expect(p1.total).toBe(4)
    expect(new Set([...p0.rows, ...p1.rows].map((x) => x.id)).size).toBe(4)
  })

  it('página fuera de rango: sin filas y total 0 (no hay de dónde leerlo)', async () => {
    const r = await list(playerA, 'proximos', 9, 3)
    expect(r.rows).toEqual([])
    expect(r.total).toBe(0)
    expect(r.upcoming).toBe(4)
  })

  it('Próximos va de la más cercana a la más lejana; Historial, de la más nueva a la más vieja', async () => {
    const proximos = (await list(playerA, 'proximos')).rows.map((x) => x.date)
    expect(proximos).toEqual([...proximos].sort())
    const historial = (await list(playerA, 'historial')).rows.map((x) => x.date)
    expect(historial).toEqual([...historial].sort().reverse())
  })
})
