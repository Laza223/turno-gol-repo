/**
 * "Se busca" desde el panel (migr. 150), medido con el ROL REAL de la app: lo que protege acá es el
 * WhatsApp de una persona que no tiene cuenta. Carreras con dos conexiones: publicar dos veces a la
 * vez y anotarse el último lugar.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sql } from 'drizzle-orm'
import {
  closeSql,
  getDb,
  getSql,
  getWorkerSql,
  withPlayerContext,
  withTenantContext,
} from '@/shared/db/client'
import { MatchCallError } from '@/modules/match-calls/match-call.errors'
import {
  closeMatchCall,
  closeMatchCallAsRequester,
  getMatchCallContact,
  getMatchCallDetail,
  getPublicMatchCall,
  getRequesterCall,
  joinMatchCall,
  leaveMatchCall,
  listMatchCallFeed,
  openMatchCallsByBooking,
  publishMatchCall,
  removeRequesterNumber,
} from '@/modules/match-calls/match-call.service'
import { anonymizePlayer } from '@/modules/players/player.anonymization'
import { runDataRetentionCleanup } from '@/shared/jobs/workers/data-retention-cleanup.worker'
import { clearFeatureFlagCache } from '@/shared/feature-flags'
import { adminSql } from '../helpers/admin-db'
import { insertBooking, insertCourt } from '../helpers/factories'
import {
  cleanupAll,
  createTestPlayer,
  createTestStaffUser,
  createTestTenant,
  linkPlayerToTenant,
  type TestTenant,
} from '../helpers/tenant'

const APP_TEST_PASSWORD = 'turnogol_app_match_calls'
const DEFAULT_URL = 'postgres://postgres:postgres@127.0.0.1:54322/postgres'
const PHONE = '+54 9 2323 55-0142'
const DIGITS = '5492323550142'

const saved: Record<string, string | undefined> = {}
let prevAppVerifier: string | null = null
let appCouldLoginBefore = false
let tenant: TestTenant
let other: TestTenant
let staffId: string

beforeAll(async () => {
  getSql()
  getWorkerSql()
  await closeSql()
  for (const key of [
    'DATABASE_URL',
    'TEST_ADMIN_DATABASE_URL',
    'WORKER_DATABASE_URL',
    'IMPERSONATION_COOKIE_SECRET',
  ]) {
    saved[key] = process.env[key]
  }
  const original = process.env.DATABASE_URL ?? DEFAULT_URL
  process.env.TEST_ADMIN_DATABASE_URL = original
  // Firma el link privado de quien lo pidió.
  process.env.IMPERSONATION_COOKIE_SECRET ||= 'secreto-de-prueba-match-calls'
  // La limpieza y la baja corren en el pool worker, que acá sigue siendo el dueño de la base.
  process.env.WORKER_DATABASE_URL = process.env.WORKER_DATABASE_URL || original

  const su = adminSql()
  const [before] = await su<Array<{ can_login: boolean; verifier: string | null }>>`
    SELECT rolcanlogin AS can_login, rolpassword AS verifier
    FROM pg_authid WHERE rolname = 'turnogol_app'
  `
  appCouldLoginBefore = before?.can_login === true
  prevAppVerifier = before?.verifier ?? null
  await su.unsafe(`ALTER ROLE turnogol_app LOGIN PASSWORD '${APP_TEST_PASSWORD}'`)
  const appUrl = new URL(original)
  appUrl.username = 'turnogol_app'
  appUrl.password = APP_TEST_PASSWORD
  process.env.DATABASE_URL = appUrl.toString()

  await cleanupAll(su)
  await su`INSERT INTO feature_flags (key, value, tenant_id) VALUES ('match_calls', true, NULL)`
  clearFeatureFlagCache()
  tenant = await createTestTenant(su, { name: 'Complejo Uno' })
  other = await createTestTenant(su, { name: 'Complejo Dos' })
  staffId = (await createTestStaffUser(su)).id
}, 60_000)

afterAll(async () => {
  await closeSql()
  const su = adminSql()
  await cleanupAll(su)
  if (appCouldLoginBefore && prevAppVerifier) {
    await su.unsafe(
      `ALTER ROLE turnogol_app LOGIN PASSWORD '${prevAppVerifier.replaceAll("'", "''")}'`,
    )
  } else {
    await su.unsafe('ALTER ROLE turnogol_app NOLOGIN')
    await su.unsafe('ALTER ROLE turnogol_app PASSWORD NULL')
  }
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
}, 60_000)

// ─── Ayudas ─────────────────────────────────────────────────────────────────

const rival = { kind: 'rival', playersWanted: null } as const

/** Un turno confirmado dentro de una semana, cada uno en su cancha. */
async function booking(over: Partial<Parameters<typeof insertBooking>[1]> = {}): Promise<string> {
  const su = adminSql()
  const tenantId = over.tenantId ?? tenant.id
  return insertBooking(su, {
    courtId: await insertCourt(su, tenantId),
    status: 'confirmed',
    ...over,
    tenantId,
  })
}

const publish = (bookingId: string, over: Record<string, unknown> = {}, tenantId = tenant.id) =>
  withTenantContext(tenantId, (tx) =>
    publishMatchCall(tenantId, staffId, { bookingId, phone: PHONE, ...rival, ...over }, tx),
  )

const player = async () => (await createTestPlayer(adminSql())).id

async function open(
  over: Record<string, unknown> = {},
): Promise<{ id: string; bookingId: string }> {
  const bookingId = await booking()
  return { id: (await publish(bookingId, over)).id, bookingId }
}

async function codeOf(p: Promise<unknown>): Promise<string> {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  )
  if (!err) throw new Error('la operación debía fallar y salió bien')
  if (err instanceof MatchCallError) return err.code
  throw err
}

async function pgCode(p: Promise<unknown>): Promise<string | undefined> {
  const err = (await p.then(
    () => null,
    (e: unknown) => e,
  )) as { code?: string; cause?: { code?: string } } | null
  return err?.code ?? err?.cause?.code
}

const contactRows = (id: string) =>
  adminSql()<{ whatsapp_digits: string }[]>`
    SELECT whatsapp_digits FROM match_call_contacts WHERE call_id = ${id}
  `

// ─── Publicar ───────────────────────────────────────────────────────────────

describe('publicar', () => {
  it('guarda el aviso y el número, y lo audita sin el número', async () => {
    const { id, bookingId } = await open()
    expect((await contactRows(id))[0]?.whatsapp_digits).toBe(DIGITS)
    const [log] = await adminSql()<{ actor_id: string; metadata: Record<string, unknown> }[]>`
      SELECT actor_id, metadata FROM audit_logs
      WHERE action = 'match_call.published' AND resource_id = ${bookingId}
    `
    expect(log).toEqual({
      actor_id: staffId,
      metadata: { kind: 'rival', withRequesterNumber: true },
    })
  })

  it('dos puestos a la vez dejan un solo aviso', async () => {
    const bookingId = await booking()
    const results = await Promise.all([publish(bookingId), publish(bookingId), publish(bookingId)])
    expect(new Set(results.map((r) => r.id)).size).toBe(1)
    expect(results.filter((r) => r.created)).toHaveLength(1)
  })

  it.each(['pending_payment', 'completed', 'no_show'])(
    'no publica un turno en %s',
    async (status) => {
      const bookingId = await booking({ status })
      expect(await codeOf(publish(bookingId))).toBe('match_call_booking')
    },
  )

  it('no publica un turno que ya empezó', async () => {
    const bookingId = await booking({ date: '2026-01-10' })
    expect(await codeOf(publish(bookingId))).toBe('match_call_booking')
  })

  it('no publica el turno de otro complejo', async () => {
    const bookingId = await booking({ tenantId: other.id })
    expect(await codeOf(publish(bookingId))).toBe('match_call_booking')
  })

  it('frena un número que no se puede marcar', async () => {
    expect(await codeOf(publish(await booking(), { phone: '123' }))).toBe('match_call_phone')
  })

  it('si el turno se movió, el aviso viejo deja de valer y se puede publicar de nuevo', async () => {
    const { id, bookingId } = await open()
    await adminSql()`
      UPDATE bookings SET starts_at = starts_at + interval '1 hour', ends_at = ends_at + interval '1 hour'
      WHERE id = ${bookingId}
    `
    expect((await getPublicMatchCall(id))?.isOpen).toBe(false)
    const next = await publish(bookingId)
    expect(next.created).toBe(true)
    expect(next.id).not.toBe(id)
    expect(await contactRows(id)).toHaveLength(0)
  })

  it('si el turno se cancela, el aviso se cierra solo', async () => {
    const { id, bookingId } = await open()
    await adminSql()`UPDATE bookings SET status = 'canceled_no_refund' WHERE id = ${bookingId}`
    expect((await getPublicMatchCall(id))?.isOpen).toBe(false)
  })

  it('la Grilla marca solo los avisos abiertos de su complejo', async () => {
    const a = await open()
    const b = await open({ kind: 'players', playersWanted: 3 })
    await withTenantContext(tenant.id, (tx) => closeMatchCall(tenant.id, a.id, tx))
    const ids = [a.bookingId, b.bookingId]
    const own = await withTenantContext(tenant.id, (tx) =>
      openMatchCallsByBooking(tenant.id, ids, tx),
    )
    expect([...own]).toEqual([[b.bookingId, { id: b.id, kind: 'players', playersWanted: 3 }]])
    const foreign = await withTenantContext(other.id, (tx) =>
      openMatchCallsByBooking(other.id, ids, tx),
    )
    expect(foreign.size).toBe(0)

    // Apagado (o sin la migración): la Grilla y Hoy cargan igual, sin tocar las tablas.
    await adminSql()`UPDATE feature_flags SET value = false WHERE key = 'match_calls'`
    clearFeatureFlagCache()
    const off = await withTenantContext(tenant.id, (tx) =>
      openMatchCallsByBooking(tenant.id, ids, tx),
    )
    expect(off.size).toBe(0)
    await adminSql()`UPDATE feature_flags SET value = true WHERE key = 'match_calls'`
    clearFeatureFlagCache()
  })
})

// ─── El número ──────────────────────────────────────────────────────────────

describe('el WhatsApp de quien lo pidió', () => {
  it('no aparece en nada público', async () => {
    const { id } = await open()
    const page = await getPublicMatchCall(id)
    const feed = await listMatchCallFeed(tenant.id, 50)
    expect(page).not.toBeNull()
    expect(feed.map((c) => c.id)).toContain(id)
    expect(JSON.stringify([page, feed])).not.toContain('550142')
  })

  it('sin sesión, sin anotarse o después de bajarse no se consigue', async () => {
    const { id } = await open()
    const p = await player()
    const [anon] = (await getDb().execute(
      sql`SELECT count(*)::int AS n FROM match_call_contact(${id}::uuid)`,
    )) as unknown as Array<{ n: number }>
    expect(anon?.n).toBe(0)
    expect(await getMatchCallContact(p, id, 'hola')).toBeNull()

    await joinMatchCall(p, id)
    const contact = await getMatchCallContact(p, id, 'hola')
    expect(contact).toMatchObject({ toTenant: false })
    expect(contact?.whatsappUrl).toContain(DIGITS)

    await leaveMatchCall(p, id)
    expect(await getMatchCallContact(p, id, 'hola')).toBeNull()
  })

  it('un jugador no puede leer las tablas, ni la suya', async () => {
    const { id } = await open()
    const p = await player()
    await joinMatchCall(p, id)
    const rows = await withPlayerContext(p, async (tx) => [
      ...((await tx.execute(sql`SELECT call_id FROM match_call_contacts`)) as unknown as unknown[]),
      ...((await tx.execute(sql`SELECT id FROM match_call_signups`)) as unknown as unknown[]),
    ])
    expect(rows).toEqual([])
  })

  it('el complejo ve cuántos se anotaron pero no puede leer quiénes', async () => {
    const { id, bookingId } = await open()
    await joinMatchCall(await player(), id)
    await joinMatchCall(await player(), id)
    const detail = await withTenantContext(tenant.id, (tx) =>
      getMatchCallDetail({ id: tenant.id, slug: tenant.slug }, bookingId, tx),
    )
    expect(detail?.call).toMatchObject({ id, signups: 2 })
    expect(detail?.call?.requesterWhatsappUrl).toContain(DIGITS)
    expect(
      await pgCode(
        withTenantContext(tenant.id, (tx) =>
          tx.execute(sql`SELECT player_id FROM match_call_signups`),
        ),
      ),
    ).toBe('42501')
  })

  it('otro complejo no lo lee ni lo cierra', async () => {
    const { id, bookingId } = await open()
    const foreign = await withTenantContext(other.id, async (tx) => ({
      rows: (await tx.execute(
        sql`SELECT whatsapp_digits FROM match_call_contacts`,
      )) as unknown as unknown[],
      detail: await getMatchCallDetail({ id: other.id, slug: other.slug }, bookingId, tx),
      closed: await closeMatchCall(other.id, id, tx),
    }))
    expect(foreign.rows).toHaveLength(0)
    expect(foreign.detail).toBeNull()
    expect(foreign.closed).toBe(false)
    expect((await getPublicMatchCall(id))?.isOpen).toBe(true)
  })

  it('al cerrar se borra y quien se había anotado deja de verlo', async () => {
    const { id } = await open()
    const p = await player()
    await joinMatchCall(p, id)
    expect(await closeMatchCallAsRequester(tenant.id, id)).toBe(true)
    expect(await closeMatchCallAsRequester(tenant.id, id)).toBe(false)
    expect(await contactRows(id)).toHaveLength(0)
    expect(await getMatchCallContact(p, id, 'hola')).toBeNull()
  })

  it('quien lo pidió puede sacar su número: el aviso sigue y le escriben al complejo', async () => {
    const { id } = await open()
    const p = await player()
    await joinMatchCall(p, id)
    expect(await getRequesterCall(tenant.id, id)).toMatchObject({
      isOpen: true,
      signups: 1,
      numberEnding: '0142',
    })
    await removeRequesterNumber(tenant.id, id)
    expect(await getRequesterCall(tenant.id, id)).toMatchObject({
      isOpen: true,
      numberEnding: null,
    })
    expect(await getMatchCallContact(p, id, 'hola')).toMatchObject({ toTenant: true })
  })
})

// ─── Anotarse ───────────────────────────────────────────────────────────────

describe('anotarse', () => {
  it('el último lugar no lo ocupan dos a la vez', async () => {
    const { id } = await open()
    const ids = await Promise.all(Array.from({ length: 12 }, player))
    const results = await Promise.allSettled(ids.map((p) => joinMatchCall(p, id)))
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(10)
    expect((await getPublicMatchCall(id))?.isFull).toBe(true)
    const rejected = results.find((r) => r.status === 'rejected')
    expect((rejected?.reason as MatchCallError).code).toBe('match_call_full')
  })

  it('bajarse y volver no suma un lugar', async () => {
    const { id } = await open()
    const p = await player()
    await joinMatchCall(p, id)
    await joinMatchCall(p, id)
    await leaveMatchCall(p, id)
    await joinMatchCall(p, id)
    expect((await getPublicMatchCall(id, p))?.viewer).toBe('joined')
    const [row] = await adminSql()<{ n: number }[]>`
      SELECT count(*)::int AS n FROM match_call_signups WHERE call_id = ${id}
    `
    expect(row?.n).toBe(1)
  })

  it('quien se bajó de un aviso completo puede volver', async () => {
    const { id } = await open()
    const ids = await Promise.all(Array.from({ length: 10 }, player))
    for (const p of ids) await joinMatchCall(p, id)
    await leaveMatchCall(ids[0]!, id)
    expect(await getPublicMatchCall(id, ids[0])).toMatchObject({ isFull: true, viewer: 'left' })
    await joinMatchCall(ids[0]!, id)
    expect((await getPublicMatchCall(id, ids[0]))?.viewer).toBe('joined')
  })

  it('hasta 5 avisos por persona, contando los que dejó', async () => {
    const p = await player()
    for (let i = 0; i < 5; i++) await joinMatchCall(p, (await open()).id)
    expect(await codeOf(joinMatchCall(p, (await open()).id))).toBe('match_call_limit')
  })

  it('no se anota el dueño del turno, un baneado del complejo ni nadie en uno cerrado', async () => {
    const owner = await player()
    const bookingId = await booking({ playerId: owner })
    const { id } = await publish(bookingId)
    expect((await getPublicMatchCall(id, owner))?.viewer).toBe('own')
    expect(await codeOf(joinMatchCall(owner, id))).toBe('match_call_own')

    // Solo la baja que puso una persona del complejo. La automática por ausencias frena reservar
    // online, no jugar con otros: la misma regla que RIVAL (`rival_is_banned`).
    const [banned, absent] = [await player(), await player()]
    await adminSql()`
      INSERT INTO tenant_player_bans (tenant_id, player_id, reason, banned_until, banned_by)
      VALUES (${tenant.id}, ${banned}, 'conducta', now() + interval '7 days', ${staffId}),
             (${tenant.id}, ${absent}, 'ausencias', now() + interval '7 days', NULL)
    `
    expect(await codeOf(joinMatchCall(banned, id))).toBe('match_call_banned')
    await joinMatchCall(absent, id)

    await withTenantContext(tenant.id, (tx) => closeMatchCall(tenant.id, id, tx))
    expect(await codeOf(joinMatchCall(await player(), id))).toBe('match_call_closed')
  })

  it('el mensaje de error de la base llega traducido', async () => {
    expect(await codeOf(joinMatchCall(await player(), crypto.randomUUID()))).toBe(
      'match_call_not_found',
    )
  })
})

// ─── Datos personales ───────────────────────────────────────────────────────

describe('borrado', () => {
  it('la baja de cuenta borra en qué se anotó y su número en los avisos de sus turnos', async () => {
    const p = await player()
    await linkPlayerToTenant(adminSql(), tenant.id, p)
    const own = await publish(await booking({ playerId: p }))
    const joined = await open()
    await joinMatchCall(p, joined.id)
    await anonymizePlayer(p)
    expect(await contactRows(own.id)).toHaveLength(0)
    expect(await contactRows(joined.id)).toHaveLength(1)
    const rows = await adminSql()`SELECT 1 FROM match_call_signups WHERE player_id = ${p}`
    expect(rows).toHaveLength(0)
  })

  it('la limpieza borra el número de lo que terminó y todo a los 30 días', async () => {
    const su = adminSql()
    const live = await open()
    const past = await open()
    const canceled = await open()
    const old = await open()
    await joinMatchCall(await player(), old.id)
    await su`UPDATE match_calls SET starts_at = now() - interval '1 hour' WHERE id = ${past.id}`
    await su`UPDATE bookings SET status = 'canceled_no_refund' WHERE id = ${canceled.bookingId}`
    await su`UPDATE match_calls SET starts_at = now() - interval '31 days' WHERE id = ${old.id}`

    await runDataRetentionCleanup()

    expect(await contactRows(live.id)).toHaveLength(1)
    expect(await contactRows(past.id)).toHaveLength(0)
    expect(await contactRows(canceled.id)).toHaveLength(0)
    const left = await su`SELECT id FROM match_calls WHERE id IN (${past.id}, ${old.id})`
    expect(left.map((r) => r.id)).toEqual([past.id])
    expect(await su`SELECT 1 FROM match_call_signups WHERE call_id = ${old.id}`).toHaveLength(0)
  })
})
