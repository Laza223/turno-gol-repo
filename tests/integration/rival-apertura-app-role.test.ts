/**
 * RIVAL — lo que falta antes de abrirlo a todos (migr. 146), con los ROLES REALES de la app y del
 * worker: nombre y apellido para encontrar un turno, soltar uno mal tomado, suspender, y los avisos
 * sin sesión con su alerta. Mismo arnés que `rival-safety-app-role.test.ts`.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { sql as drizzleSql, type SQL } from 'drizzle-orm'

vi.mock('@/modules/notifications/notification.service', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  dispatchEmail: vi.fn(async () => undefined),
}))

import { closeSql, getDb, getSql, getWorkerSql, withPlayerContext } from '@/shared/db/client'
import { rivalErrorCode } from '@/shared/db/pg-errors'
import { setBillingGateway } from '@/modules/billing/billing.gateway'
import { MockGateway } from '@/modules/payments/mp-gateway.mock'
import { anonymizePlayer } from '@/modules/players/player.anonymization'
import {
  createMatchday,
  findGridBooking,
  joinMatchday,
  linkGridBooking,
} from '@/modules/rival/matchday.service'
import { RivalError } from '@/modules/rival/rival.errors'
import { processRivalMailJob } from '@/modules/rival/rival-mail.service'
import { subscribeAlert } from '@/modules/rival/rival-alerts.service'
import { blockPerson, reportPerson } from '@/modules/rival/safety.service'
import type { PersonRef } from '@/modules/rival/safety.types'
import {
  applyToSearch,
  decideApplication,
  getSearch,
  getSearchApplicants,
  listOpenSearches,
  publishSearch,
} from '@/modules/rival/search.service'
import { getMySuspension } from '@/modules/rival/suspension.service'
import {
  liftSuspension,
  listLinkedBookings,
  listSuspensions,
  releaseBooking,
  suspendPlayer,
} from '@/modules/super-admin/rival-enforcement.service'
import { listReviewQueue, suspendReported } from '@/modules/super-admin/rival-review.service'
import { runDataRetentionCleanup } from '@/shared/jobs/workers/data-retention-cleanup.worker'
import { adminSql } from '../helpers/admin-db'
import { insertCourt } from '../helpers/factories'
import { cleanupAll, createTestPlayer, createTestTenant } from '../helpers/tenant'

const APP_TEST_PASSWORD = 'turnogol_app_rival_apertura'
const WORKER_TEST_PASSWORD = 'turnogol_worker_rival_apertura'
const DEFAULT_URL = 'postgres://postgres:postgres@127.0.0.1:54322/postgres'
const TERMS = 'rival-fase1-2026-12-26'
const PHONE = '5491122223333'
const HOUR = 3_600_000
const DAY = 24 * HOUR
const ADMIN_ID = '00000000-0000-4000-8000-0000000000aa'

type Role = 'turnogol_app' | 'turnogol_worker'
type Before = { canLogin: boolean; verifier: string | null }
const before = new Map<Role, Before>()
const prevEnv: Record<string, string | undefined> = {}
const ENV_KEYS = [
  'DATABASE_URL',
  'WORKER_DATABASE_URL',
  'TEST_ADMIN_DATABASE_URL',
  'DATABASE_POOL_MAX',
]

let tenantId: string

type Row = Record<string, unknown>

async function enableLogin(role: Role, password: string, base: string): Promise<string> {
  const su = adminSql()
  const [r] = await su<Array<{ can_login: boolean; verifier: string | null }>>`
    SELECT rolcanlogin AS can_login, rolpassword AS verifier
    FROM pg_authid WHERE rolname = ${role}`
  before.set(role, { canLogin: r?.can_login === true, verifier: r?.verifier ?? null })
  await su.unsafe(`ALTER ROLE ${role} LOGIN PASSWORD '${password}'`)
  const url = new URL(base)
  url.username = role
  url.password = password
  return url.toString()
}

async function restoreLogin(role: Role): Promise<void> {
  const su = adminSql()
  const b = before.get(role)
  if (b?.canLogin && b.verifier) {
    await su.unsafe(`ALTER ROLE ${role} LOGIN PASSWORD '${b.verifier.replaceAll("'", "''")}'`)
  } else {
    await su.unsafe(`ALTER ROLE ${role} NOLOGIN`)
    await su.unsafe(`ALTER ROLE ${role} PASSWORD NULL`)
  }
}

beforeAll(async () => {
  getSql()
  getWorkerSql()
  await closeSql()
  for (const key of ENV_KEYS) prevEnv[key] = process.env[key]
  const original = process.env.DATABASE_URL ?? DEFAULT_URL
  process.env.TEST_ADMIN_DATABASE_URL = original
  process.env.DATABASE_POOL_MAX = '30'
  const appUrl = await enableLogin('turnogol_app', APP_TEST_PASSWORD, original)
  const workerUrl = await enableLogin('turnogol_worker', WORKER_TEST_PASSWORD, original)
  process.env.DATABASE_URL = appUrl
  process.env.WORKER_DATABASE_URL = workerUrl
  setBillingGateway(new MockGateway())

  const su = adminSql()
  await cleanupAll(su)
  tenantId = (await createTestTenant(su)).id
  await su`UPDATE tenants SET marketplace_visible = true WHERE id = ${tenantId}`
}, 60_000)

// La config de Vitest deshace los stubs entre casos.
beforeEach(() => {
  vi.stubEnv('IMPERSONATION_COOKIE_SECRET', 'test-secret-at-least-16-chars-long')
})

afterAll(async () => {
  await closeSql()
  const su = adminSql()
  await cleanupAll(su)
  await restoreLogin('turnogol_app')
  await restoreLogin('turnogol_worker')
  for (const key of ENV_KEYS) {
    if (prevEnv[key] === undefined) delete process.env[key]
    else process.env[key] = prevEnv[key]
  }
}, 60_000)

// ─── Helpers ─────────────────────────────────────────────────────────────

async function q(playerId: string | null, statement: SQL): Promise<Row[]> {
  const exec = async (tx: Parameters<Parameters<typeof withPlayerContext>[1]>[0]) =>
    (await tx.execute(statement)) as unknown as Row[]
  if (playerId === null) return getDb().transaction(exec)
  return withPlayerContext(playerId, exec)
}

async function caught(p: Promise<unknown>): Promise<unknown> {
  try {
    await p
  } catch (e) {
    return e
  }
  throw new Error('la operación debía fallar y salió bien')
}

const codeOf = (e: unknown): string | null => (e instanceof RivalError ? e.code : rivalErrorCode(e))

async function rejects(code: string, p: Promise<unknown>): Promise<void> {
  const e = await caught(p)
  expect(codeOf(e), `error recibido: ${String((e as Error).message).slice(0, 200)}`).toBe(code)
}

async function rejectsPermission(p: Promise<unknown>): Promise<void> {
  const e = (await caught(p)) as { code?: string; cause?: { code?: string } }
  expect(e.code ?? e.cause?.code).toBe('42501')
}

let seq = 0

async function player(): Promise<string> {
  const id = (await createTestPlayer(adminSql())).id
  await q(id, drizzleSql`SELECT rival_card_accept(${`B${++seq}`}, ${TERMS})`)
  return id
}

function slot(hours: number): Date {
  const d = new Date(Date.now() + hours * HOUR)
  d.setUTCMinutes(0, 0, 0)
  return d
}

/** Un turno de la grilla (en punto), sin cuenta, en una cancha propia. */
async function gridBooking(hoursFromNow: number): Promise<string> {
  const startsAt = slot(hoursFromNow)
  const su = adminSql()
  const courtId = await insertCourt(su, tenantId)
  await su`UPDATE courts SET format = 5, capacity = 10 WHERE id = ${courtId}`
  const [b] = await su<{ id: string }[]>`
    INSERT INTO bookings (
      tenant_id, court_id, guest_name, type, status, date, time_start, time_end,
      starts_at, ends_at, price_snapshot, deposit_amount, deposit_status
    ) VALUES (
      ${tenantId}, ${courtId}, 'Turno de prueba', 'spontaneous'::booking_type,
      'confirmed'::booking_status,
      (${startsAt} AT TIME ZONE 'America/Argentina/Buenos_Aires')::date,
      (${startsAt} AT TIME ZONE 'America/Argentina/Buenos_Aires')::time,
      CASE WHEN (${startsAt} AT TIME ZONE 'America/Argentina/Buenos_Aires')::time = '23:00'
        THEN '24:00'::time
        ELSE (${startsAt} AT TIME ZONE 'America/Argentina/Buenos_Aires')::time + interval '1 hour'
      END,
      ${startsAt}, ${new Date(startsAt.getTime() + HOUR)}, 800000, 0, 'not_required'
    ) RETURNING id`
  return b!.id
}

async function link(matchdayId: string, hoursFromNow = 48): Promise<void> {
  const bookingId = await gridBooking(hoursFromNow)
  await adminSql()`
    UPDATE rival_matchdays
    SET booking_id = ${bookingId}, booking_linked = true, booking_link_source = 'grid',
        starts_at = (SELECT starts_at FROM bookings WHERE id = ${bookingId})
    WHERE id = ${matchdayId}`
}

/** Un partido suelto de F5 con turno vinculado; el que arma queda anotado. */
async function match(o: { kind?: 'casual' | 'fijo'; owner?: string } = {}) {
  const owner = o.owner ?? (await player())
  const { code } = await createMatchday(owner, true, {
    kind: o.kind ?? 'casual',
    fijoId: null,
    tenantId,
    bookingId: null,
    startsAt: slot(48),
    format: 5,
    maxStarters: 14,
    creatorRole: 'field',
    gridLink: null,
    otherSlot: false,
    list: [],
  })
  const [m] = await adminSql()<Array<{ id: string }>>`
    SELECT id FROM rival_matchdays WHERE invite_code = ${code}`
  const id = m!.id
  await link(id)
  return { owner, code, id }
}

async function published(n = 2, owner?: string) {
  const m = await match({ owner })
  const searchId = await publishSearch(m.owner, m.code, {
    players: n,
    goalkeeper: false,
    rival: false,
    phone: PHONE,
  })
  return { ...m, searchId }
}

async function entryOf(matchdayId: string, playerId: string): Promise<string> {
  const [r] = await adminSql()<Array<{ id: string }>>`
    SELECT id FROM rival_matchday_entries
    WHERE matchday_id = ${matchdayId} AND player_id = ${playerId}`
  return r!.id
}

/** Un turno de la grilla anotado a ese nombre, y su hora. */
async function bookedAs(name: string): Promise<{ id: string; startsAt: Date }> {
  const id = await gridBooking(48)
  const [b] = await adminSql()<Array<{ starts_at: Date }>>`
    UPDATE bookings SET guest_name = ${name} WHERE id = ${id} RETURNING starts_at`
  return { id, startsAt: b!.starts_at }
}

async function matches(search: string, booked: string): Promise<boolean> {
  const [r] = await adminSql()<Array<{ ok: boolean }>>`
    SELECT rival_md_name_matches(rival_md_name_words(${search}), ${booked}) AS ok`
  return r!.ok
}

async function find(playerId: string, startsAt: Date, name: string): Promise<number> {
  const res = await findGridBooking(playerId, true, { tenantId, startsAt, fijoId: null, name })
  return res.outcome === 'choose' ? res.options.length : 0
}

/** Un partido sin turno a la hora de esa reserva. */
async function unlinked(owner: string, startsAt: Date): Promise<{ code: string; id: string }> {
  const { code } = await createMatchday(owner, true, {
    kind: 'casual',
    fijoId: null,
    tenantId,
    bookingId: null,
    startsAt,
    format: 5,
    maxStarters: 14,
    creatorRole: 'field',
    gridLink: null,
    otherSlot: false,
    list: [],
  })
  const [m] = await adminSql()<Array<{ id: string }>>`
    SELECT id FROM rival_matchdays WHERE invite_code = ${code}`
  return { code, id: m!.id }
}

const linkAs = (p: string, code: string, name: string) =>
  linkGridBooking(p, true, code, { courtId: null, name }, true)

/** Un mediodía ART: fuera de la ventana silenciosa. */
const noon = (): Date => {
  const d = new Date()
  d.setUTCHours(15, 0, 0, 0)
  return d
}

const feedIds = async (playerId: string | null) =>
  (await listOpenSearches({ playerId, tenantId, limit: 100 })).map((s) => s.id)

// ─── Permisos ────────────────────────────────────────────────────────────

describe('permisos', () => {
  it('la app no toca las tablas nuevas ni las funciones de TurnoGol', async () => {
    const p = await player()
    for (const t of ['rival_suspensions', 'rival_link_vetoes']) {
      await rejectsPermission(q(p, drizzleSql.raw(`SELECT * FROM ${t}`)))
      await rejectsPermission(q(p, drizzleSql.raw(`DELETE FROM ${t}`)))
    }
    const u = drizzleSql`gen_random_uuid()`
    for (const call of [
      drizzleSql`SELECT rival_is_suspended(${u})`,
      drizzleSql`SELECT rival_mod_suspend(${u}, 7, 'offensive')`,
      drizzleSql`SELECT rival_mod_lift(${u})`,
      drizzleSql`SELECT rival_mod_unlink(${u}, ${u})`,
      drizzleSql`SELECT * FROM rival_search_alert(${u})`,
    ]) {
      await rejectsPermission(q(p, call))
    }
  })

  it('sin sesión no hay suspensión que leer', async () => {
    await rejects('rival_no_session', q(null, drizzleSql`SELECT * FROM rival_suspension_me()`))
  })
})

// ─── Nombre y apellido ───────────────────────────────────────────────────

describe('encontrar un turno por nombre', () => {
  it('pide dos palabras que coincidan con dos anotadas', async () => {
    expect(await matches('Juan', 'Juan Pérez')).toBe(false)
    expect(await matches('Pérez', 'Juan Pérez')).toBe(false)
    expect(await matches('Juan Juan', 'Juan Pérez')).toBe(false)
    expect(await matches('Juan Juancito', 'Juan Pérez')).toBe(false)
    expect(await matches('Juan Gómez', 'Juan Pérez')).toBe(false)
    expect(await matches('Juan Pérez', 'Juan')).toBe(false)
    expect(await matches('Juan Pérez Gómez', 'Juan Pérez')).toBe(false)
    expect(await matches('Juan Pérez', 'Juan Pérez')).toBe(true)
    expect(await matches('perez juan', 'Juan PÉREZ (fútbol 5)')).toBe(true)
    expect(await matches('Nico Pérez', 'Nicolás Pérez')).toBe(true)
  })

  it('un extraño con el nombre de pila no llega al turno; con nombre y apellido sí', async () => {
    const p = await player()
    const b = await bookedAs('Ramiro Quintana')
    expect(await find(p, b.startsAt, 'Ramiro')).toBe(0)
    expect(await find(p, b.startsAt, 'Ramiro Quintana')).toBe(1)
  })
})

// ─── Soltar un turno ─────────────────────────────────────────────────────

describe('soltar un turno mal tomado', () => {
  it('corta el vínculo, cierra el aviso, deja la reserva igual y no se puede volver a tomar', async () => {
    const thief = await player()
    const b = await bookedAs('Bruno Salvatierra')
    const m = await unlinked(thief, b.startsAt)
    expect((await linkAs(thief, m.code, 'Bruno Salvatierra')).outcome).toBe('linked')
    const searchId = await publishSearch(thief, m.code, {
      players: 2,
      goalkeeper: false,
      rival: false,
      phone: PHONE,
    })
    expect(await feedIds(null)).toContain(searchId)
    const [before_] = await adminSql()`SELECT * FROM bookings WHERE id = ${b.id}`

    const [listed] = await listLinkedBookings('Bruno Salvatierra')
    expect(listed).toMatchObject({ matchdayId: m.id, bookingId: b.id, creatorId: thief })
    expect(await releaseBooking(m.id, b.id, ADMIN_ID)).toBe('done')

    const [after_] = await adminSql()`SELECT * FROM bookings WHERE id = ${b.id}`
    expect(after_).toEqual(before_)
    const [row] = await adminSql()`
      SELECT status, booking_id, booking_linked, booking_link_source
      FROM rival_matchdays WHERE id = ${m.id}`
    expect(row).toEqual({
      status: 'open',
      booking_id: null,
      booking_linked: false,
      booking_link_source: null,
    })
    expect(await feedIds(null)).not.toContain(searchId)
    expect(await find(thief, b.startsAt, 'Bruno Salvatierra')).toBe(0)
    expect((await linkAs(thief, m.code, 'Bruno Salvatierra')).outcome).toBe('not_found')

    // Quien lo reservó de verdad sí lo encuentra y lo toma.
    const real = await player()
    const own = await unlinked(real, b.startsAt)
    expect((await linkAs(real, own.code, 'Bruno Salvatierra')).outcome).toBe('linked')

    const [log] = await adminSql()<Array<{ n: number }>>`
      SELECT count(*)::int AS n FROM audit_logs
      WHERE action = 'rival.booking_released' AND resource_id = ${m.id}`
    expect(log!.n).toBe(1)
  })

  it('dos clics, u otro turno en el medio, no hacen nada', async () => {
    const m = await match()
    const [r] = await adminSql()<Array<{ booking_id: string }>>`
      SELECT booking_id FROM rival_matchdays WHERE id = ${m.id}`
    expect(await releaseBooking(m.id, '00000000-0000-4000-8000-000000000001', ADMIN_ID)).toBe(
      'stale',
    )
    expect(await releaseBooking(m.id, r!.booking_id, ADMIN_ID)).toBe('done')
    expect(await releaseBooking(m.id, r!.booking_id, ADMIN_ID)).toBe('stale')
  })

  it('en un Fijo, tampoco lo retoma otro admin', async () => {
    const m = await match({ kind: 'fijo' })
    const other = await player()
    const member = await player()
    await joinMatchday(other, m.code, 'field')
    await joinMatchday(member, m.code, 'field')
    const [r] = await adminSql()<Array<{ booking_id: string; fijo_id: string }>>`
      SELECT booking_id, fijo_id FROM rival_matchdays WHERE id = ${m.id}`
    await adminSql()`UPDATE rival_fijo_members SET role = 'admin'
      WHERE fijo_id = ${r!.fijo_id} AND player_id = ${other}`
    expect(await releaseBooking(m.id, r!.booking_id, ADMIN_ID)).toBe('done')
    const rows = await adminSql()<Array<{ player_id: string }>>`
      SELECT player_id FROM rival_link_vetoes WHERE booking_id = ${r!.booking_id}`
    expect(rows.map((x) => x.player_id).sort()).toEqual([m.owner, other].sort())
  })
})

// ─── Suspender ───────────────────────────────────────────────────────────

describe('suspender', () => {
  it('la ve solo su dueño, y se levanta', async () => {
    const [a, b] = [await player(), await player()]
    expect(await suspendPlayer(a, 7, 'foreign_booking', ADMIN_ID)).toBe('done')
    const s = await getMySuspension(a)
    expect(s?.reason).toBe('foreign_booking')
    expect(Math.round((s!.endsAt!.getTime() - Date.now()) / DAY)).toBe(7)
    expect(await getMySuspension(b)).toBeNull()

    // De nuevo reemplaza: queda una sola vigente.
    expect(await suspendPlayer(a, null, 'offensive', ADMIN_ID)).toBe('done')
    expect(await getMySuspension(a)).toEqual({ reason: 'offensive', endsAt: null })
    const [rows] = await adminSql()<Array<{ n: number }>>`
      SELECT count(*)::int AS n FROM rival_suspensions WHERE player_id = ${a} AND lifted_at IS NULL`
    expect(rows!.n).toBe(1)

    const { id } = (await listSuspensions())[0]!
    expect(await liftSuspension(id, ADMIN_ID)).toBe('done')
    expect(await liftSuspension(id, ADMIN_ID)).toBe('stale')
    expect(await getMySuspension(a)).toBeNull()
  })

  it('vence sola', async () => {
    const p = await player()
    await suspendPlayer(p, 7, 'offensive', ADMIN_ID)
    await adminSql()`UPDATE rival_suspensions
      SET created_at = now() - interval '8 days', ends_at = now() - interval '1 day'
      WHERE player_id = ${p}`
    expect(await getMySuspension(p)).toBeNull()
  })

  it('sus avisos dejan de verse y nadie se postula; al levantarla vuelven', async () => {
    const m = await published()
    const visitor = await player()
    expect(await feedIds(null)).toContain(m.searchId)
    await suspendPlayer(m.owner, 30, 'aggression', ADMIN_ID)
    expect(await feedIds(null)).not.toContain(m.searchId)
    expect(await feedIds(visitor)).not.toContain(m.searchId)
    expect((await getSearch(m.searchId, null))?.isOpen).toBe(false)
    await rejects('rival_search_closed', applyToSearch(visitor, m.searchId, 'field'))
    const s = (await listSuspensions()).find((x) => x.reason === 'aggression')!
    await liftSuspension(s.id, ADMIN_ID)
    expect(await feedIds(null)).toContain(m.searchId)
  })

  it('lo que pidió y nadie contestó se cae: no lo pueden aceptar suspendido', async () => {
    const m = await published()
    const p = await player()
    await applyToSearch(p, m.searchId, 'field')
    const [app] = await adminSql()<Array<{ id: string }>>`
      SELECT id FROM rival_search_applications WHERE player_id = ${p}`
    // v1: un pedido pendiente y un lugar ya confirmado en otro partido.
    const org = await player()
    const v1: string[] = []
    for (const status of ['requested', 'confirmed']) {
      const [x] = await adminSql()<Array<{ id: string }>>`
        INSERT INTO rival_matches
          (tenant_id, organizer_player_id, starts_at, format, capacity, level, court_declared)
        VALUES (${tenantId}, ${org}, now() + interval '2 days', 5, 10, 'parejo', true)
        RETURNING id`
      v1.push(x!.id)
      await adminSql()`
        INSERT INTO rival_participants (tenant_id, match_id, player_id, status, origin)
        VALUES (${tenantId}, ${x!.id}, ${p}, ${status}, 'board')`
    }
    expect(await suspendPlayer(p, 7, 'whatsapp_spam', ADMIN_ID)).toBe('done')
    expect(await getSearchApplicants(m.owner, m.searchId)).toEqual([])
    await rejects('rival_search_closed', decideApplication(m.owner, app!.id, true))
    const rows = await adminSql()<Array<{ match_id: string; status: string }>>`
      SELECT match_id, status FROM rival_participants WHERE player_id = ${p}`
    expect(Object.fromEntries(rows.map((r) => [r.match_id, r.status]))).toEqual({
      [v1[0]!]: 'left',
      [v1[1]!]: 'confirmed',
    })
  })

  it('desde una denuncia: queda anotada la medida, y una denuncia nueva la frena', async () => {
    const m = await match()
    const [target, other] = [await player(), await player()]
    await joinMatchday(target, m.code, 'field')
    await joinMatchday(other, m.code, 'field')
    const ref: PersonRef = { kind: 'entry', ref: await entryOf(m.id, target), code: m.code }
    await reportPerson(m.owner, ref, 'aggression')
    const card = (await listReviewQueue()).reports.find((r) => r.targetId === target)!
    await reportPerson(other, ref, 'whatsapp_spam')
    expect(await suspendReported(target, 7, 'aggression', card, ADMIN_ID)).toBe('stale')
    expect(await getMySuspension(target)).toBeNull()

    const fresh = (await listReviewQueue()).reports.find((r) => r.targetId === target)!
    expect(await suspendReported(target, 7, 'aggression', fresh, ADMIN_ID)).toBe('done')
    expect((await getMySuspension(target))?.reason).toBe('aggression')
    const rows = await adminSql()<Array<{ actions: string[] }>>`
      SELECT actions FROM rival_person_reports WHERE target_player_id = ${target}`
    expect(rows.map((r) => r.actions)).toEqual([['suspended'], ['suspended']])
  })

  it('la baja borra suspensiones y vetos, y a una cuenta borrada no se la suspende', async () => {
    const m = await match()
    const [r] = await adminSql()<Array<{ booking_id: string }>>`
      SELECT booking_id FROM rival_matchdays WHERE id = ${m.id}`
    await releaseBooking(m.id, r!.booking_id, ADMIN_ID)
    await suspendPlayer(m.owner, null, 'offensive', ADMIN_ID)
    await anonymizePlayer(m.owner)
    const [n] = await adminSql()<Array<{ s: number; v: number }>>`
      SELECT (SELECT count(*)::int FROM rival_suspensions WHERE player_id = ${m.owner}) AS s,
             (SELECT count(*)::int FROM rival_link_vetoes WHERE player_id = ${m.owner}) AS v`
    expect(n).toEqual({ s: 0, v: 0 })
    expect(await suspendPlayer(m.owner, 7, 'offensive', ADMIN_ID)).toBe('stale')
  })

  it('la limpieza borra lo viejo y deja lo vigente', async () => {
    const [old, open] = [await player(), await player()]
    await suspendPlayer(old, 7, 'offensive', ADMIN_ID)
    await suspendPlayer(open, null, 'offensive', ADMIN_ID)
    await adminSql()`UPDATE rival_suspensions
      SET created_at = now() - interval '14 months',
          ends_at = CASE WHEN player_id = ${old} THEN now() - interval '13 months' END
      WHERE player_id IN (${old}, ${open})`
    await adminSql()`INSERT INTO rival_link_vetoes (booking_id, player_id, created_at) VALUES
      (gen_random_uuid(), ${old}, now() - interval '91 days'),
      (gen_random_uuid(), ${open}, now() - interval '80 days')`
    await runDataRetentionCleanup()
    const s = await adminSql()<Array<{ player_id: string }>>`
      SELECT player_id FROM rival_suspensions WHERE player_id IN (${old}, ${open})`
    const v = await adminSql()<Array<{ player_id: string }>>`
      SELECT player_id FROM rival_link_vetoes WHERE player_id IN (${old}, ${open})`
    expect(s.map((x) => x.player_id)).toEqual([open])
    expect(v.map((x) => x.player_id)).toEqual([open])
  })
})

// ─── Avisos para todos ───────────────────────────────────────────────────

describe('avisos para todos', () => {
  it('sin sesión se ven sin nada de personas; el propio y el bloqueado no salen', async () => {
    const m = await published(3)
    const [item] = (await listOpenSearches({ tenantId, limit: 100 })).filter(
      (s) => s.id === m.searchId,
    )
    expect(item).toMatchObject({ tenantId, needPlayers: 3, rival: false, clubName: null })
    expect(JSON.stringify(item)).not.toContain(PHONE)
    expect(JSON.stringify(item)).not.toContain(m.owner)
    expect(await feedIds(m.owner)).not.toContain(m.searchId)

    const blocked = await player()
    await joinMatchday(blocked, m.code, 'field')
    expect(await feedIds(blocked)).toContain(m.searchId)
    await blockPerson(m.owner, { kind: 'entry', ref: await entryOf(m.id, blocked), code: m.code })
    expect(await feedIds(blocked)).not.toContain(m.searchId)
  })

  it('no sale el de un complejo que no está a la vista, ni el de otro complejo', async () => {
    const m = await published()
    const other = (await createTestTenant(adminSql())).id
    expect((await listOpenSearches({ tenantId: other })).map((s) => s.id)).toEqual([])
    await adminSql()`UPDATE tenants SET marketplace_visible = false WHERE id = ${tenantId}`
    try {
      expect(await feedIds(null)).not.toContain(m.searchId)
    } finally {
      await adminSql()`UPDATE tenants SET marketplace_visible = true WHERE id = ${tenantId}`
    }
  })

  it('la alerta llega una vez, solo a quien corresponde', async () => {
    const m = await published()
    const [fan, gkOnly, suspended, inside, publisher] = [
      await player(),
      await player(),
      await player(),
      await player(),
      m.owner,
    ]
    for (const p of [fan, suspended, inside, publisher]) {
      await subscribeAlert(p, { tenantId, onlyGoalkeeper: false })
    }
    await subscribeAlert(gkOnly, { tenantId, onlyGoalkeeper: true })
    await joinMatchday(inside, m.code, 'field')
    await suspendPlayer(suspended, 7, 'offensive', ADMIN_ID)
    const job = { type: 'alert_search' as const, searchId: m.searchId }
    await processRivalMailJob(job, noon())
    await processRivalMailJob(job, noon())
    const sent = await adminSql()<Array<{ recipient_id: string; url: string }>>`
      SELECT recipient_id, content->>'url' AS url FROM notifications
      WHERE content->>'ref' = ${m.searchId}`
    expect(sent.map((s) => s.recipient_id)).toEqual([fan])
    expect(sent[0]!.url).toContain(`/rival/aviso/${m.searchId}`)
  })

  it('con el aviso cerrado o quien publicó suspendido, no sale ninguna', async () => {
    const m = await published()
    const fan = await player()
    await subscribeAlert(fan, { tenantId, onlyGoalkeeper: false })
    await suspendPlayer(m.owner, 7, 'offensive', ADMIN_ID)
    await processRivalMailJob({ type: 'alert_search', searchId: m.searchId }, noon())
    const [n] = await adminSql()<Array<{ n: number }>>`
      SELECT count(*)::int AS n FROM rival_alert_sends WHERE player_id = ${fan}`
    expect(n!.n).toBe(0)
  })
})
