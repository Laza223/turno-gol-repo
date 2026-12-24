/**
 * RIVAL Fase 1, Sprint 4, entrega 2 — bloquear, denunciar y revisar (migr. 145), con los ROLES
 * REALES: la app como `turnogol_app` y el super admin, los mails, la baja de cuenta, la limpieza
 * y la descarga de datos como `turnogol_worker`. Mismo arnés que `rival-searches-app-role`. Las
 * carreras van con dos conexiones y cada rechazo lleva su control.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { sql as drizzleSql, type SQL } from 'drizzle-orm'

const bossSend = vi.hoisted(() => vi.fn(async () => 'job-id'))
vi.mock('@/shared/jobs/boss', () => ({ getBoss: async () => ({ send: bossSend }) }))
vi.mock('@/server/middleware/with-player', () => ({
  withPlayer:
    (handler: (req: NextRequest, user: { playerId: string }, tx: unknown) => unknown) =>
    async (req: NextRequest) => {
      const playerId = (globalThis as Record<string, unknown>).__AS_PLAYER__ as string
      const { withPlayerContext } = await import('@/shared/db/client')
      return withPlayerContext(playerId, async (tx) => handler(req, { playerId }, tx))
    },
}))

import {
  closeSql,
  getDb,
  getSql,
  getWorkerSql,
  withDisposableWorkerDb,
  withPlayerContext,
} from '@/shared/db/client'
import { rivalErrorCode } from '@/shared/db/pg-errors'
import { setBillingGateway } from '@/modules/billing/billing.gateway'
import { MockGateway } from '@/modules/payments/mp-gateway.mock'
import { anonymizePlayer } from '@/modules/players/player.anonymization'
import { createClub, joinClub } from '@/modules/rival/club.service'
import {
  acceptRivalCard,
  createMatchday,
  joinMatchday,
  leaveMatchday,
} from '@/modules/rival/matchday.service'
import { RivalError } from '@/modules/rival/rival.errors'
import { processRivalMailJob } from '@/modules/rival/rival-mail.service'
import { createRivalMatchSchema, publishBoardSchema } from '@/modules/rival/rival.schema'
import {
  acceptRivalWelcome,
  createMatch,
  decideRequest,
  getBoardMatch,
  getContactLink,
  getRoster,
  listBoard,
  publishToBoard,
  requestToJoin,
} from '@/modules/rival/rival.service'
import { subscribeAlert } from '@/modules/rival/rival-alerts.service'
import {
  blockPerson,
  getPersonInfo,
  listAcceptedApplicants,
  listBlocked,
  reportPerson,
  unblockPerson,
  wasNicknameRemoved,
} from '@/modules/rival/safety.service'
import type { PersonRef } from '@/modules/rival/safety.types'
import {
  applyToSearch,
  decideApplication,
  getMatchSearch,
  getSearch,
  getSearchApplicants,
  getSearchContact,
  listSearches,
  publishSearch,
  reportSearch,
} from '@/modules/rival/search.service'
import {
  closeReport,
  listReviewQueue,
  removeName,
  removeNickname,
  removePhoto,
  setSearchHidden,
} from '@/modules/super-admin/rival-review.service'
import { runDataRetentionCleanup } from '@/shared/jobs/workers/data-retention-cleanup.worker'
import { GET as exportData } from '@/app/api/player/data-export/route'
import { adminSql } from '../helpers/admin-db'
import { insertCourt } from '../helpers/factories'
import { cleanupAll, createTestPlayer, createTestTenant } from '../helpers/tenant'

const APP_TEST_PASSWORD = 'turnogol_app_rival_safety'
const WORKER_TEST_PASSWORD = 'turnogol_worker_rival_safety'
const DEFAULT_URL = 'postgres://postgres:postgres@127.0.0.1:54322/postgres'
const TERMS = 'rival-fase1-2026-12-23'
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

async function nickname(playerId: string): Promise<string> {
  const [r] = await adminSql()<Array<{ nickname: string }>>`
    SELECT nickname FROM rival_player_cards WHERE player_id = ${playerId}`
  return r!.nickname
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

async function applicationOf(searchId: string, playerId: string): Promise<string> {
  const [r] = await adminSql()<Array<{ id: string }>>`
    SELECT id FROM rival_search_applications
    WHERE search_id = ${searchId} AND player_id = ${playerId}`
  return r!.id
}

/** Dos o más personas anotadas en un mismo partido: se ven entre sí. */
async function together(n = 2) {
  const m = await match()
  const people = [m.owner]
  for (let i = 1; i < n; i++) {
    const p = await player()
    await joinMatchday(p, m.code, 'field')
    people.push(p)
  }
  const ref = async (playerId: string): Promise<PersonRef> => ({
    kind: 'entry',
    ref: await entryOf(m.id, playerId),
    code: m.code,
  })
  return { ...m, people, ref }
}

/** Los dos quedan bloqueados: `blocker` ve a `blocked` en un partido en común. */
async function block(blocker: string, blocked: string): Promise<void> {
  const m = await match({ owner: blocker })
  await joinMatchday(blocked, m.code, 'field')
  await blockPerson(blocker, { kind: 'entry', ref: await entryOf(m.id, blocked), code: m.code })
}

async function blocksBetween(a: string, b: string): Promise<number> {
  const [r] = await adminSql()<Array<{ n: number }>>`
    SELECT count(*)::int AS n FROM rival_blocks
    WHERE (blocker_player_id = ${a} AND blocked_player_id = ${b})
       OR (blocker_player_id = ${b} AND blocked_player_id = ${a})`
  return r!.n
}

/** Espera a que haya una conexión frenada en un candado: la segunda de la carrera. */
async function waitForLockWaiter(): Promise<void> {
  for (let i = 0; i < 200; i++) {
    const [r] = await adminSql()<Array<{ n: number }>>`
      SELECT count(*)::int AS n FROM pg_stat_activity
      WHERE usename IN ('turnogol_app', 'turnogol_worker') AND wait_event_type = 'Lock'`
    if (r!.n > 0) return
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  throw new Error('nadie quedó esperando el candado')
}

/** Corre `first` sin cerrar su transacción, larga `second`, y recién ahí confirma la primera. */
async function race(
  playerId: string,
  first: SQL,
  second: () => Promise<unknown>,
): Promise<PromiseSettledResult<unknown>> {
  let release!: () => void
  const held = new Promise<void>((resolve) => (release = resolve))
  let ran!: () => void
  const firstRan = new Promise<void>((resolve) => (ran = resolve))
  const holder = withPlayerContext(playerId, async (tx) => {
    await tx.execute(first)
    ran()
    await held
  })
  await Promise.race([firstRan, holder])
  const other = Promise.allSettled([second()])
  try {
    await waitForLockWaiter()
  } finally {
    release()
    await holder
  }
  return (await other)[0]!
}

// ─── Permisos ────────────────────────────────────────────────────────────

describe('permisos', () => {
  it('la app no lee ni escribe bloqueos ni denuncias', async () => {
    const p = await player()
    for (const t of ['rival_blocks', 'rival_person_reports']) {
      await rejectsPermission(q(p, drizzleSql.raw(`SELECT * FROM ${t}`)))
      await rejectsPermission(q(p, drizzleSql.raw(`DELETE FROM ${t}`)))
      await rejectsPermission(q(p, drizzleSql.raw(`UPDATE ${t} SET created_at = now()`)))
    }
  })

  it('la app no llama ni a los helpers ni a las de revisar', async () => {
    const p = await player()
    const u = drizzleSql`gen_random_uuid()`
    for (const call of [
      drizzleSql`SELECT rival_blocked_pair(${u}, ${u})`,
      drizzleSql`SELECT * FROM rival_person_ref('entry', ${u}, 'x', ${u})`,
      drizzleSql`SELECT * FROM rival_name_ref('club', ${u}, NULL, ${u})`,
      drizzleSql`SELECT rival_report_no_show(${u}, ${u}, ${u})`,
      drizzleSql`SELECT rival_mod_measure('player', ${u}, 'nickname_removed', ARRAY[${u}], true)`,
      drizzleSql`SELECT rival_mod_close('player', ${u}, ARRAY[${u}])`,
      drizzleSql`SELECT rival_mod_search(${u}, true, ARRAY[${u}])`,
    ]) {
      await rejectsPermission(q(p, call))
    }
  })

  it('ninguna función nueva devuelve un player_id', async () => {
    const rows = await adminSql()<Array<{ name: string; result: string }>>`
      SELECT p.proname AS name, pg_get_function_result(p.oid) AS result
      FROM pg_proc p
      WHERE p.proname IN ('rival_blocks_mine', 'rival_person_info', 'rival_search_accepted')`
    expect(rows).toHaveLength(3)
    for (const r of rows) expect(r.result).not.toMatch(/player_id/)
  })

  it('sin sesión no se bloquea, no se denuncia y no se lee nada', async () => {
    const g = await together()
    const ref = await g.ref(g.people[1]!)
    await rejects(
      'rival_no_session',
      q(null, drizzleSql`SELECT rival_block('entry', ${ref.ref}::uuid, ${ref.code})`),
    )
    await rejects(
      'rival_no_session',
      q(
        null,
        drizzleSql`SELECT rival_person_report('entry', ${ref.ref}::uuid, ${ref.code}, 'aggression')`,
      ),
    )
    expect(await q(null, drizzleSql`SELECT * FROM rival_blocks_mine()`)).toHaveLength(0)
    expect(
      await q(
        null,
        drizzleSql`SELECT * FROM rival_person_info('entry', ${ref.ref}::uuid, ${ref.code})`,
      ),
    ).toHaveLength(0)
  })
})

// ─── A quién se puede señalar ────────────────────────────────────────────

describe('solo a quien se puede ver', () => {
  it('un lugar de un partido pide el link correcto, y nunca es uno mismo', async () => {
    const g = await together()
    const [a, b] = g.people as [string, string]
    const ref = await g.ref(b)
    const wrong = { ...ref, code: (await match()).code }
    await rejects('rival_not_found', blockPerson(a, wrong))
    await rejects('rival_not_found', reportPerson(a, wrong, 'aggression'))
    expect(await getPersonInfo(a, wrong)).toBeNull()
    await rejects('rival_not_found', blockPerson(a, await g.ref(a)))
    await rejects('rival_not_found', reportPerson(a, await g.ref(a), 'aggression'))
    // Control.
    expect(await getPersonInfo(a, ref)).toMatchObject({ blockId: null })
    await blockPerson(a, ref)
    expect(await blocksBetween(a, b)).toBe(1)
  })

  it('una postulación es de quien maneja; quien publicó, de quien fue aceptado', async () => {
    const s = await published()
    const [p, outsider] = [await player(), await player()]
    await applyToSearch(p, s.searchId, 'field')
    const application: PersonRef = {
      kind: 'application',
      ref: await applicationOf(s.searchId, p),
      code: null,
    }
    const publisher: PersonRef = { kind: 'publisher', ref: s.searchId, code: null }
    await rejects('rival_not_found', reportPerson(outsider, application, 'whatsapp_spam'))
    await rejects('rival_not_found', reportPerson(p, publisher, 'whatsapp_spam'))
    expect(await getPersonInfo(s.owner, application)).toMatchObject({ canReportNoShow: false })
    await decideApplication(s.owner, application.ref, true)
    expect(await getPersonInfo(p, publisher)).toMatchObject({ nickname: await nickname(s.owner) })
  })

  it('en un Fijo y en un club, solo entre miembros', async () => {
    const fijo = await match({ kind: 'fijo' })
    const member = await player()
    await joinMatchday(member, fijo.code, 'field')
    const [row] = await adminSql()<Array<{ member_id: string }>>`
      SELECT member_id FROM rival_fijo_members WHERE player_id = ${member}`
    const fijoRef: PersonRef = { kind: 'fijo_member', ref: row!.member_id, code: null }
    await rejects('rival_not_found', blockPerson(await player(), fijoRef))
    await blockPerson(fijo.owner, fijoRef)
    expect(await blocksBetween(fijo.owner, member)).toBe(1)

    const club = await clubWith(2)
    const [seat] = await adminSql()<Array<{ id: string }>>`
      SELECT id FROM rival_club_members
      WHERE club_id = ${club.clubId} AND player_id = ${club.members[1]!}`
    const clubRef: PersonRef = { kind: 'club_member', ref: seat!.id, code: null }
    await rejects('rival_not_found', blockPerson(await player(), clubRef))
    await blockPerson(club.captain, clubRef)
    expect(await blocksBetween(club.captain, club.members[1]!)).toBe(1)
  })

  it('cada uno ve y deshace solo sus bloqueos', async () => {
    const g = await together(3)
    const [a, b, c] = g.people as [string, string, string]
    await blockPerson(a, await g.ref(b))
    await blockPerson(a, await g.ref(b))
    const mine = await listBlocked(a)
    expect(mine).toEqual([{ blockId: mine[0]!.blockId, nickname: await nickname(b) }])
    expect(await listBlocked(b)).toEqual([])
    expect(await listBlocked(c)).toEqual([])
    expect((await getPersonInfo(b, await g.ref(a)))?.blockId).toBeNull()
    await unblockPerson(b, mine[0]!.blockId)
    await unblockPerson(c, mine[0]!.blockId)
    expect(await blocksBetween(a, b)).toBe(1)
    await unblockPerson(a, mine[0]!.blockId)
    expect(await blocksBetween(a, b)).toBe(0)
  })
})

// ─── Qué hace un bloqueo ─────────────────────────────────────────────────

describe('un bloqueo en las búsquedas', () => {
  for (const who of ['quien publicó', 'quien mira'] as const) {
    it(`bloquea ${who}: no se ven los avisos ni se pueden postular`, async () => {
      const s = await published()
      const p = await player()
      const href = `/rival/aviso/${s.searchId}`
      expect((await listSearches(p)).map((i) => i.href)).toContain(href)
      if (who === 'quien publicó') await block(s.owner, p)
      else await block(p, s.owner)
      expect((await listSearches(p)).map((i) => i.href)).not.toContain(href)
      // La misma respuesta que quien llega cuando ya no hay lugar.
      expect(await getSearch(s.searchId, p)).toMatchObject({
        isOpen: false,
        needPlayers: 0,
        needGoalkeeper: false,
        code: null,
      })
      await rejects('rival_search_closed', applyToSearch(p, s.searchId, 'field'))
      // Control: otro sí.
      await applyToSearch(await player(), s.searchId, 'field')
    })
  }

  it('la postulación pendiente deja de verse y de contar, y no se puede aceptar', async () => {
    const s = await published()
    const p = await player()
    await applyToSearch(p, s.searchId, 'field')
    const applicationId = await applicationOf(s.searchId, p)
    expect((await getMatchSearch(s.owner, s.code))?.pending).toBe(1)
    await block(p, s.owner)
    expect(await getSearchApplicants(s.owner, s.searchId)).toEqual([])
    expect((await getMatchSearch(s.owner, s.code))?.pending).toBe(0)
    await rejects(
      'rival_search_applicant_unavailable',
      decideApplication(s.owner, applicationId, true),
    )
    // Al desbloquear vuelve.
    await unblockPerson(p, (await listBlocked(p))[0]!.blockId)
    expect(await getSearchApplicants(s.owner, s.searchId)).toHaveLength(1)
  })

  it('el aceptado sigue en el partido y deja de ver el WhatsApp', async () => {
    const s = await published()
    const p = await player()
    await applyToSearch(p, s.searchId, 'field')
    await decideApplication(s.owner, await applicationOf(s.searchId, p), true)
    expect(await getSearchContact(p, s.searchId)).toBe(PHONE)
    await blockPerson(p, { kind: 'publisher', ref: s.searchId, code: null })
    expect(await getSearchContact(p, s.searchId)).toBeNull()
    expect(await entryOf(s.id, p)).toBeTruthy()
    expect((await getSearch(s.searchId, p))?.myStatus).toBe('accepted')
  })

  it('sin bloqueos no cambia nada: el aviso se ve igual', async () => {
    const s = await published()
    const p = await player()
    expect(await getSearch(s.searchId, p)).toMatchObject({ isOpen: true, needPlayers: 2 })
  })
})

async function welcomed(): Promise<string> {
  const id = (await createTestPlayer(adminSql())).id
  await acceptRivalWelcome(id, { firstName: `V${++seq}`, position: 'midfielder', zone: 'Luján' })
  return id
}

async function boardMatch(organizer: string) {
  const created = await createMatch(
    organizer,
    createRivalMatchSchema.parse({
      tenantId,
      startsAt: slot(72).toISOString(),
      format: 5,
      level: 'parejo',
      courtDeclared: true,
    }),
  )
  await publishToBoard(
    organizer,
    created.id,
    publishBoardSchema.parse({
      seeking: 'players',
      whatsapp: '11 5555-1234',
      whatsappConsent: true,
    }),
  )
  return created.id
}

/** v1 no tiene menú de persona: el bloqueo se hace desde un partido en común de Fase 1. */
async function blockViaPhase1(blocker: string, blocked: string): Promise<void> {
  for (const p of [blocker, blocked]) {
    await q(p, drizzleSql`SELECT rival_card_accept(${`V${++seq}`}, ${TERMS})`)
  }
  await block(blocker, blocked)
}

describe('un bloqueo en v1', () => {
  it('saca el partido de la lista y del detalle, y corta el pedido; sin bloqueos, igual', async () => {
    const organizer = await welcomed()
    const [p, other] = [await welcomed(), await welcomed()]
    const matchId = await boardMatch(organizer)
    const ids = async (viewerId: string) =>
      (await listBoard({ viewerId, limit: 50 })).items.map((m) => m.id)
    expect(await ids(p)).toContain(matchId)
    await blockViaPhase1(organizer, p)
    expect(await ids(p)).not.toContain(matchId)
    expect(await getBoardMatch(matchId, p)).toBeNull()
    await rejects('rival_not_found', requestToJoin(p, { matchId, tenantId }))
    expect(await ids(other)).toContain(matchId)
    expect(await getBoardMatch(matchId, other)).not.toBeNull()
    await requestToJoin(other, { matchId, tenantId })
  })

  it('el pedido pendiente deja de verse y no se puede aceptar', async () => {
    const organizer = await welcomed()
    const [p, other] = [await welcomed(), await welcomed()]
    const matchId = await boardMatch(organizer)
    const blockedRequest = await requestToJoin(p, { matchId, tenantId })
    const otherRequest = await requestToJoin(other, { matchId, tenantId })
    const pending = async () =>
      (await getRoster(organizer, matchId))
        .filter((r) => r.status === 'requested')
        .map((r) => r.participantId)
        .toSorted()
    expect(await pending()).toEqual(
      [blockedRequest.participantId, otherRequest.participantId].toSorted(),
    )
    await blockViaPhase1(organizer, p)
    expect(await pending()).toEqual([otherRequest.participantId])
    await rejects(
      'rival_not_found',
      decideRequest(organizer, blockedRequest.participantId, 'accept'),
    )
    await decideRequest(organizer, otherRequest.participantId, 'accept')
  })

  it('el aceptado deja de tener el link de WhatsApp', async () => {
    const organizer = await welcomed()
    const p = await welcomed()
    const matchId = await boardMatch(organizer)
    const { participantId } = await requestToJoin(p, { matchId, tenantId })
    await decideRequest(organizer, participantId, 'accept')
    expect(await getContactLink(p, matchId)).not.toBeNull()
    await blockViaPhase1(p, organizer)
    expect(await getContactLink(p, matchId)).toBeNull()
  })
})

describe('un bloqueo en los mails (rol worker)', () => {
  const noon = () => {
    const d = new Date(Date.now() + DAY)
    d.setUTCHours(15, 0, 0, 0)
    return d
  }
  const notified = async (playerId: string) =>
    (
      await adminSql()<Array<{ template_name: string }>>`
        SELECT template_name FROM notifications WHERE recipient_id = ${playerId}`
    ).map((r) => r.template_name)

  it('ni el primer postulado ni el aceptado generan mail; sin bloqueo, sí', async () => {
    const blockedCase = await published()
    const p = await player()
    await applyToSearch(p, blockedCase.searchId, 'field')
    await block(blockedCase.owner, p)
    await processRivalMailJob(
      { type: 'search_applied', searchId: blockedCase.searchId },
      new Date(noon().getTime() - DAY),
    )
    expect(await notified(blockedCase.owner)).not.toContain('rival_search_applied')

    const ok = await published()
    const other = await player()
    await applyToSearch(other, ok.searchId, 'field')
    await processRivalMailJob(
      { type: 'search_applied', searchId: ok.searchId },
      new Date(noon().getTime() - DAY),
    )
    expect(await notified(ok.owner)).toContain('rival_search_applied')
  })

  it('en v1 no sale el mail del pedido ni el de aceptado; sin bloqueo, sí', async () => {
    const at = new Date(noon().getTime() - DAY)
    const run = async (isBlocked: boolean) => {
      const organizer = await welcomed()
      const p = await welcomed()
      const matchId = await boardMatch(organizer)
      const { participantId } = await requestToJoin(p, { matchId, tenantId })
      if (isBlocked) await blockViaPhase1(organizer, p)
      await processRivalMailJob({ type: 'join_request', matchId, participantId }, at)
      // Aceptado antes del bloqueo y todavía sin mail: se fuerza el estado.
      await adminSql()`
        UPDATE rival_participants SET status = 'confirmed' WHERE id = ${participantId}`
      await processRivalMailJob({ type: 'accepted', matchId, participantId }, at)
      return { organizer: await notified(organizer), p: await notified(p) }
    }
    const without = await run(false)
    expect(without.organizer).toContain('rival_join_request')
    expect(without.p).toContain('rival_accepted')
    const withBlock = await run(true)
    expect(withBlock.organizer).not.toContain('rival_join_request')
    expect(withBlock.p).not.toContain('rival_accepted')
  })

  it('la alerta de partido nuevo no le llega a quien tiene un bloqueo', async () => {
    const organizer = await welcomed()
    const [p, other] = [await welcomed(), await welcomed()]
    await subscribeAlert(p, { tenantId, onlyGoalkeeper: false })
    await subscribeAlert(other, { tenantId, onlyGoalkeeper: false })
    await blockViaPhase1(p, organizer)
    const matchId = await boardMatch(organizer)
    await processRivalMailJob({ type: 'alert_publish', matchId }, new Date(noon().getTime() - DAY))
    expect(await notified(other)).toContain('rival_alert')
    expect(await notified(p)).not.toContain('rival_alert')
  })
})

// ─── Carreras ────────────────────────────────────────────────────────────

describe('carreras entre bloquear y el aviso', () => {
  async function pending() {
    const s = await published()
    const p = await player()
    await applyToSearch(p, s.searchId, 'field')
    return { s, p, applicationId: await applicationOf(s.searchId, p) }
  }

  it('bloquear mientras se acepta: la aceptación espera y no entra', async () => {
    const { s, p, applicationId } = await pending()
    const result = await race(
      s.owner,
      drizzleSql`SELECT rival_block('application', ${applicationId}::uuid, NULL)`,
      () => decideApplication(s.owner, applicationId, true),
    )
    expect(result.status).toBe('rejected')
    expect(codeOf((result as PromiseRejectedResult).reason)).toBe(
      'rival_search_applicant_unavailable',
    )
    expect(await getSearchContact(p, s.searchId)).toBeNull()
  })

  it('aceptar mientras se bloquea: el bloqueo espera, el jugador queda y no ve el WhatsApp', async () => {
    const { s, p, applicationId } = await pending()
    const result = await race(
      s.owner,
      drizzleSql`SELECT rival_search_decide(${applicationId}::uuid, true)`,
      () => blockPerson(s.owner, { kind: 'application', ref: applicationId, code: null }),
    )
    expect(result.status).toBe('fulfilled')
    expect(await entryOf(s.id, p)).toBeTruthy()
    expect(await getSearchContact(p, s.searchId)).toBeNull()
  })

  it('bloquear mientras se postula: la postulación espera y no entra', async () => {
    const g = await together()
    const [owner, p] = g.people as [string, string]
    const s = await published(2, owner)
    const ref = await g.ref(p)
    const result = await race(
      owner,
      drizzleSql`SELECT rival_block('entry', ${ref.ref}::uuid, ${ref.code})`,
      () => applyToSearch(p, s.searchId, 'field'),
    )
    expect(result.status).toBe('rejected')
    expect(codeOf((result as PromiseRejectedResult).reason)).toBe('rival_search_closed')
  })

  it('bloquearse los dos a la vez no traba a ninguno', async () => {
    const g = await together()
    const [a, b] = g.people as [string, string]
    const [refA, refB] = [await g.ref(a), await g.ref(b)]
    await Promise.all([blockPerson(a, refB), blockPerson(b, refA)])
    expect(await blocksBetween(a, b)).toBe(2)
  })
})

// ─── Denunciar ───────────────────────────────────────────────────────────

describe('denunciar', () => {
  it('motivos cerrados; a un nombre, solo "ofende"', async () => {
    const g = await together()
    const [a, b] = g.people as [string, string]
    await rejects(
      'rival_invalid_report',
      reportPerson(a, await g.ref(b), 'insulto' as 'aggression'),
    )
    const [guest] = await adminSql()<Array<{ id: string }>>`
      INSERT INTO rival_matchday_entries (matchday_id, origin, added_by_player_id, guest_name,
        guest_relation, role, status, queue_seq)
      VALUES (${g.id}, 'guest', ${b}, 'Fulano', 'friend', 'field', 'starter', 90)
      RETURNING id`
    const name = { kind: 'guest' as const, ref: guest!.id, code: g.code }
    await rejects('rival_invalid_report', reportPerson(a, name, 'aggression'))
    await rejects('rival_not_found', reportPerson(b, name, 'offensive_name'))
    await reportPerson(a, name, 'offensive_name')
  })

  it('una por persona cada 30 días, y dos a la vez dejan una', async () => {
    const g = await together()
    const [a, b] = g.people as [string, string]
    const ref = await g.ref(b)
    const results = await Promise.allSettled([
      reportPerson(a, ref, 'aggression'),
      reportPerson(a, ref, 'whatsapp_spam'),
    ])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    const failed = results.find((r) => r.status === 'rejected') as PromiseRejectedResult
    expect(codeOf(failed.reason)).toBe('rival_person_reported')
    await adminSql()`UPDATE rival_person_reports SET created_at = now() - interval '31 days'
      WHERE reporter_player_id = ${a}`
    await reportPerson(a, ref, 'aggression')
  })

  it('hasta 5 por día, aunque salgan todas juntas', async () => {
    const g = await together(9)
    const [me, ...rest] = g.people as [string, ...string[]]
    const refs = await Promise.all(rest.map((p) => g.ref(p)))
    const results = await Promise.allSettled(refs.map((r) => reportPerson(me, r, 'offensive_name')))
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(5)
    for (const r of results) {
      if (r.status === 'rejected') expect(codeOf(r.reason)).toBe('rival_report_limit')
    }
  }, 60_000)

  it('"no vino" solo lo dice quien maneja, de quien entró por aviso, con la hora pasada', async () => {
    const s = await published()
    const p = await player()
    await applyToSearch(p, s.searchId, 'field')
    const applicationId = await applicationOf(s.searchId, p)
    await decideApplication(s.owner, applicationId, true)
    const ref: PersonRef = { kind: 'application', ref: applicationId, code: null }
    await rejects('rival_invalid_report', reportPerson(s.owner, ref, 'no_show_search'))
    expect(await listAcceptedApplicants(s.owner, s.code)).toEqual([])
    await link(s.id, -2)
    expect(await listAcceptedApplicants(s.owner, s.code)).toEqual([
      { applicationId, nickname: await nickname(p) },
    ])
    expect(await listAcceptedApplicants(p, s.code)).toEqual([])
    expect(await getPersonInfo(s.owner, ref)).toMatchObject({ canReportNoShow: true })
    await reportPerson(s.owner, ref, 'no_show_search')
    // Del que publicó, el aceptado no puede decir "no vino".
    await rejects(
      'rival_invalid_report',
      reportPerson(p, { kind: 'publisher', ref: s.searchId, code: null }, 'no_show_search'),
    )
  })

  it('una denuncia sola no cambia nada', async () => {
    const s = await published()
    const p = await player()
    await applyToSearch(p, s.searchId, 'field')
    const applicationId = await applicationOf(s.searchId, p)
    await decideApplication(s.owner, applicationId, true)
    const snapshot = async () => ({
      card: await adminSql()`SELECT * FROM rival_player_cards WHERE player_id = ${p}`,
      player: await adminSql()`SELECT status, avatar_url FROM players WHERE id = ${p}`,
      entries: await adminSql()`SELECT id, status FROM rival_matchday_entries
        WHERE matchday_id = ${s.id} ORDER BY id`,
      search: await adminSql()`SELECT hidden_at, closed_at FROM rival_searches
        WHERE id = ${s.searchId}`,
      blocks: await blocksBetween(s.owner, p),
      contact: await getSearchContact(p, s.searchId),
    })
    const was = await snapshot()
    await reportPerson(
      s.owner,
      { kind: 'application', ref: applicationId, code: null },
      'underage_suspected',
    )
    expect(await snapshot()).toEqual(was)
  })
})

// ─── Revisar (rol worker) ────────────────────────────────────────────────

async function queued(targetId: string) {
  return (await listReviewQueue()).reports.find((r) => r.targetId === targetId)
}

/** Lo que mostraría la tarjeta: lo que se manda al decidir. */
const seen = async (targetId: string) => {
  const card = await queued(targetId)
  return {
    reportIds: card?.reportIds ?? [],
    name: card?.name ?? '',
    photoUrl: card?.photoUrl ?? null,
  }
}
const seenSearch = async (searchId: string) =>
  (await listReviewQueue()).searches.find((r) => r.searchId === searchId)?.reportIds ?? []

const auditFor = (resourceId: string) =>
  adminSql()<Array<{ action: string; actor_id: string; metadata: Record<string, unknown> | null }>>`
    SELECT action, actor_id, metadata FROM audit_logs WHERE resource_id = ${resourceId}
    ORDER BY created_at, action`

const reportRows = (targetId: string) =>
  adminSql()<Array<{ status: string; actions: string[] }>>`
    SELECT status, actions FROM rival_person_reports
    WHERE COALESCE(target_player_id, target_entry_id, target_fijo_id, target_club_id) = ${targetId}`

async function reportedPlayer(reason: 'offensive_name' | 'aggression' = 'offensive_name') {
  const g = await together()
  const [a, b] = g.people as [string, string]
  await reportPerson(a, await g.ref(b), reason)
  return { g, reporter: a, target: b }
}

/**
 * La moderación toma sus denuncias, la otra operación llega y queda esperando, y recién ahí
 * se escribe. Si se traban, una de las dos falla con `deadlock detected`.
 */
async function moderateAgainst(
  targetId: string,
  kind: 'player' | 'guest',
  action: 'nickname_removed' | 'name_removed',
  other: () => Promise<unknown>,
): Promise<void> {
  const { reportIds: ids } = await seen(targetId)
  const list = drizzleSql.join(
    ids.map((id) => drizzleSql`${id}::uuid`),
    drizzleSql`, `,
  )
  let second!: Promise<PromiseSettledResult<unknown>[]>
  await withDisposableWorkerDb(15_000, (db) =>
    db.transaction(async (tx) => {
      await tx.execute(drizzleSql`SELECT rival_mod_lock(${kind}, ${targetId}::uuid)`)
      second = Promise.allSettled([other()])
      await waitForLockWaiter()
      await tx.execute(drizzleSql`SELECT rival_mod_measure(${kind}, ${targetId}::uuid, ${action},
        ARRAY[${list}], true)`)
    }),
  )
  const [result] = await second
  if (result!.status === 'rejected') throw result!.reason
}

describe('moderar mientras la persona se baja o borra la cuenta', () => {
  it('sacar el nombre de un invitado contra "Me bajo" de quien lo anotó', async () => {
    const g = await together(3)
    const [viewer, adder] = g.people as [string, string, string]
    const [m] = await adminSql()<Array<{ id: string; code: string }>>`
      SELECT d.id, d.invite_code AS code FROM rival_matchday_entries e
      JOIN rival_matchdays d ON d.id = e.matchday_id
      WHERE e.player_id = ${adder} ORDER BY d.created_at DESC LIMIT 1`
    const [guest] = await adminSql()<Array<{ id: string }>>`
      INSERT INTO rival_matchday_entries (matchday_id, origin, added_by_player_id, guest_name,
        guest_relation, role, status, queue_seq)
      VALUES (${m!.id}, 'guest', ${adder}, 'Fulano', 'friend', 'field', 'starter', 91)
      RETURNING id`
    await reportPerson(viewer, { kind: 'guest', ref: guest!.id, code: m!.code }, 'offensive_name')
    await moderateAgainst(guest!.id, 'guest', 'name_removed', () => leaveMatchday(adder, m!.code))
  })

  it.each(['denunciado', 'quien denunció'])(
    'sacar el apodo contra la baja de cuenta del %s',
    async (who) => {
      const { reporter, target } = await reportedPlayer()
      const gone = who === 'denunciado' ? target : reporter
      await moderateAgainst(target, 'player', 'nickname_removed', () => anonymizePlayer(gone))
    },
  )

  it('sacar la foto no espera a quien se está sumando a un partido', async () => {
    const { target } = await reportedPlayer()
    await adminSql()`UPDATE players SET avatar_url = 'https://img.test/a.jpg' WHERE id = ${target}`
    const m = await match()
    await withPlayerContext(target, async (tx) => {
      // Sin confirmar: el alta del lugar tiene tomada su cuenta.
      await tx.execute(drizzleSql`SELECT * FROM rival_md_join(${m.code}, 'field')`)
      expect(await removePhoto(target, await seen(target), ADMIN_ID)).toBe('done')
    })
  })
})

describe('revisar en el super admin', () => {
  it('lee y escribe con el rol worker de verdad', async () => {
    const rows = await withDisposableWorkerDb(5_000, async (db) =>
      db.execute(drizzleSql`SELECT current_user AS u`),
    )
    expect((rows as unknown as Row[])[0]!.u).toBe('turnogol_worker')
  })

  it('agresión y posible menor van primeras, y no muestra quién denunció', async () => {
    const urgent = await reportedPlayer('aggression')
    const plain = await reportedPlayer()
    const queue = await listReviewQueue()
    const at = (id: string) => queue.reports.findIndex((r) => r.targetId === id)
    expect(at(urgent.target)).toBeLessThan(at(plain.target))
    expect(queue.reports[at(urgent.target)]).toMatchObject({ urgent: true, reporters: 1 })
    expect(JSON.stringify(queue)).not.toContain(urgent.reporter)
    expect(JSON.stringify(queue)).not.toContain(plain.reporter)
  })

  it('sacar el apodo deja "Jugador", pide otro y audita; elegirlo apaga el aviso', async () => {
    const { target } = await reportedPlayer()
    expect(await wasNicknameRemoved(target)).toBe(false)
    await removeNickname(target, await seen(target), ADMIN_ID)
    expect(await nickname(target)).toBe('Jugador')
    expect(await wasNicknameRemoved(target)).toBe(true)
    expect(await queued(target)).toBeUndefined()
    expect(await reportRows(target)).toEqual([
      { status: 'actioned', actions: ['nickname_removed'] },
    ])
    expect(await auditFor(target)).toMatchObject([
      { action: 'rival.nickname_removed', actor_id: ADMIN_ID },
    ])
    await acceptRivalCard(target, 'Nuevo')
    expect(await wasNicknameRemoved(target)).toBe(false)
    // Un segundo clic sobre algo ya cerrado no hace nada ni audita.
    await removeNickname(target, await seen(target), ADMIN_ID)
    expect(await nickname(target)).toBe('Nuevo')
    expect(await auditFor(target)).toHaveLength(1)
  })

  it('una agresión queda a la vista tras la medida, hasta que se cierra a mano', async () => {
    const { target } = await reportedPlayer('aggression')
    await adminSql()`UPDATE players SET avatar_url = 'https://example.com/a.jpg'
      WHERE id = ${target}`
    await removePhoto(target, await seen(target), ADMIN_ID)
    const [row] = await adminSql()`SELECT avatar_url FROM players WHERE id = ${target}`
    expect(row!.avatar_url).toBeNull()
    expect(await queued(target)).toMatchObject({ acted: true, canRemovePhoto: false })
    await closeReport('player', target, await seen(target), ADMIN_ID)
    expect(await queued(target)).toBeUndefined()
    expect((await auditFor(target)).map((a) => a.action)).toEqual([
      'rival.avatar_removed',
      'rival.report_closed',
    ])
    expect((await auditFor(target))[1]!.metadata).toEqual({ outcome: 'actioned' })
  })

  it('una denuncia que entró después no se cierra ni se actúa sin verla', async () => {
    const g = await together(3)
    const [a, b, target] = g.people as [string, string, string]
    await reportPerson(a, await g.ref(target), 'offensive_name')
    const old = await seen(target)
    await reportPerson(b, await g.ref(target), 'underage_suspected')
    const was = await nickname(target)
    expect(await closeReport('player', target, old, ADMIN_ID)).toBe('stale')
    expect(await removeNickname(target, old, ADMIN_ID)).toBe('stale')
    expect(await nickname(target)).toBe(was)
    expect((await reportRows(target)).map((r) => r.status)).toEqual(['open', 'open'])
    expect(await auditFor(target)).toEqual([])
    expect(await queued(target)).toMatchObject({
      urgent: true,
      reasons: expect.arrayContaining(['offensive_name', 'underage_suspected']),
    })
    // Control: habiéndolas visto, sí.
    expect(await closeReport('player', target, await seen(target), ADMIN_ID)).toBe('done')
  })

  it('si cambiaron el apodo o la foto, no se saca lo que nadie miró', async () => {
    const { target } = await reportedPlayer()
    await adminSql()`UPDATE players SET avatar_url = 'https://img.test/vieja.jpg' WHERE id = ${target}`
    const old = await seen(target)
    await adminSql()`UPDATE players SET avatar_url = 'https://img.test/nueva.jpg' WHERE id = ${target}`
    await adminSql()`UPDATE rival_player_cards SET nickname = 'Otro' WHERE player_id = ${target}`
    expect(await removePhoto(target, old, ADMIN_ID)).toBe('stale')
    expect(await removeNickname(target, old, ADMIN_ID)).toBe('stale')
    expect(await nickname(target)).toBe('Otro')
    const [row] = await adminSql()`SELECT avatar_url FROM players WHERE id = ${target}`
    expect(row!.avatar_url).toBe('https://img.test/nueva.jpg')
    // Control: mirando lo de ahora, sí.
    expect(await removePhoto(target, await seen(target), ADMIN_ID)).toBe('done')
    expect(await removeNickname(target, await seen(target), ADMIN_ID)).toBe('done')
  })

  it('lo mismo con un aviso: con denuncias sin ver no se vuelve a mostrar', async () => {
    const s = await published()
    await reportSearch(await player(), s.searchId, 'spam')
    const old = await seenSearch(s.searchId)
    await reportSearch(await player(), s.searchId, 'minor')
    await adminSql()`UPDATE rival_searches SET hidden_at = now() WHERE id = ${s.searchId}`
    expect(await setSearchHidden(s.searchId, false, old, ADMIN_ID)).toBe('stale')
    const [row] = await adminSql()`SELECT hidden_at FROM rival_searches WHERE id = ${s.searchId}`
    expect(row!.hidden_at).not.toBeNull()
  })

  it('el nombre de un invitado que ya reclamó su lugar también se saca', async () => {
    const m = await match()
    const [viewer, claimer] = [await player(), await player()]
    const [guest] = await adminSql()<Array<{ id: string }>>`
      INSERT INTO rival_matchday_entries (matchday_id, origin, added_by_player_id, guest_name,
        guest_relation, role, status, queue_seq)
      VALUES (${m.id}, 'guest', ${m.owner}, 'Fulano', 'friend', 'field', 'starter', 90)
      RETURNING id`
    await reportPerson(viewer, { kind: 'guest', ref: guest!.id, code: m.code }, 'offensive_name')
    await adminSql()`UPDATE rival_matchday_entries SET player_id = ${claimer}, claimed_at = now()
      WHERE id = ${guest!.id}`
    await removeName('guest', guest!.id, await seen(guest!.id), ADMIN_ID)
    const [row] = await adminSql()`
      SELECT guest_name FROM rival_matchday_entries WHERE id = ${guest!.id}`
    expect(row!.guest_name).toBeNull()
  })

  it('desestimar no toca nada', async () => {
    const { target } = await reportedPlayer()
    const was = await nickname(target)
    await closeReport('player', target, await seen(target), ADMIN_ID)
    expect(await nickname(target)).toBe(was)
    expect(await reportRows(target)).toEqual([{ status: 'dismissed', actions: [] }])
    expect(await auditFor(target)).toMatchObject([{ metadata: { outcome: 'dismissed' } }])
  })

  it('saca el nombre de un invitado, de un Fijo y de un club', async () => {
    const fijo = await match({ kind: 'fijo' })
    const viewer = await player()
    const su = adminSql()
    const [f] = await su<{ fijo_id: string }[]>`
      SELECT fijo_id FROM rival_matchdays WHERE id = ${fijo.id}`
    await su`UPDATE rival_fijos SET name = 'Los Feos', name_is_custom = true
      WHERE id = ${f!.fijo_id}`
    const [guest] = await su<{ id: string }[]>`
      INSERT INTO rival_matchday_entries (matchday_id, origin, added_by_player_id, guest_name,
        guest_relation, role, status, queue_seq)
      VALUES (${fijo.id}, 'guest', ${fijo.owner}, 'Fulano', 'friend', 'field', 'starter', 90)
      RETURNING id`
    const club = await clubWith(1)
    await reportPerson(viewer, { kind: 'fijo', ref: null, code: fijo.code }, 'offensive_name')
    await reportPerson(viewer, { kind: 'guest', ref: guest!.id, code: fijo.code }, 'offensive_name')
    await reportPerson(
      club.captain,
      { kind: 'club', ref: club.clubId, code: null },
      'offensive_name',
    )
    expect(await queued(f!.fijo_id)).toMatchObject({ name: 'Los Feos', canRemoveName: true })

    await removeName('fijo', f!.fijo_id, await seen(f!.fijo_id), ADMIN_ID)
    await removeName('guest', guest!.id, await seen(guest!.id), ADMIN_ID)
    await removeName('club', club.clubId, await seen(club.clubId), ADMIN_ID)

    const [after] = await su`SELECT name, name_is_custom FROM rival_fijos WHERE id = ${f!.fijo_id}`
    expect(after).toMatchObject({ name_is_custom: false })
    expect(after!.name).not.toBe('Los Feos')
    const [g] = await su`SELECT guest_name FROM rival_matchday_entries WHERE id = ${guest!.id}`
    expect(g!.guest_name).toBeNull()
    const [c] = await su`SELECT name FROM rival_clubs WHERE id = ${club.clubId}`
    expect(c!.name).toMatch(/^Club [0-9A-F]{6}$/)
    for (const id of [f!.fijo_id, guest!.id, club.clubId]) {
      expect(await queued(id)).toBeUndefined()
      expect(await auditFor(id)).toMatchObject([{ action: 'rival.name_removed' }])
    }
  })

  it('volver a mostrar un aviso anula las denuncias; ocultarlo lo saca', async () => {
    const s = await published()
    for (let i = 0; i < 3; i++) await reportSearch(await player(), s.searchId, 'spam')
    await adminSql()`UPDATE rival_search_reports SET counts = true WHERE search_id = ${s.searchId}`
    await adminSql()`UPDATE rival_searches SET hidden_at = now() WHERE id = ${s.searchId}`
    const inQueue = async () =>
      (await listReviewQueue()).searches.find((r) => r.searchId === s.searchId)
    expect(await inQueue()).toMatchObject({ hidden: true, reports: 3 })
    await setSearchHidden(s.searchId, false, await seenSearch(s.searchId), ADMIN_ID)
    expect(await inQueue()).toBeUndefined()
    const viewer = await player()
    expect(await getSearch(s.searchId, viewer)).toMatchObject({ isOpen: true })
    // Una denuncia nueva no lo vuelve a ocultar sola.
    await reportSearch(await player(), s.searchId, 'spam')
    expect(await getSearch(s.searchId, viewer)).not.toBeNull()
    await setSearchHidden(s.searchId, true, await seenSearch(s.searchId), ADMIN_ID)
    expect(await getSearch(s.searchId, viewer)).toBeNull()
    expect((await auditFor(s.searchId)).map((a) => a.action)).toEqual([
      'rival.search_restored',
      'rival.search_hidden',
    ])
  })
})

// ─── Datos personales ────────────────────────────────────────────────────

describe('datos personales', () => {
  it('la descarga trae lo propio y, de lo recibido, solo la medida', async () => {
    const { g, reporter, target } = await reportedPlayer()
    await blockPerson(target, await g.ref(reporter))
    await removeNickname(target, await seen(target), ADMIN_ID)
    const download = async (playerId: string) => {
      ;(globalThis as Record<string, unknown>).__AS_PLAYER__ = playerId
      const res = await exportData(new NextRequest('http://localhost/api/player/data-export'))
      expect(res.status).toBe(200)
      return (await res.json()).data.rival.safety
    }
    const mine = await download(target)
    expect(mine.blocked_people.count).toBe(1)
    expect(mine.reports_made).toEqual([])
    expect(mine.measures_taken_on_you).toEqual([
      { measure: 'nickname_removed', taken_at: expect.any(String) },
    ])
    expect(JSON.stringify(mine)).not.toContain(reporter)
    expect(JSON.stringify(mine)).not.toContain('offensive_name')
    const theirs = await download(reporter)
    expect(theirs.blocked_people.count).toBe(0)
    expect(theirs.reports_made).toMatchObject([{ reason: 'offensive_name', about: 'player' }])
    expect(theirs.measures_taken_on_you).toEqual([])
    expect(JSON.stringify(theirs)).not.toContain(target)
  })

  it('borrar la cuenta borra bloqueos y denuncias recibidas, y despersonaliza las hechas', async () => {
    const g = await together(3)
    const [gone, b, c] = g.people as [string, string, string]
    await blockPerson(gone, await g.ref(b))
    await blockPerson(c, await g.ref(gone))
    await blockPerson(c, await g.ref(b))
    await reportPerson(gone, await g.ref(b), 'whatsapp_spam')
    await reportPerson(c, await g.ref(gone), 'aggression')
    await anonymizePlayer(gone)
    expect(await blocksBetween(gone, b)).toBe(0)
    expect(await blocksBetween(gone, c)).toBe(0)
    expect(await blocksBetween(c, b)).toBe(1)
    expect(await reportRows(gone)).toEqual([])
    const [made] = await adminSql()`
      SELECT reporter_player_id, reason FROM rival_person_reports WHERE target_player_id = ${b}`
    expect(made).toEqual({ reporter_player_id: null, reason: 'whatsapp_spam' })
  })

  it('la limpieza borra las desestimadas a los 30 días y el resto a los 12 meses', async () => {
    const su = adminSql()
    const make = async (age: string, status: 'open' | 'dismissed' | 'actioned') => {
      const { target } = await reportedPlayer()
      await su.unsafe(
        `UPDATE rival_person_reports SET created_at = now() - interval '${age}', status = '${status}',
           resolved_at = ${status === 'open' ? 'NULL' : `now() - interval '${age}'`},
           actions = ${status === 'actioned' ? `'{nickname_removed}'` : `'{}'`},
           acted_at = ${status === 'actioned' ? 'now()' : 'NULL'}
         WHERE target_player_id = '${target}'`,
      )
      return target
    }
    const gone = [
      await make('31 days', 'dismissed'),
      await make('13 months', 'open'),
      await make('13 months', 'actioned'),
    ]
    const kept = [
      await make('29 days', 'dismissed'),
      await make('11 months', 'open'),
      await make('11 months', 'actioned'),
    ]
    await runDataRetentionCleanup()
    for (const id of gone) expect(await reportRows(id)).toHaveLength(0)
    for (const id of kept) expect(await reportRows(id)).toHaveLength(1)
  }, 60_000)
})

// ─── Prueba de mutación ──────────────────────────────────────────────────

describe('la suite mide de verdad', () => {
  it('abrir el permiso a mano se ve', async () => {
    const p = await player()
    await adminSql()`GRANT SELECT ON rival_blocks TO turnogol_app`
    try {
      await q(p, drizzleSql`SELECT * FROM rival_blocks`)
    } finally {
      await adminSql()`REVOKE SELECT ON rival_blocks FROM turnogol_app`
    }
    await rejectsPermission(q(p, drizzleSql`SELECT * FROM rival_blocks`))
  })
})

// ─── Club ────────────────────────────────────────────────────────────────

let clubSeq = 0

async function clubWith(n: number) {
  const captain = await player()
  const clubId = await createClub(captain, {
    name: `Club Freno ${++clubSeq}`,
    look: { initials: 'CF', shield: 'swiss', pattern: 'sash', colorA: 'blue', colorB: 'yellow' },
    homeTenantId: tenantId,
    number: 10,
  })
  const [t] = await adminSql()<Array<{ invite_token: string }>>`
    SELECT invite_token FROM rival_clubs WHERE id = ${clubId}`
  const members = [captain]
  for (let i = 1; i < n; i++) {
    const p = await player()
    await joinClub(p, t!.invite_token, 10 + i)
    members.push(p)
  }
  return { clubId, captain, members }
}
