/**
 * RIVAL Fase 1, Sprint 2, entrega 3 — Post-partido (migr. 134), medido con el
 * ROL REAL de la app (`turnogol_app`, sin BYPASSRLS) por `withPlayerContext`.
 *
 * Mismo arnés que `rival-teams-app-role.test.ts`: LOGIN del rol mientras dura
 * el archivo y siembra por el pool admin. Lo que corre como el worker (baja de
 * cuenta, wipe, purga, export) va con `SET LOCAL ROLE turnogol_worker` sobre el
 * pool admin: en CI no existe `WORKER_DATABASE_URL`.
 *
 * Los partidos se arman a futuro (lo exige `rival_md_create`) y después se
 * corren al pasado desde el pool admin: la hora del partido sin turno, o la de
 * la reserva vinculada. Cada rechazo lleva su control: lo mismo hecho por quien
 * SÍ puede, o en el momento en que SÍ se puede.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('@/shared/jobs/boss', () => ({ getBoss: async () => ({ send: vi.fn() }) }))
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn(), captureMessage: vi.fn() }))
import { sql as drizzleSql, type SQL } from 'drizzle-orm'
import { closeSql, getDb, getSql, getWorkerSql, withPlayerContext } from '@/shared/db/client'
import { rivalErrorCode } from '@/shared/db/pg-errors'
import { artTodayStr } from '@/shared/dates/art'
import { adminSql } from '../helpers/admin-db'
import {
  cleanupAll,
  createTestPlayer,
  createTestStaffUser,
  createTestTenant,
} from '../helpers/tenant'
import { insertBooking, insertCourt } from '../helpers/factories'
import { getMatchdayResult, saveResult } from '@/modules/rival/matchday.service'
import type { ResultInput } from '@/modules/rival/matchday.types'

const APP_TEST_PASSWORD = 'turnogol_app_rival_results'
const DEFAULT_URL = 'postgres://postgres:postgres@127.0.0.1:54322/postgres'
const POOL_MAX = '16'
const TERMS = 'rival-fase1-2026-12-11'

let prevAppUrl: string | undefined
let prevAdminUrl: string | undefined
let prevPoolMax: string | undefined
let prevAppVerifier: string | null = null
let appCouldLoginBefore = false

let tenantId: string
let courtId: string

type Row = Record<string, unknown>

beforeAll(async () => {
  getSql()
  getWorkerSql()
  await closeSql()
  const original = process.env.DATABASE_URL ?? DEFAULT_URL
  prevAdminUrl = process.env.TEST_ADMIN_DATABASE_URL
  process.env.TEST_ADMIN_DATABASE_URL = original
  prevPoolMax = process.env.DATABASE_POOL_MAX
  process.env.DATABASE_POOL_MAX = POOL_MAX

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
  courtId = await insertCourt(su, tenantId)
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
  const run = async (tx: Parameters<Parameters<typeof withPlayerContext>[1]>[0]): Promise<Row[]> =>
    (await tx.execute(statement)) as unknown as Row[]
  if (playerId === null) return getDb().transaction(run)
  return withPlayerContext(playerId, run)
}

function pgCode(e: unknown): string | undefined {
  const any = e as { code?: string; cause?: { code?: string } }
  return any?.code ?? any?.cause?.code
}

async function caught(p: Promise<unknown>): Promise<unknown> {
  try {
    await p
  } catch (e) {
    return e
  }
  throw new Error('la operación debía fallar y salió bien')
}

async function rejectsRival(code: string, p: Promise<unknown>): Promise<void> {
  const e = await caught(p)
  expect(rivalErrorCode(e), `error recibido: ${String((e as Error).message).slice(0, 200)}`).toBe(
    code,
  )
}

async function rejectsPermission(p: Promise<unknown>): Promise<void> {
  const e = await caught(p)
  expect(pgCode(e), `error recibido: ${String((e as Error).message).slice(0, 200)}`).toBe('42501')
}

async function player(withCard = true): Promise<string> {
  const id = (await createTestPlayer(adminSql())).id
  if (withCard) {
    await q(id, drizzleSql`SELECT rival_card_accept(${`J${id.slice(0, 6)}`}, ${TERMS})`)
  }
  return id
}

function slot(hours: number): Date {
  const d = new Date(Date.now() + hours * 3_600_000)
  d.setUTCSeconds(0, 0)
  return d
}

async function create(actor: string, o: { fijo?: boolean } = {}) {
  const rows = await q(
    actor,
    drizzleSql`SELECT * FROM rival_md_create(
      ${tenantId}::uuid, ${o.fijo ? 'fijo' : 'casual'}, NULL::uuid, NULL::uuid,
      ${slot(48).toISOString()}::timestamptz, 5::int, 10::int, 'field')`,
  )
  return { id: String(rows[0]!.matchday_id), code: String(rows[0]!.invite_code) }
}

async function join(actor: string, code: string) {
  const rows = await q(actor, drizzleSql`SELECT * FROM rival_md_join(${code}, 'field')`)
  return rows[0] as { entry_id: string; status: string }
}

async function addGuest(actor: string, code: string) {
  const rows = await q(
    actor,
    drizzleSql`SELECT * FROM rival_md_add_guest(${code}, 'Invi', 'friend', 'field')`,
  )
  return rows[0] as { entry_id: string; status: string }
}

function uuidArray(ids: readonly string[]): SQL {
  if (ids.length === 0) return drizzleSql`ARRAY[]::uuid[]`
  return drizzleSql`ARRAY[${drizzleSql.join(
    ids.map((id) => drizzleSql`${id}::uuid`),
    drizzleSql`, `,
  )}]::uuid[]`
}

function intArray(values: readonly number[]): SQL {
  if (values.length === 0) return drizzleSql`ARRAY[]::int[]`
  return drizzleSql`ARRAY[${drizzleSql.join(
    values.map((v) => drizzleSql`${v}::int`),
    drizzleSql`, `,
  )}]::int[]`
}

type Payload = {
  white: string[]
  bib: string[]
  removed?: string[]
  ws?: number
  bs?: number
  split?: boolean
  goals?: Array<[string, number]>
  ownW?: number
  ownB?: number
  figura?: string | null
}

function saveRaw(actor: string, code: string, p: Payload) {
  const goals = p.goals ?? []
  return q(
    actor,
    drizzleSql`SELECT * FROM rival_md_save_result(${code}, ${p.ws ?? 3}::int, ${p.bs ?? 2}::int,
      ${p.split ?? true}, ${uuidArray(p.white)}, ${uuidArray(p.bib)}, ${uuidArray(p.removed ?? [])},
      ${uuidArray(goals.map((g) => g[0]))}, ${intArray(goals.map((g) => g[1]))},
      ${p.ownW ?? 0}::int, ${p.ownB ?? 0}::int, ${p.figura ?? null}::uuid)`,
  )
}

type Entry = {
  id: string
  status: string
  team: string | null
  goals: number
  player_id: string | null
}

async function entries(matchdayId: string): Promise<Entry[]> {
  return adminSql()<Entry[]>`
    SELECT id, status, team, goals, player_id FROM rival_matchday_entries
    WHERE matchday_id = ${matchdayId} ORDER BY queue_seq`
}

async function resultRow(matchdayId: string) {
  const [r] = await adminSql()<
    Array<{
      white_score: number
      bib_score: number
      split: boolean
      figura_entry_id: string | null
      saved_by: string | null
      first_saved_at: Date
    }>
  >`SELECT white_score, bib_score, split, figura_entry_id, saved_by, first_saved_at
    FROM rival_matchday_results WHERE matchday_id = ${matchdayId}`
  return r ?? null
}

/** Corre la hora del partido (sin turno) `hoursAgo` horas al pasado. */
async function playedAgo(matchdayId: string, hoursAgo: number) {
  await adminSql()`UPDATE rival_matchdays
    SET starts_at = now() - make_interval(secs => ${hoursAgo * 3600})
    WHERE id = ${matchdayId}`
}

/**
 * Partido con el creador y `extra` jugadores más (todos titulares), ya jugado: empezó hace 2 h, así
 * que sin turno terminó hace 1 h (el resultado abre al terminar, migr. 143).
 */
async function played(extra: number, o: { fijo?: boolean } = {}) {
  const creator = await player()
  const m = await create(creator, o)
  const others: string[] = []
  for (let i = 0; i < extra; i++) {
    const p = await player()
    await join(p, m.code)
    others.push(p)
  }
  await playedAgo(m.id, 2)
  const starters = (await entries(m.id)).filter((e) => e.status === 'starter').map((e) => e.id)
  const half = Math.ceil(starters.length / 2)
  return {
    creator,
    ...m,
    others,
    starters,
    white: starters.slice(0, half),
    bib: starters.slice(half),
  }
}

function asWorker<T>(fn: (tx: ReturnType<typeof adminSql>) => Promise<T>): Promise<T> {
  return adminSql().begin(async (tx) => {
    await tx`SET LOCAL ROLE turnogol_worker`
    return fn(tx as unknown as ReturnType<typeof adminSql>)
  }) as Promise<T>
}

// ─── 1. Acceso ───────────────────────────────────────────────────────────

describe('1. deny-all: la app llega solo por las funciones', () => {
  it('la app no lee ni escribe rival_matchday_results directo', async () => {
    const p = await player()
    await rejectsPermission(q(p, drizzleSql`SELECT * FROM rival_matchday_results LIMIT 1`))
    await rejectsPermission(
      q(p, drizzleSql`DELETE FROM rival_matchday_results WHERE matchday_id = gen_random_uuid()`),
    )
  })

  it('la app no ejecuta la baja de cuenta; anon y authenticated no ejecutan nada nuevo', async () => {
    const p = await player()
    await rejectsPermission(q(p, drizzleSql`SELECT rival_md_release_player(${p}::uuid)`))
    const rows = await adminSql()<Array<{ fn: string; role: string }>>`
      SELECT p.oid::regprocedure::text AS fn, r.rolname AS role
      FROM pg_proc p CROSS JOIN pg_roles r
      WHERE p.proname IN ('rival_md_save_result', 'rival_md_result', 'rival_md_release_player')
        AND r.rolname IN ('authenticated', 'anon')
        AND has_function_privilege(r.oid, p.oid, 'EXECUTE')`
    expect(rows).toEqual([])
  })

  it('las dos funciones nuevas conservan su search_path (SECURITY DEFINER endurecida)', async () => {
    const rows = await adminSql()<
      Array<{ proname: string; secdef: boolean; cfg: string[] | null }>
    >`
      SELECT proname, prosecdef AS secdef, proconfig AS cfg FROM pg_proc
      WHERE proname IN ('rival_md_save_result', 'rival_md_result', 'rival_md_release_player')
      ORDER BY proname`
    expect(rows).toHaveLength(3)
    for (const r of rows) {
      expect(r.secdef).toBe(true)
      expect(r.cfg).toContain('search_path=public, pg_temp')
    }
  })
})

// ─── 2. Guardar ──────────────────────────────────────────────────────────

describe('2. rival_md_save_result: quién, cuándo y qué', () => {
  it('guarda marcador, equipos finales, goles y Figura; no sube a nadie del banco', async () => {
    const m = await played(9)
    const bench = await join(await player(), m.code).catch(() => null)
    // Pasada la hora, "Voy" ya no anota: el banco queda como estaba (vacío).
    expect(bench).toBeNull()
    const rows = await saveRaw(m.creator, m.code, {
      white: m.white,
      bib: m.bib,
      ws: 4,
      bs: 3,
      goals: [
        [m.white[0]!, 2],
        [m.bib[0]!, 3],
      ],
      ownW: 1,
      figura: m.white[0]!,
    })
    expect(rows).toEqual([{ outcome: 'saved', entry_id: null }])
    const r = await resultRow(m.id)
    expect(r).toMatchObject({
      white_score: 4,
      bib_score: 3,
      split: true,
      figura_entry_id: m.white[0],
      saved_by: m.creator,
    })
    const es = await entries(m.id)
    expect(es.find((e) => e.id === m.white[0])).toMatchObject({ team: 'white', goals: 2 })
    expect(es.find((e) => e.id === m.bib[0])).toMatchObject({ team: 'bib', goals: 3 })
    expect(es.filter((e) => e.goals > 0)).toHaveLength(2)
  })

  it('quien no gestiona (aunque jugó) no carga: control, el creador sí', async () => {
    const m = await played(5)
    await rejectsRival(
      'rival_forbidden_transition',
      saveRaw(m.others[0]!, m.code, { white: m.white, bib: m.bib }),
    )
    expect(await resultRow(m.id)).toBeNull()
    await saveRaw(m.creator, m.code, { white: m.white, bib: m.bib })
    expect(await resultRow(m.id)).not.toBeNull()
  })

  it('el admin del Fijo carga; un miembro común no', async () => {
    const m = await played(5, { fijo: true })
    const [fijo] = await adminSql()<Array<{ fijo_id: string }>>`
      SELECT fijo_id FROM rival_matchdays WHERE id = ${m.id}`
    const admin = m.others[0]!
    const member = m.others[1]!
    await adminSql()`INSERT INTO rival_fijo_members (fijo_id, player_id, role)
      VALUES (${fijo!.fijo_id}, ${admin}, 'admin'), (${fijo!.fijo_id}, ${member}, 'member')
      ON CONFLICT (fijo_id, player_id) DO UPDATE SET role = EXCLUDED.role, left_at = NULL`
    await rejectsRival(
      'rival_forbidden_transition',
      saveRaw(member, m.code, { white: m.white, bib: m.bib }),
    )
    await saveRaw(admin, m.code, { white: m.white, bib: m.bib })
    expect((await resultRow(m.id))?.saved_by).toBe(admin)
  })

  it('sin sesión: rival_no_session', async () => {
    const m = await played(3)
    await rejectsRival('rival_no_session', saveRaw(null as unknown as string, m.code, m))
  })

  it('antes de la hora: rival_result_early (control: terminado, sí)', async () => {
    const m = await played(3)
    await adminSql()`UPDATE rival_matchdays SET starts_at = now() + interval '5 minutes' WHERE id = ${m.id}`
    await rejectsRival('rival_result_early', saveRaw(m.creator, m.code, m))
    await playedAgo(m.id, 61 / 60)
    await saveRaw(m.creator, m.code, m)
    expect(await resultRow(m.id)).not.toBeNull()
  })

  it('en juego no se carga: sin turno, hasta la hora + 60 min (migr. 143)', async () => {
    const m = await played(3)
    await playedAgo(m.id, 59 / 60)
    await rejectsRival('rival_result_early', saveRaw(m.creator, m.code, m))
    expect(await resultRow(m.id)).toBeNull()
    await playedAgo(m.id, 61 / 60)
    await saveRaw(m.creator, m.code, m)
    expect(await resultRow(m.id)).not.toBeNull()
  })

  it('en juego no se carga: con turno, hasta su hora de fin (un evento largo, migr. 143)', async () => {
    const m = await played(3)
    const today = artTodayStr()
    const booking = await insertBooking(adminSql(), {
      tenantId,
      courtId,
      date: today,
      status: 'confirmed',
    })
    // Empezó hace 2 h y termina en 1 h: un evento de 3 horas del staff.
    await adminSql()`UPDATE bookings SET starts_at = now() - interval '2 hours',
        ends_at = now() + interval '1 hour' WHERE id = ${booking}`
    await adminSql()`UPDATE rival_matchdays SET booking_id = ${booking}, booking_linked = true WHERE id = ${m.id}`
    await rejectsRival('rival_result_early', saveRaw(m.creator, m.code, m))
    const [o] = await q(m.creator, drizzleSql`SELECT rival_md_result_opens_at(${m.code}) AS t`)
    expect(new Date(String(o?.t)).getTime()).toBeGreaterThan(Date.now())
    await adminSql()`UPDATE bookings SET ends_at = now() - interval '1 minute' WHERE id = ${booking}`
    await saveRaw(m.creator, m.code, m)
    expect(await resultRow(m.id)).not.toBeNull()
  })

  it('ventana de 7 días: a los 7 días justos, cerrado; un rato antes, abierto', async () => {
    const m = await played(3)
    await playedAgo(m.id, 7 * 24)
    await rejectsRival('rival_result_closed', saveRaw(m.creator, m.code, m))
    await playedAgo(m.id, 7 * 24 - 0.1)
    await saveRaw(m.creator, m.code, m)
    expect(await resultRow(m.id)).not.toBeNull()
  })

  it('la ventana usa la hora VIGENTE del turno (si el complejo lo movió, la nueva)', async () => {
    const m = await played(3)
    // El partido dice "hace 1 h", pero el turno vinculado es de hace 8 días: manda el turno.
    const old = new Date(Date.now() - 8 * 86_400_000).toISOString().slice(0, 10)
    const booking = await insertBooking(adminSql(), {
      tenantId,
      courtId,
      date: old,
      status: 'confirmed',
    })
    await adminSql()`UPDATE rival_matchdays SET booking_id = ${booking}, booking_linked = true WHERE id = ${m.id}`
    await rejectsRival('rival_result_closed', saveRaw(m.creator, m.code, m))
    // Y al revés: el turno se movió a mañana → todavía no se jugó.
    const tomorrow = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)
    await adminSql()`UPDATE bookings SET date = ${tomorrow}::date,
        starts_at = (${tomorrow}::date + time '14:00') AT TIME ZONE 'America/Argentina/Buenos_Aires',
        ends_at = (${tomorrow}::date + time '15:00') AT TIME ZONE 'America/Argentina/Buenos_Aires'
      WHERE id = ${booking}`
    await rejectsRival('rival_result_early', saveRaw(m.creator, m.code, m))
  })

  it('corregir: hasta 24 h después de la primera carga, y first_saved_at no se mueve', async () => {
    const m = await played(3)
    await saveRaw(m.creator, m.code, { ...m, ws: 1, bs: 0 })
    const first = (await resultRow(m.id))!.first_saved_at
    await saveRaw(m.creator, m.code, { ...m, ws: 2, bs: 2 })
    const r = await resultRow(m.id)
    expect(r).toMatchObject({ white_score: 2, bib_score: 2 })
    expect(r!.first_saved_at).toEqual(first)
    await adminSql()`UPDATE rival_matchday_results SET first_saved_at = now() - interval '24 hours'
      WHERE matchday_id = ${m.id}`
    await rejectsRival('rival_result_closed', saveRaw(m.creator, m.code, { ...m, ws: 9 }))
    expect((await resultRow(m.id))!.white_score).toBe(2)
  })

  it('partido cancelado o turno cancelado por el complejo: no se carga', async () => {
    const m1 = await played(3)
    await adminSql()`UPDATE rival_matchdays SET status = 'canceled', canceled_at = now() WHERE id = ${m1.id}`
    await rejectsRival('rival_canceled', saveRaw(m1.creator, m1.code, m1))

    const m2 = await played(3)
    const b = await insertBooking(adminSql(), { tenantId, courtId, status: 'canceled_no_refund' })
    await adminSql()`UPDATE rival_matchdays SET booking_id = ${b}, booking_linked = true WHERE id = ${m2.id}`
    await rejectsRival('rival_booking_lost', saveRaw(m2.creator, m2.code, m2))
  })

  it('cambió el plantel: stale con los titulares de ahora y no escribe', async () => {
    const m = await played(5)
    const rows = await saveRaw(m.creator, m.code, { white: m.white.slice(1), bib: m.bib })
    expect(rows.every((r) => r.outcome === 'stale')).toBe(true)
    expect(rows.map((r) => r.entry_id).sort()).toEqual([...m.starters].sort())
    expect(await resultRow(m.id)).toBeNull()
  })

  it('topes: goles + en contra de un lado no pasan su marcador (control: justo el marcador, sí)', async () => {
    const m = await played(5)
    const p = { white: m.white, bib: m.bib, ws: 3, bs: 1 }
    await rejectsRival(
      'rival_goals_over',
      saveRaw(m.creator, m.code, { ...p, goals: [[m.white[0]!, 3]], ownW: 1 }),
    )
    await rejectsRival(
      'rival_goals_over',
      saveRaw(m.creator, m.code, { ...p, goals: [[m.bib[0]!, 2]] }),
    )
    await saveRaw(m.creator, m.code, { ...p, goals: [[m.white[0]!, 2]], ownW: 1, ownB: 1 })
    expect((await resultRow(m.id))?.white_score).toBe(3)
  })

  it('Figura: una, entre los que jugaron; un quitado o el banco no (rival_figura_invalid)', async () => {
    const m = await played(5)
    const removed = m.bib[m.bib.length - 1]!
    await rejectsRival(
      'rival_figura_invalid',
      saveRaw(m.creator, m.code, {
        white: m.white,
        bib: m.bib.slice(0, -1),
        removed: [removed],
        figura: removed,
      }),
    )
    await rejectsRival(
      'rival_figura_invalid',
      saveRaw(m.creator, m.code, { white: m.white, bib: m.bib, figura: crypto.randomUUID() }),
    )
    await saveRaw(m.creator, m.code, { white: m.white, bib: m.bib, figura: m.bib[0]! })
    expect((await resultRow(m.id))?.figura_entry_id).toBe(m.bib[0])
  })

  it('entrada mal armada: rival_invalid_input', async () => {
    const m = await played(5)
    const bad: Payload[] = [
      { white: [...m.white, m.bib[0]!], bib: m.bib }, // repetido entre equipos
      { white: m.white, bib: m.bib, goals: [[crypto.randomUUID(), 1]] }, // goleador ajeno
      { white: m.white, bib: m.bib, goals: [[m.white[0]!, 0]] }, // cero goles
      { white: m.white, bib: m.bib, ws: 100 },
      { white: m.white, bib: m.bib, ownW: -1 },
      { white: m.starters, bib: [], split: false, goals: [[m.white[0]!, 1]] }, // sin equipos, con goles
      { white: m.starters, bib: [], split: false, ownB: 1 },
      { white: m.white, bib: m.bib, split: false }, // sin equipos, con pechera
    ]
    for (const p of bad) {
      await rejectsRival('rival_invalid_input', saveRaw(m.creator, m.code, p))
    }
    expect(await resultRow(m.id)).toBeNull()
  })

  it('"Guardar solo el marcador": sin equipos ni goles, Figura sí', async () => {
    const m = await played(5)
    await saveRaw(m.creator, m.code, {
      white: m.starters,
      bib: [],
      split: false,
      ws: 4,
      bs: 4,
      figura: m.starters[2]!,
    })
    expect(await resultRow(m.id)).toMatchObject({ split: false, figura_entry_id: m.starters[2] })
    expect((await entries(m.id)).every((e) => e.team === null && e.goals === 0)).toBe(true)
  })

  it('"Ajustar quiénes vinieron": borra el lugar (sin registro de ausencia)', async () => {
    const m = await played(5)
    const gone = m.bib[m.bib.length - 1]!
    await saveRaw(m.creator, m.code, { white: m.white, bib: m.bib.slice(0, -1), removed: [gone] })
    const es = await entries(m.id)
    expect(es.map((e) => e.id)).not.toContain(gone)
    const [md] = await adminSql()<Array<{ starters_count: number }>>`
      SELECT starters_count FROM rival_matchdays WHERE id = ${m.id}`
    expect(md!.starters_count).toBe(m.starters.length - 1)
  })

  it('la corrección pisa goles viejos: quien ya no tiene goles queda en 0', async () => {
    const m = await played(5)
    await saveRaw(m.creator, m.code, { ...m, ws: 2, goals: [[m.white[0]!, 2]] })
    await saveRaw(m.creator, m.code, { ...m, ws: 2, goals: [[m.white[1]!, 1]] })
    const es = await entries(m.id)
    expect(es.find((e) => e.id === m.white[0])!.goals).toBe(0)
    expect(es.find((e) => e.id === m.white[1])!.goals).toBe(1)
  })

  it('un invitado puede ser goleador y Figura', async () => {
    const creator = await player()
    const m = await create(creator)
    const guest = await addGuest(creator, m.code)
    for (let i = 0; i < 3; i++) await join(await player(), m.code)
    await playedAgo(m.id, 2)
    const starters = (await entries(m.id)).map((e) => e.id)
    const white = starters.slice(0, 3)
    const bib = starters.slice(3)
    const side = white.includes(guest.entry_id) ? 'white' : 'bib'
    await saveRaw(creator, m.code, {
      white,
      bib,
      ws: 1,
      bs: 1,
      goals: [[guest.entry_id, 1]],
      figura: guest.entry_id,
    })
    expect((await resultRow(m.id))?.figura_entry_id).toBe(guest.entry_id)
    expect((await entries(m.id)).find((e) => e.id === guest.entry_id)).toMatchObject({
      team: side,
      goals: 1,
    })
  })
})

// ─── 3. Leer ─────────────────────────────────────────────────────────────

describe('2c. igual que "Voy": carta, cuenta activa y sin baneo', () => {
  it('baneado por el complejo no carga (control: el ban automático no frena y, sin ban, sí)', async () => {
    const m = await played(3)
    const staff = await createTestStaffUser()
    const ok = { white: m.white, bib: m.bib, ws: 1, bs: 0 }
    // Ban automático (ausencias): no frena RIVAL, como en "Voy".
    await adminSql()`INSERT INTO tenant_player_bans (tenant_id, player_id, reason)
      VALUES (${tenantId}, ${m.creator}, 'auto')`
    expect((await saveRaw(m.creator, m.code, ok))[0]).toMatchObject({ outcome: 'saved' })
    await adminSql()`UPDATE tenant_player_bans SET banned_by = ${staff.id}
      WHERE tenant_id = ${tenantId} AND player_id = ${m.creator}`
    await rejectsRival('rival_banned', saveRaw(m.creator, m.code, { ...ok, ws: 2 }))
    expect((await resultRow(m.id))?.white_score).toBe(1)
  })

  it('cuenta baneada o dada de baja: rival_banned; sin carta: rival_welcome_required', async () => {
    const m = await played(3)
    const ok = { white: m.white, bib: m.bib, ws: 1, bs: 0 }
    await adminSql()`UPDATE players SET status = 'banned' WHERE id = ${m.creator}`
    await rejectsRival('rival_banned', saveRaw(m.creator, m.code, ok))
    await adminSql()`UPDATE players SET status = 'active' WHERE id = ${m.creator}`
    await adminSql()`DELETE FROM rival_player_cards WHERE player_id = ${m.creator}`
    await rejectsRival('rival_welcome_required', saveRaw(m.creator, m.code, ok))
    expect(await resultRow(m.id)).toBeNull()
  })
})

describe('2b. candado de baja de cuenta', () => {
  it('guardar el resultado espera a una baja de cuenta en curso (candado de lockPlayerRemoval)', async () => {
    const m = await played(3)
    let release!: () => void
    const gate = new Promise<void>((res) => (release = res))
    let held!: () => void
    const heldP = new Promise<void>((res) => (held = res))
    const removal = adminSql().begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(hashtextextended(${'player-removal:' + m.creator}, 0))`
      held()
      await gate
    })
    await heldP
    const saveP = saveRaw(m.creator, m.code, { white: m.white, bib: m.bib, ws: 1, bs: 0 })
    let waiting = false
    for (let i = 0; i < 200 && !waiting; i++) {
      const [r] = await adminSql()<Array<{ n: number }>>`
        SELECT count(*)::int AS n FROM pg_stat_activity
        WHERE usename = 'turnogol_app' AND wait_event_type = 'Lock' AND wait_event = 'advisory'`
      waiting = (r?.n ?? 0) > 0
      if (!waiting) await new Promise((res) => setTimeout(res, 25))
    }
    release()
    await removal
    expect((await saveP)[0]).toMatchObject({ outcome: 'saved' })
    expect(waiting).toBe(true)
  })
})

describe('3. rival_md_result: solo con sesión', () => {
  it('sin sesión, cero filas aunque haya resultado (las reglas: link Y cuenta)', async () => {
    const m = await played(3)
    await saveRaw(m.creator, m.code, { ...m, ws: 1, bs: 0 })
    expect(await q(null, drizzleSql`SELECT * FROM rival_md_result(${m.code})`)).toEqual([])
  })

  it('con sesión (aunque no haya jugado): marcador, equipos, goles, Figura y sello', async () => {
    const m = await played(5)
    await saveRaw(m.creator, m.code, {
      ...m,
      ws: 2,
      bs: 1,
      goals: [
        [m.white[0]!, 2],
        [m.bib[0]!, 1],
      ],
      figura: m.bib[0]!,
    })
    const stranger = await player()
    const r = await getMatchdayResult(stranger, m.code)
    expect(r).toMatchObject({
      whiteScore: 2,
      bibScore: 1,
      split: true,
      figuraEntryId: m.bib[0],
      verified: false,
      correctable: false,
      white: m.white,
      bib: m.bib,
      goals: { [m.white[0]!]: 2, [m.bib[0]!]: 1 },
    })
    expect((await getMatchdayResult(m.creator, m.code))?.correctable).toBe(true)
  })

  it('sin resultado: null; con turno vivo, verified', async () => {
    const m = await played(3)
    expect(await getMatchdayResult(m.creator, m.code)).toBeNull()
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)
    const b = await insertBooking(adminSql(), {
      tenantId,
      courtId,
      date: yesterday,
      status: 'confirmed',
    })
    await adminSql()`UPDATE rival_matchdays SET booking_id = ${b}, booking_linked = true WHERE id = ${m.id}`
    await saveRaw(m.creator, m.code, m)
    expect((await getMatchdayResult(m.creator, m.code))?.verified).toBe(true)
  })

  it('nunca devuelve player_id ni nombres', async () => {
    const m = await played(3)
    await saveRaw(m.creator, m.code, m)
    const [r] = await q(m.creator, drizzleSql`SELECT * FROM rival_md_result(${m.code})`)
    expect(Object.keys(r!).sort()).toEqual(
      [
        'bib_entries',
        'bib_score',
        'correctable',
        'figura_entry_id',
        'first_saved_at',
        'goal_counts',
        'goal_entries',
        'own_goals_bib',
        'own_goals_white',
        'split',
        'verified',
        'white_entries',
        'white_score',
      ].sort(),
    )
  })
})

// ─── 4. Servicio ─────────────────────────────────────────────────────────

describe('4. servicio saveResult', () => {
  it('guarda, y si cambió el plantel devuelve stale con los titulares de ahora', async () => {
    const m = await played(5)
    const base: ResultInput = {
      whiteScore: 1,
      bibScore: 0,
      split: true,
      white: m.white.slice(1),
      bib: m.bib,
      removed: [],
      goals: [],
      ownGoalsWhite: 0,
      ownGoalsBib: 0,
      figuraEntryId: null,
    }
    const stale = await saveResult(m.creator, m.code, base)
    expect(stale.outcome).toBe('stale')
    if (stale.outcome === 'stale') {
      expect(stale.starters.map((s) => s.entryId).sort()).toEqual([...m.starters].sort())
    }
    expect(await saveResult(m.creator, m.code, { ...base, white: m.white })).toEqual({
      outcome: 'saved',
    })
  })

  it('sin ningún titular (la base devuelve cero filas): stale, nunca "guardado"', async () => {
    const m = await played(3)
    await adminSql()`DELETE FROM rival_matchday_entries WHERE matchday_id = ${m.id}`
    const res = await saveResult(m.creator, m.code, {
      whiteScore: 1,
      bibScore: 0,
      split: false,
      white: m.white,
      bib: [],
      removed: [],
      goals: [],
      ownGoalsWhite: 0,
      ownGoalsBib: 0,
      figuraEntryId: null,
    })
    expect(res).toEqual({ outcome: 'stale', starters: [] })
    expect(await resultRow(m.id)).toBeNull()
  })
})

// ─── 5. Datos personales ─────────────────────────────────────────────────

describe('5. baja de cuenta, wipe y purga', () => {
  it('baja del creador con resultado: el marcador queda, su lugar y su Figura se van, nadie sube, no se cancela', async () => {
    const creator = await player()
    const m = await create(creator)
    const others: string[] = []
    for (let i = 0; i < 9; i++) {
      const p = await player()
      await join(p, m.code)
      others.push(p)
    }
    const benchPlayer = await player()
    const bench = await join(benchPlayer, m.code)
    expect(bench.status).toBe('bench')
    await playedAgo(m.id, 2)
    const es = await entries(m.id)
    const starters = es.filter((e) => e.status === 'starter').map((e) => e.id)
    const mine = es.find((e) => e.player_id === creator)!.id
    const white = starters.slice(0, 5)
    const bib = starters.slice(5)
    const mySide = white.includes(mine) ? 'white' : 'bib'
    await saveRaw(creator, m.code, {
      white,
      bib,
      ws: mySide === 'white' ? 3 : 0,
      bs: mySide === 'bib' ? 3 : 0,
      goals: [[mine, 3]],
      figura: mine,
    })

    await asWorker((tx) => tx`SELECT rival_md_release_player(${creator}::uuid)`)

    const r = await resultRow(m.id)
    expect(r).toMatchObject({ figura_entry_id: null, saved_by: null })
    expect(r!.white_score + r!.bib_score).toBe(3)
    const after = await entries(m.id)
    expect(after.map((e) => e.id)).not.toContain(mine)
    expect(after.find((e) => e.id === bench.entry_id)!.status).toBe('bench')
    const [md] = await adminSql()<Array<{ status: string }>>`
      SELECT status FROM rival_matchdays WHERE id = ${m.id}`
    expect(md!.status).toBe('open')
    // Sin creador y sin Fijo, nadie más lo puede corregir: el resultado sigue visible.
    expect((await getMatchdayResult(others[0]!, m.code))?.figuraEntryId).toBeNull()
  })

  it('baja de quien cargó (admin del Fijo, no creador): saved_by queda NULL', async () => {
    const m = await played(5, { fijo: true })
    const [fijo] = await adminSql()<Array<{ fijo_id: string }>>`
      SELECT fijo_id FROM rival_matchdays WHERE id = ${m.id}`
    const admin = m.others[0]!
    await adminSql()`INSERT INTO rival_fijo_members (fijo_id, player_id, role)
      VALUES (${fijo!.fijo_id}, ${admin}, 'admin')
      ON CONFLICT (fijo_id, player_id) DO UPDATE SET role = 'admin', left_at = NULL`
    await saveRaw(admin, m.code, m)
    await asWorker((tx) => tx`SELECT rival_md_release_player(${admin}::uuid)`)
    expect((await resultRow(m.id))?.saved_by).toBeNull()
  })

  it('wipe por complejo y purga a 12 meses (como el worker): el resultado cae por CASCADE', async () => {
    const m1 = await played(3)
    await saveRaw(m1.creator, m1.code, { ...m1, figura: m1.white[0]! })
    await asWorker((tx) => tx`DELETE FROM rival_matchdays WHERE id = ${m1.id}`)
    expect(await resultRow(m1.id)).toBeNull()

    const m2 = await played(3)
    await saveRaw(m2.creator, m2.code, m2)
    await adminSql()`UPDATE rival_matchdays SET starts_at = now() - interval '13 months' WHERE id = ${m2.id}`
    await asWorker(
      (tx) => tx`DELETE FROM rival_matchdays WHERE starts_at < NOW() - INTERVAL '12 months'`,
    )
    expect(await resultRow(m2.id)).toBeNull()
  })

  it('el worker lee la tabla (export) y no la escribe', async () => {
    const m = await played(3)
    await saveRaw(m.creator, m.code, m)
    const rows = await asWorker(
      (tx) => tx`SELECT white_score FROM rival_matchday_results WHERE matchday_id = ${m.id}`,
    )
    expect(rows).toHaveLength(1)
    const e = await caught(
      asWorker(
        (tx) => tx`UPDATE rival_matchday_results SET white_score = 9 WHERE matchday_id = ${m.id}`,
      ),
    )
    expect(pgCode(e)).toBe('42501')
  })
})
