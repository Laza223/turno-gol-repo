/**
 * RIVAL Fase 1, Sprint 3, entrega 6 — "Se busca" (migr. 142), medido con el ROL REAL de la app.
 *
 * Carreras con dos conexiones: postularse dos veces a la vez, aceptar dos para un solo lugar,
 * cerrar el aviso mientras alguien se postula y la baja de cuenta durante una postulación y una
 * aceptación. Prueba de mutación al final: abrir un permiso a mano tiene que verse.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sql as drizzleSql, type SQL } from 'drizzle-orm'
import { closeSql, getDb, getSql, getWorkerSql, withPlayerContext } from '@/shared/db/client'
import { acceptClubMatch, createClubMatch } from '@/modules/rival/club-match.service'
import { createClub, joinClub } from '@/modules/rival/club.service'
import { createMatchday, joinMatchday, leaveMatchday } from '@/modules/rival/matchday.service'
import { RivalError } from '@/modules/rival/rival.errors'
import {
  applyToSearch,
  listAppliedSearches,
  closeSearch,
  decideApplication,
  getMatchSearch,
  getSearch,
  getSearchApplicants,
  getSearchContact,
  listSearches,
  publishSearch,
  reportSearch,
  withdrawApplication,
} from '@/modules/rival/search.service'
import type { PublishSearchInput } from '@/modules/rival/search.types'
import { rivalErrorCode } from '@/shared/db/pg-errors'
import { adminSql } from '../helpers/admin-db'
import { insertCourt } from '../helpers/factories'
import {
  cleanupAll,
  createTestPlayer,
  createTestStaffUser,
  createTestTenant,
} from '../helpers/tenant'

const APP_TEST_PASSWORD = 'turnogol_app_rival_searches'
const DEFAULT_URL = 'postgres://postgres:postgres@127.0.0.1:54322/postgres'
const TERMS = 'rival-fase1-2026-12-20'
const PHONE = '5491122223333'
const HOUR = 3_600_000

let prevAppUrl: string | undefined
let prevAdminUrl: string | undefined
let prevPoolMax: string | undefined
let prevAppVerifier: string | null = null
let appCouldLoginBefore = false
let tenantId: string

type Row = Record<string, unknown>

beforeAll(async () => {
  getSql()
  getWorkerSql()
  await closeSql()
  const original = process.env.DATABASE_URL ?? DEFAULT_URL
  prevAdminUrl = process.env.TEST_ADMIN_DATABASE_URL
  process.env.TEST_ADMIN_DATABASE_URL = original
  prevPoolMax = process.env.DATABASE_POOL_MAX
  process.env.DATABASE_POOL_MAX = '30'

  const su = adminSql()
  const before = (
    await su<Array<{ can_login: boolean; verifier: string | null }>>`
      SELECT rolcanlogin AS can_login, rolpassword AS verifier
      FROM pg_authid WHERE rolname = 'turnogol_app'
    `
  )[0]
  appCouldLoginBefore = before?.can_login === true
  prevAppVerifier = before?.verifier ?? null
  await su.unsafe(`ALTER ROLE turnogol_app LOGIN PASSWORD '${APP_TEST_PASSWORD}'`)

  prevAppUrl = process.env.DATABASE_URL
  const appUrl = new URL(original)
  appUrl.username = 'turnogol_app'
  appUrl.password = APP_TEST_PASSWORD
  process.env.DATABASE_URL = appUrl.toString()

  await cleanupAll(su)
  tenantId = (await createTestTenant(su)).id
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
  if (prevAppUrl === undefined) delete process.env.DATABASE_URL
  else process.env.DATABASE_URL = prevAppUrl
  if (prevAdminUrl === undefined) delete process.env.TEST_ADMIN_DATABASE_URL
  else process.env.TEST_ADMIN_DATABASE_URL = prevAdminUrl
  if (prevPoolMax === undefined) delete process.env.DATABASE_POOL_MAX
  else process.env.DATABASE_POOL_MAX = prevPoolMax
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

function codeOf(e: unknown): string | null {
  return e instanceof RivalError ? e.code : rivalErrorCode(e)
}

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
  await q(id, drizzleSql`SELECT rival_card_accept(${`S${++seq}`}, ${TERMS})`)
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

async function idOf(code: string): Promise<string> {
  const [m] = await adminSql()<Array<{ id: string }>>`
    SELECT id FROM rival_matchdays WHERE invite_code = ${code}`
  return m!.id
}

/** Un partido suelto de F5 con turno vinculado; el que arma queda anotado. */
async function match(o: { linked?: boolean; kind?: 'casual' | 'fijo' } = {}) {
  const owner = await player()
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
  const id = await idOf(code)
  if (o.linked !== false) await link(id)
  return { owner, code, id }
}

const players = (n: number, goalkeeper = false): PublishSearchInput => ({
  players: n,
  goalkeeper,
  rival: false,
  phone: PHONE,
})

async function published(n = 1) {
  const m = await match()
  const searchId = await publishSearch(m.owner, m.code, players(n))
  return { ...m, searchId }
}

async function applicationOf(searchId: string, playerId: string): Promise<string> {
  const [r] = await adminSql()<Array<{ id: string }>>`
    SELECT id FROM rival_search_applications
    WHERE search_id = ${searchId} AND player_id = ${playerId}`
  return r!.id
}

async function inMatch(matchdayId: string, playerId: string): Promise<boolean> {
  const [r] = await adminSql()<Array<{ n: number }>>`
    SELECT count(*)::int AS n FROM rival_matchday_entries
    WHERE matchday_id = ${matchdayId} AND player_id = ${playerId}`
  return r!.n > 0
}

async function count(table: string, where: string): Promise<number> {
  const [r] = await adminSql().unsafe<Array<{ n: number }>>(
    `SELECT count(*)::int AS n FROM ${table} WHERE ${where}`,
  )
  return r!.n
}

/** La baja de cuenta, como la hace la anonimización: candado exclusivo y la función. */
async function deleteAccount(playerId: string): Promise<void> {
  await adminSql().begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${'player-removal:' + playerId}, 0))`
    await tx`SELECT rival_md_release_player(${playerId}::uuid)`
  })
}

/** Deja el partido lleno salvo `free` lugares, con anotados de verdad. */
async function fill(code: string, free: number): Promise<void> {
  // F5: 10 lugares base y hasta 4 extra; el que armó ya ocupa uno.
  const [m] = await adminSql()<Array<{ max_starters: number; starters_count: number }>>`
    SELECT max_starters, starters_count FROM rival_matchdays WHERE invite_code = ${code}`
  for (let i = m!.starters_count; i < m!.max_starters - free; i++) {
    await joinMatchday(await player(), code, 'field')
  }
}

// ─── Permisos ────────────────────────────────────────────────────────────

const NEW_TABLES = [
  'rival_searches',
  'rival_search_contacts',
  'rival_search_applications',
  'rival_search_reports',
] as const

describe('Se busca con el rol real: permisos', () => {
  it('la app no lee ni escribe las tablas nuevas', async () => {
    const p = await player()
    for (const t of NEW_TABLES) {
      await rejectsPermission(q(p, drizzleSql.raw(`SELECT * FROM ${t}`)))
      await rejectsPermission(q(p, drizzleSql.raw(`DELETE FROM ${t}`)))
    }
  })

  it('los helpers no se pueden llamar desde la app', async () => {
    const p = await player()
    await rejectsPermission(q(p, drizzleSql`SELECT * FROM rival_search_state(gen_random_uuid())`))
    await rejectsPermission(q(p, drizzleSql`SELECT rival_md_release_player(gen_random_uuid())`))
  })
})

// ─── Publicar ────────────────────────────────────────────────────────────

describe('Publicar', () => {
  it('sin turno vinculado no se publica', async () => {
    const m = await match({ linked: false })
    await rejects('rival_search_unlinked', publishSearch(m.owner, m.code, players(1)))
  })

  it('solo quien maneja el partido, y no más lugares de los libres', async () => {
    const m = await match()
    await rejects('rival_forbidden_transition', publishSearch(await player(), m.code, players(1)))
    await rejects('rival_search_nothing', publishSearch(m.owner, m.code, players(14)))
  })

  it('un aviso abierto por partido: dos publicaciones a la vez dan el mismo', async () => {
    const m = await match()
    const [a, b] = await Promise.all([
      publishSearch(m.owner, m.code, players(1)),
      publishSearch(m.owner, m.code, players(1)),
    ])
    expect(a).toBe(b)
    expect(await count('rival_searches', `matchday_id = '${m.id}'`)).toBe(1)
  })

  it('sin sesión se ve el aviso sin ninguna persona ni el link del partido', async () => {
    const s = await published()
    const pub = await getSearch(s.searchId, null)
    expect(pub).toMatchObject({ isOpen: true, needPlayers: 1, code: null, club: null })
    expect(JSON.stringify(pub)).not.toContain(PHONE)
    expect(JSON.stringify(pub)).not.toContain(s.code)
    expect(JSON.stringify(pub)).not.toMatch(/"S\d+"/)
  })

  it('el tablón nuevo no muestra el propio y sí el ajeno', async () => {
    const s = await published()
    const href = `/rival/aviso/${s.searchId}`
    expect((await listSearches(s.owner)).map((i) => i.href)).not.toContain(href)
    await adminSql()`UPDATE tenants SET marketplace_visible = true,
      settings = settings || '{"onboarding_completed": true}'::jsonb WHERE id = ${tenantId}`
    expect((await listSearches(await player())).map((i) => i.href)).toContain(href)
  })
})

// ─── Postularse, aceptar y el WhatsApp ───────────────────────────────────

describe('Postularse y aceptar', () => {
  it('pendiente no ve el WhatsApp; aceptado entra al partido y lo ve', async () => {
    const s = await published()
    const p = await player()
    await applyToSearch(p, s.searchId, 'field')
    expect(await getSearchContact(p, s.searchId)).toBeNull()
    const applicants = await getSearchApplicants(s.owner, s.searchId)
    expect(applicants).toHaveLength(1)
    expect(JSON.stringify(applicants)).not.toContain(p)
    await decideApplication(s.owner, applicants[0]!.applicationId, true)
    expect(await inMatch(s.id, p)).toBe(true)
    expect(await getSearchContact(p, s.searchId)).toBe(PHONE)
    expect((await getSearch(s.searchId, p))?.code).toBe(s.code)
    // Se completó: se cierra solo.
    expect((await getSearch(s.searchId, null))?.isOpen).toBe(false)
  })

  it('quien se baja, o pasada la hora, deja de ver el WhatsApp', async () => {
    const s = await published()
    const p = await player()
    await applyToSearch(p, s.searchId, 'field')
    await decideApplication(s.owner, await applicationOf(s.searchId, p), true)
    await leaveMatchday(p, s.code)
    expect(await getSearchContact(p, s.searchId)).toBeNull()

    const s2 = await published()
    const p2 = await player()
    await applyToSearch(p2, s2.searchId, 'field')
    await decideApplication(s2.owner, await applicationOf(s2.searchId, p2), true)
    await link(s2.id, -2)
    expect(await getSearchContact(p2, s2.searchId)).toBeNull()
  })

  it('ni quien maneja ve el WhatsApp por el camino del postulado, ni un ajeno los postulados', async () => {
    const s = await published()
    expect(await getSearchContact(await player(), s.searchId)).toBeNull()
    await rejects('rival_not_found', getSearchApplicants(await player(), s.searchId))
    await rejects('rival_search_own', applyToSearch(s.owner, s.searchId, 'field'))
  })

  it('el descartado y el que llega tarde reciben lo mismo', async () => {
    const s = await published()
    const out = await player()
    await applyToSearch(out, s.searchId, 'field')
    await decideApplication(s.owner, await applicationOf(s.searchId, out), false)
    await rejects('rival_search_closed', applyToSearch(out, s.searchId, 'field'))
    await closeSearch(s.owner, s.searchId)
    await rejects('rival_search_closed', applyToSearch(await player(), s.searchId, 'field'))
  })

  it('mis postulaciones que esperan: solo las mías, hasta que se resuelven', async () => {
    const s = await published()
    const p = await player()
    const hrefs = async (who: string) => (await listAppliedSearches(who)).map((a) => a.href)
    expect(await hrefs(p)).toEqual([])
    await applyToSearch(p, s.searchId, 'field')
    expect(await hrefs(p)).toEqual([`/rival/aviso/${s.searchId}`])
    expect(await hrefs(s.owner)).toEqual([])
    expect(await hrefs(await player())).toEqual([])
    // Como en el tablón: el aviso de una cuenta suspendida de TurnoGol no se muestra.
    await adminSql()`UPDATE players SET status = 'banned' WHERE id = ${s.owner}`
    expect(await hrefs(p)).toEqual([])
    await adminSql()`UPDATE players SET status = 'active' WHERE id = ${s.owner}`
    await decideApplication(s.owner, await applicationOf(s.searchId, p), false)
    expect(await hrefs(p)).toEqual([])
  })

  it('retirarse deja volver a postularse', async () => {
    const s = await published()
    const p = await player()
    await applyToSearch(p, s.searchId, 'field')
    await withdrawApplication(p, s.searchId)
    expect((await getMatchSearch(s.owner, s.code))?.pending).toBe(0)
    await applyToSearch(p, s.searchId, 'field')
    expect((await getMatchSearch(s.owner, s.code))?.pending).toBe(1)
  })

  it('hasta 5 postulaciones pendientes a la vez', async () => {
    const p = await player()
    for (let i = 0; i < 5; i++) await applyToSearch(p, (await published()).searchId, 'field')
    await rejects('rival_search_limit', applyToSearch(p, (await published()).searchId, 'field'))
  }, 30_000)

  it('un baneado por el complejo no se postula ni entra', async () => {
    const s = await published()
    const p = await player()
    await applyToSearch(p, s.searchId, 'field')
    const staff = await createTestStaffUser(adminSql())
    await adminSql()`
      INSERT INTO tenant_player_bans (tenant_id, player_id, reason, banned_by)
      VALUES (${tenantId}, ${p}, 'prueba', ${staff.id})`
    await rejects(
      'rival_search_applicant_unavailable',
      decideApplication(s.owner, await applicationOf(s.searchId, p), true),
    )
    await rejects('rival_banned', applyToSearch(p, (await published()).searchId, 'field'))
  })

  it('el aceptado entra al partido, no al Fijo', async () => {
    const m = await match({ kind: 'fijo' })
    const searchId = await publishSearch(m.owner, m.code, players(1))
    const p = await player()
    await applyToSearch(p, searchId, 'field')
    await decideApplication(m.owner, await applicationOf(searchId, p), true)
    const member = () => count('rival_fijo_members', `player_id = '${p}'`)
    expect(await member()).toBe(0)
    await leaveMatchday(p, m.code)
    await joinMatchday(p, m.code, 'field')
    expect(await member()).toBe(0)
    // Bajarse, volver a postularse, retirarse y "Voy": sigue sin entrar al grupo.
    await leaveMatchday(p, m.code)
    await applyToSearch(p, searchId, 'field')
    await joinMatchday(p, m.code, 'field')
    expect(await member()).toBe(0)
    await leaveMatchday(p, m.code)
    await applyToSearch(p, searchId, 'field').catch(() => undefined)
    await withdrawApplication(p, searchId)
    await joinMatchday(p, m.code, 'field')
    expect(await member()).toBe(0)
  })

  it('si quien publicó deja de manejar el partido, el aviso y su WhatsApp se apagan', async () => {
    const m = await match({ kind: 'fijo' })
    const searchId = await publishSearch(m.owner, m.code, players(2))
    const [admin, p] = [await player(), await player()]
    await joinMatchday(admin, m.code, 'field')
    await applyToSearch(p, searchId, 'field')
    await decideApplication(m.owner, await applicationOf(searchId, p), true)
    expect(await getSearchContact(p, searchId)).toBe(PHONE)
    await adminSql()`UPDATE rival_fijo_members SET role = 'admin' WHERE player_id = ${admin}`
    await adminSql()`UPDATE rival_fijo_members SET left_at = now(), role = 'member'
      WHERE player_id = ${m.owner}`
    await adminSql()`UPDATE rival_matchdays SET creator_player_id = ${admin} WHERE id = ${m.id}`
    expect(await getSearchContact(p, searchId)).toBeNull()
    expect((await getSearch(searchId, null))?.isOpen).toBe(false)
  })

  it('con 3 denuncias que cuentan se oculta y no se vuelve a publicar', async () => {
    const s = await published()
    for (let i = 0; i < 3; i++) await reportSearch(await player(), s.searchId, 'spam')
    await adminSql()`UPDATE rival_search_reports SET counts = true WHERE search_id = ${s.searchId}`
    await reportSearch(await player(), s.searchId, 'spam')
    expect(await getSearch(s.searchId, await player())).toBeNull()
    expect((await getSearch(s.searchId, s.owner))?.isOpen).toBe(false)
    await rejects('rival_search_hidden', publishSearch(s.owner, s.code, players(1)))
  })
})

// ─── Busco rival ─────────────────────────────────────────────────────────

let clubSeq = 0

async function clubWith(n: number) {
  const captain = await player()
  const clubId = await createClub(captain, {
    name: `Club Busca ${++clubSeq}`,
    look: { initials: 'DP', shield: 'swiss', pattern: 'sash', colorA: 'blue', colorB: 'yellow' },
    homeTenantId: tenantId,
    number: 10,
  })
  const [t] = await adminSql()<Array<{ invite_token: string }>>`
    SELECT invite_token FROM rival_clubs WHERE id = ${clubId}`
  for (let i = 1; i < n; i++) await joinClub(await player(), t!.invite_token, 10 + i)
  return { clubId, captain }
}

describe('Busco rival', () => {
  async function rivalSearch() {
    const home = await clubWith(5)
    const { code } = await createClubMatch(home.captain, {
      tenantId,
      bookingId: null,
      startsAt: slot(48),
      format: 5,
      creatorRole: 'field',
    })
    const id = await idOf(code)
    await link(id)
    const searchId = await publishSearch(home.captain, code, {
      players: 0,
      goalkeeper: false,
      rival: true,
      phone: PHONE,
    })
    return { home, code, id, searchId }
  }

  it('solo un capitán de otro club oficial; aceptado, entra como visitante', async () => {
    const s = await rivalSearch()
    await rejects('rival_club_match_ineligible', applyToSearch(await player(), s.searchId, null))
    const away = await clubWith(5)
    await applyToSearch(away.captain, s.searchId, null)
    expect(await getSearchContact(away.captain, s.searchId)).toBeNull()
    await decideApplication(s.home.captain, await applicationOf(s.searchId, away.captain), true)
    expect(await getSearchContact(away.captain, s.searchId)).toBe(PHONE)
    expect((await getSearch(s.searchId, null))?.isOpen).toBe(false)
  }, 30_000)

  it('rival por link y por aviso a la vez: entra uno solo', async () => {
    const s = await rivalSearch()
    const byAd = await clubWith(5)
    const byLink = await clubWith(5)
    await applyToSearch(byAd.captain, s.searchId, null)
    const [t] = await adminSql()<Array<{ rival_token: string }>>`
      SELECT rival_token FROM rival_club_matches WHERE matchday_id = ${s.id}`
    const results = await Promise.allSettled([
      decideApplication(s.home.captain, await applicationOf(s.searchId, byAd.captain), true),
      acceptClubMatch(byLink.captain, s.code, t!.rival_token),
    ])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
  }, 30_000)
})

// ─── Carreras ────────────────────────────────────────────────────────────

describe('Carreras con dos conexiones', () => {
  it('postularse dos veces a la vez deja una postulación', async () => {
    const s = await published()
    const p = await player()
    await Promise.all([
      applyToSearch(p, s.searchId, 'field'),
      applyToSearch(p, s.searchId, 'field'),
    ])
    expect(await count('rival_search_applications', `player_id = '${p}'`)).toBe(1)
  })

  it('dos aceptaciones para un solo lugar: entra uno', async () => {
    const m = await match()
    await fill(m.code, 1)
    const searchId = await publishSearch(m.owner, m.code, players(1))
    const [a, b] = [await player(), await player()]
    await applyToSearch(a, searchId, 'field')
    await applyToSearch(b, searchId, 'field')
    const results = await Promise.allSettled([
      decideApplication(m.owner, await applicationOf(searchId, a), true),
      decideApplication(m.owner, await applicationOf(searchId, b), true),
    ])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    const failed = results.find((r) => r.status === 'rejected') as PromiseRejectedResult
    expect(codeOf(failed.reason)).toBe('rival_search_closed')
    expect(Number(await inMatch(m.id, a)) + Number(await inMatch(m.id, b))).toBe(1)
  }, 30_000)

  it('aceptar contra un "Voy" por el último lugar: nunca se pasa del cupo', async () => {
    const m = await match()
    await fill(m.code, 1)
    const searchId = await publishSearch(m.owner, m.code, players(1))
    const [a, b] = [await player(), await player()]
    await applyToSearch(a, searchId, 'field')
    await Promise.allSettled([
      decideApplication(m.owner, await applicationOf(searchId, a), true),
      joinMatchday(b, m.code, 'field'),
    ])
    const [r] = await adminSql()<Array<{ ok: boolean }>>`
      SELECT (SELECT count(*) FROM rival_matchday_entries e
              WHERE e.matchday_id = m.id AND e.status = 'starter') <= m.max_starters AS ok
      FROM rival_matchdays m WHERE m.id = ${m.id}`
    expect(r!.ok).toBe(true)
  }, 30_000)

  it('cerrar mientras alguien se postula no rompe ni reabre', async () => {
    const s = await published()
    const p = await player()
    const [apply, close] = await Promise.allSettled([
      applyToSearch(p, s.searchId, 'field'),
      closeSearch(s.owner, s.searchId),
    ])
    expect(close.status).toBe('fulfilled')
    if (apply.status === 'rejected') expect(codeOf(apply.reason)).toBe('rival_search_closed')
    expect((await getSearch(s.searchId, null))?.isOpen).toBe(false)
  })

  it('la baja de cuenta durante una postulación no deja nada de la persona', async () => {
    for (let i = 0; i < 4; i++) {
      const s = await published()
      const p = await player()
      await Promise.allSettled([applyToSearch(p, s.searchId, 'field'), deleteAccount(p)])
      expect(await count('rival_search_applications', `player_id = '${p}'`)).toBe(0)
    }
  }, 30_000)

  it('aceptar contra la baja del postulado: no queda anotado', async () => {
    for (let i = 0; i < 4; i++) {
      const s = await published()
      const p = await player()
      await applyToSearch(p, s.searchId, 'field')
      const application = await applicationOf(s.searchId, p)
      await Promise.allSettled([decideApplication(s.owner, application, true), deleteAccount(p)])
      expect(await inMatch(s.id, p)).toBe(false)
    }
  }, 30_000)

  it('la baja de quien publicó cierra el aviso y borra su WhatsApp', async () => {
    const s = await published()
    await reportSearch(await player(), s.searchId, 'spam')
    await deleteAccount(s.owner)
    expect(await count('rival_search_contacts', `search_id = '${s.searchId}'`)).toBe(0)
    expect((await getSearch(s.searchId, null))?.isOpen).toBe(false)
  })
})

// ─── Prueba de mutación ──────────────────────────────────────────────────

describe('Prueba de mutación', () => {
  it('con un permiso abierto a mano, el caso de permisos lo vería', async () => {
    const su = adminSql()
    const p = await player()
    await su.unsafe('GRANT SELECT ON rival_search_contacts TO turnogol_app')
    await su.unsafe(
      'CREATE POLICY tmp_mutation ON rival_search_contacts FOR SELECT TO turnogol_app USING (true)',
    )
    try {
      await published()
      const rows = await q(p, drizzleSql`SELECT * FROM rival_search_contacts`)
      expect(rows.length).toBeGreaterThan(0)
      await expect(
        rejectsPermission(q(p, drizzleSql`SELECT * FROM rival_search_contacts`)),
      ).rejects.toThrow()
    } finally {
      await su.unsafe('DROP POLICY tmp_mutation ON rival_search_contacts')
      await su.unsafe('REVOKE SELECT ON rival_search_contacts FROM turnogol_app')
    }
    await rejectsPermission(q(p, drizzleSql`SELECT * FROM rival_search_contacts`))
  })
})
