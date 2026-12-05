import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeSql, getSql, withTenantContext } from '@/shared/db/client'
import { editBooking } from '@/modules/bookings/booking.edit'
import { addDays, artTodayStr } from '@/shared/dates/art'
import { buildWhatsappUrl } from '@/lib/whatsapp'
import { adminSql } from '../helpers/admin-db'
import {
  cleanupAll,
  createTestStaffUser,
  createTestTenant,
  ensureRoles,
  linkStaffToTenant,
} from '../helpers/tenant'
import { insertCourt, insertWhatsappChat } from '../helpers/factories'

/**
 * Migración 124: las reservas viejas del bot guardaron el teléfono sin `+` y el
 * panel las leía como argentinas. Se siembran filas como las dejaba el código
 * anterior y se corre el archivo SQL real.
 */

const migration = readFileSync('src/shared/db/migrations/124_whatsapp_guest_phone_plus.sql', 'utf8')

let tenantId: string
let courtId: string
let staffId: string
let nextDay = 3

type Row = { guest_phone: string | null; status: string; updated_at: string }

/** Reserva con el teléfono tal como quedó guardado. Un día por fila: sin solapes. */
async function oldBooking(opts: {
  phone: string | null
  /** Por defecto, un chat ya purgado (sin fila en `whatsapp_chats`). `null` = no vino del bot. */
  chatId?: string | null
  status?: string
}): Promise<string> {
  const date = addDays(artTodayStr(), nextDay++)
  const rows = await adminSql()<{ id: string }[]>`
    INSERT INTO bookings (
      tenant_id, court_id, date, time_start, time_end, starts_at, ends_at,
      type, status, price_snapshot, deposit_amount, deposit_status,
      guest_name, guest_phone, whatsapp_chat_id, updated_at
    ) VALUES (
      ${tenantId}, ${courtId}, ${date}, '20:00', '21:00',
      (${date}::date + '20:00'::time) AT TIME ZONE 'America/Argentina/Buenos_Aires',
      (${date}::date + '21:00'::time) AT TIME ZONE 'America/Argentina/Buenos_Aires',
      'spontaneous', ${opts.status ?? 'confirmed'}::booking_status, 800000, 0, 'not_required',
      'Invitado', ${opts.phone}, ${opts.chatId === undefined ? randomUUID() : opts.chatId},
      NOW() - INTERVAL '10 days'
    )
    RETURNING id
  `
  return rows[0]!.id
}

async function read(id: string): Promise<Row> {
  const rows = await adminSql()<Row[]>`
    SELECT guest_phone, status::text AS status, updated_at::text AS updated_at
    FROM bookings WHERE id = ${id}
  `
  return rows[0]!
}

/** Corrección desde el panel: el service real, para que el audit tenga su forma real. */
function staffEdit(bookingId: string, input: { guestName: string; guestPhone: string }) {
  return withTenantContext(tenantId, (tx) =>
    editBooking(tenantId, staffId, { bookingId, ...input }, tx),
  )
}

const ids: Record<string, string> = {}
const before: Record<string, Row> = {}
const after: Record<string, Row> = {}

beforeAll(async () => {
  const sql = getSql()
  await ensureRoles(sql)
  await cleanupAll(sql)
  tenantId = (await createTestTenant(sql)).id
  staffId = (await createTestStaffUser(sql)).id
  await linkStaffToTenant(sql, tenantId, staffId, 'admin')
  courtId = await insertCourt(sql, tenantId)
  // Como antes de la 124: sin su trigger de alta, las filas se siembran peladas.
  await adminSql()`DROP TRIGGER IF EXISTS normalize_bot_guest_phone ON bookings`

  const liveChat = await insertWhatsappChat(sql, { tenantId, waPhone: '4512345678' })
  ids.foreignLiveChat = await oldBooking({ phone: '4512345678', chatId: liveChat })
  ids.canceled = await oldBooking({ phone: '59899000111', status: 'canceled_no_refund' })
  ids.completed = await oldBooking({ phone: '34600000000', status: 'completed' })
  ids.noShow = await oldBooking({ phone: '4915100000000', status: 'no_show' })
  ids.expired = await oldBooking({ phone: '14150000000', status: 'expired' })
  ids.argentine = await oldBooking({ phone: '5492323000000', status: 'completed' })
  ids.renamed = await oldBooking({ phone: '4915100000001' })
  await staffEdit(ids.renamed, { guestName: 'Otro nombre', guestPhone: '4915100000001' })
  ids.retyped = await oldBooking({ phone: '4915100000002' })
  await staffEdit(ids.retyped, { guestName: 'Invitado', guestPhone: '1155550000' })
  ids.staffBooking = await oldBooking({ phone: '1155550000', chatId: null })
  ids.formatted = await oldBooking({ phone: '+54 9 11 5555-0000' })
  ids.noPhone = await oldBooking({ phone: null })

  for (const [name, id] of Object.entries(ids)) before[name] = await read(id)
  await adminSql().unsafe(migration)
  for (const [name, id] of Object.entries(ids)) after[name] = await read(id)
}, 30_000)

afterAll(async () => {
  await cleanupAll(adminSql())
  await closeSql()
})

describe('124 teléfonos del bot con +', () => {
  it.each([
    ['foreignLiveChat', '+4512345678', 'https://wa.me/4512345678'],
    ['canceled', '+59899000111', 'https://wa.me/59899000111'],
    ['completed', '+34600000000', 'https://wa.me/34600000000'],
    ['noShow', '+4915100000000', 'https://wa.me/4915100000000'],
    ['expired', '+14150000000', 'https://wa.me/14150000000'],
    ['argentine', '+5492323000000', 'https://wa.me/5492323000000'],
    ['renamed', '+4915100000001', 'https://wa.me/4915100000001'],
  ])('%s: queda %s y el link va a su número', (name, phone, href) => {
    expect(after[name]!.guest_phone).toBe(phone)
    expect(buildWhatsappUrl(after[name]!.guest_phone)).toBe(href)
  })

  it('el link argentino es el mismo de antes', () => {
    expect(buildWhatsappUrl(after.argentine!.guest_phone)).toBe(
      buildWhatsappUrl(before.argentine!.guest_phone),
    )
  })

  it.each(['retyped', 'staffBooking', 'formatted', 'noPhone'])(
    '%s: lo que escribió una persona (o no hay) no se toca',
    (name) => {
      expect(after[name]!.guest_phone).toBe(before[name]!.guest_phone)
    },
  )

  it('no mueve estado ni updated_at de ninguna reserva', () => {
    for (const name of Object.keys(ids)) {
      expect(after[name]!.status, name).toBe(before[name]!.status)
      expect(after[name]!.updated_at, name).toBe(before[name]!.updated_at)
    }
  })

  it('correrla de nuevo no cambia nada', async () => {
    await adminSql().unsafe(migration)
    for (const [name, id] of Object.entries(ids)) expect(await read(id), name).toEqual(after[name])
  })

  it('un alta pelada posterior (el worker anterior) queda con +; la del staff no', async () => {
    const bot = await oldBooking({ phone: '4915100000003' })
    const staff = await oldBooking({ phone: '1155550001', chatId: null })
    expect((await read(bot)).guest_phone).toBe('+4915100000003')
    expect((await read(staff)).guest_phone).toBe('1155550001')
  })

  it('deja prendidos los triggers que apaga', async () => {
    const sql = adminSql()
    await expect(
      sql`UPDATE bookings SET guest_name = 'x' WHERE id = ${ids.completed!}`,
    ).rejects.toThrow('estado terminal')
    await sql`UPDATE bookings SET guest_name = 'x' WHERE id = ${ids.foreignLiveChat!}`
    expect((await read(ids.foreignLiveChat!)).updated_at).not.toBe(
      after.foreignLiveChat!.updated_at,
    )
  })
})
