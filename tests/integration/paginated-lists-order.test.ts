import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeSql, getSql } from '@/shared/db/client'
import { getReviewsByTenant } from '@/modules/reviews/review.service'
import { getPlayerDetail, listPlayers } from '@/modules/super-admin/players.service'
import { getTenantActivity, listTenants } from '@/modules/super-admin/tenants.service'
import { searchPublicTenants } from '@/modules/tenants/search.service'
import { artTodayStr } from '@/shared/dates/art'
import { insertBooking, insertCourt } from '../helpers/factories'
import { cleanupAll, createTestPlayer, createTestTenant, ensureRoles } from '../helpers/tenant'

/**
 * Un listado paginado con OFFSET necesita un orden total: si dos filas empatan
 * en la clave de orden, Postgres puede repartirlas distinto en cada página, y
 * una sale dos veces y otra nunca. Acá las seis filas empatan a propósito y el
 * `id` tiene que desempatar.
 */

const sql = getSql()
const ROWS = 6
const PAGE_SIZE = 2
const SAME_INSTANT = new Date().toISOString()
/** Nombre de los complejos empatados; el que junta el historial queda afuera. */
const TIED_NAME = 'Complejo Empate'

let tenantIds: string[]
let playerIds: string[]
let historyTenantId: string
let bookingPlayerId: string
const bookingIds: string[] = []
const reviewIds: string[] = []
const auditIds: string[] = []

/** Las tres páginas seguidas, como las recorre alguien que toca "siguiente". */
async function allPages(page: (index: number) => Promise<string[]>): Promise<string[]> {
  const ids: string[] = []
  for (let i = 0; i < ROWS / PAGE_SIZE; i++) ids.push(...(await page(i)))
  return ids
}

const ascending = (ids: string[]) => [...ids].sort()
const descending = (ids: string[]) => ascending(ids).reverse()

beforeAll(async () => {
  await ensureRoles(sql)
  await cleanupAll(sql)

  tenantIds = []
  for (let i = 0; i < ROWS; i++) {
    tenantIds.push((await createTestTenant(sql, { name: TIED_NAME })).id)
  }
  await sql`UPDATE tenants SET created_at = ${SAME_INSTANT}`
  // Aparte: sus canchas y reseñas le dan precio y rating, y ahí dejaría de empatar.
  historyTenantId = (await createTestTenant(sql, { name: 'Complejo Historial' })).id

  playerIds = []
  for (let i = 0; i < ROWS; i++) playerIds.push((await createTestPlayer(sql)).id)
  await sql`UPDATE players SET created_at = ${SAME_INSTANT}`

  const tenantId = historyTenantId
  const date = artTodayStr()
  bookingPlayerId = playerIds[0]!
  for (let i = 0; i < ROWS; i++) {
    // Mismo horario en seis canchas: empatan en `starts_at`.
    const courtId = await insertCourt(sql, tenantId)
    const bookingId = await insertBooking(sql, {
      tenantId,
      courtId,
      playerId: bookingPlayerId,
      date,
    })
    bookingIds.push(bookingId)

    const [review] = await sql<{ id: string }[]>`
      INSERT INTO reviews (tenant_id, player_id, booking_id, rating, created_at)
      VALUES (${tenantId}, ${bookingPlayerId}, ${bookingId}, 5, ${SAME_INSTANT})
      RETURNING id
    `
    reviewIds.push(review!.id)

    const [log] = await sql<{ id: string }[]>`
      INSERT INTO audit_logs (tenant_id, actor_id, actor_type, action, resource_type, resource_id, created_at)
      VALUES (${tenantId}, ${bookingPlayerId}, 'player', 'booking.created', 'booking', ${bookingId}, ${SAME_INSTANT})
      RETURNING id
    `
    auditIds.push(log!.id)
  }
  await sql`UPDATE bookings SET created_at = ${SAME_INSTANT}`
}, 60_000)

afterAll(async () => {
  await cleanupAll(sql)
  await closeSql()
})

describe('listados paginados: con empates, las páginas no repiten ni saltean filas', () => {
  it.each(['name', 'price', 'rating', 'distance'] as const)(
    'buscador de complejos, orden %s',
    async (sort) => {
      const ids = await allPages(async (i) => {
        const { results } = await searchPublicTenants({
          q: TIED_NAME,
          sort,
          lat: -34.6,
          lng: -58.4,
          limit: PAGE_SIZE,
          offset: i * PAGE_SIZE,
        })
        return results.map((r) => r.id)
      })
      expect(ids).toEqual(ascending(tenantIds))
    },
  )

  it('reseñas de un complejo', async () => {
    const ids = await allPages(async (i) => {
      const { reviews } = await getReviewsByTenant(historyTenantId, PAGE_SIZE, i * PAGE_SIZE)
      return reviews.map((r) => r.id)
    })
    expect(ids).toEqual(descending(reviewIds))
  })

  it('super admin: complejos', async () => {
    const ids = await allPages(async (i) => {
      const { rows } = await listTenants({ q: TIED_NAME, page: i + 1, pageSize: PAGE_SIZE })
      return rows.map((r) => r.id)
    })
    expect(ids).toEqual(descending(tenantIds))
  })

  it('super admin: actividad de un complejo', async () => {
    const ids = await allPages(async (i) => {
      const { logs } = await getTenantActivity(historyTenantId, {
        page: i + 1,
        pageSize: PAGE_SIZE,
      })
      return logs.map((l) => l.id)
    })
    expect(ids).toEqual(descending(auditIds))
  })

  it('super admin: jugadores', async () => {
    const ids = await allPages(async (i) => {
      const { rows } = await listPlayers({ filter: 'todos', page: i, pageSize: PAGE_SIZE })
      return rows.map((r) => r.id)
    })
    expect(ids).toEqual(descending(playerIds))
  })

  it('super admin: reservas de un jugador', async () => {
    const ids = await allPages(async (i) => {
      const detail = await getPlayerDetail(bookingPlayerId, { page: i, pageSize: PAGE_SIZE })
      return detail!.bookings.map((b) => b.id)
    })
    expect(ids).toEqual(descending(bookingIds))
  })
})
