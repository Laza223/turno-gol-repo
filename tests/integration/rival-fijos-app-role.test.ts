/**
 * RIVAL Fase 1, Sprint 3, entrega 2 — Mis Fijos (migr. 136), medido con el ROL REAL de la app
 * (`turnogol_app`, sin BYPASSRLS): las tablas son deny-all y las funciones `rival_fijo_*` son la
 * única barrera. Mismo arnés que `rival-matchdays-app-role.test.ts`. Cada rechazo lleva su control.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sql as drizzleSql, type SQL } from 'drizzle-orm'
import { closeSql, getDb, getSql, getWorkerSql, withPlayerContext } from '@/shared/db/client'
import { rivalErrorCode } from '@/shared/db/pg-errors'
import { adminSql } from '../helpers/admin-db'
import { cleanupAll, createTestPlayer, createTestTenant } from '../helpers/tenant'
import { insertBooking, insertCourt } from '../helpers/factories'

const APP_TEST_PASSWORD = 'turnogol_app_rival_fijos'
const DEFAULT_URL = 'postgres://postgres:postgres@127.0.0.1:54322/postgres'
const TERMS = 'rival-fase1-2026-12-15'
const OLD_TERMS = 'rival-fase1-2026-12-12'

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
  process.env.DATABASE_POOL_MAX = '16'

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
  const e = (await caught(p)) as { code?: string; cause?: { code?: string } }
  expect(e.code ?? e.cause?.code).toBe('42501')
}

let nickSeq = 0

async function player(nickname?: string, terms = TERMS): Promise<string> {
  const id = (await createTestPlayer(adminSql())).id
  const nick = nickname ?? `J${++nickSeq}`
  await q(id, drizzleSql`SELECT rival_card_accept(${nick}, ${terms})`)
  return id
}

/** Dentro (o hace) `hours` horas, al minuto. */
function at(hours: number): Date {
  const d = new Date(Date.now() + hours * 3_600_000)
  d.setUTCSeconds(0, 0)
  return d
}

async function create(actor: string, o: { fijoId?: string; startsAt?: Date } = {}) {
  const startsAt = o.startsAt ?? at(48)
  const [r] = await q(
    actor,
    drizzleSql`SELECT * FROM rival_md_create(
      ${tenantId}::uuid, 'fijo', ${o.fijoId ?? null}::uuid, NULL::uuid,
      ${startsAt.toISOString()}::timestamptz, 5, 10, 'field')`,
  )
  const id = String(r!.matchday_id)
  const [m] = await adminSql()<Array<{ fijo_id: string }>>`
    SELECT fijo_id FROM rival_matchdays WHERE id = ${id}`
  return { id, code: String(r!.invite_code), fijoId: m!.fijo_id }
}

function join(actor: string, code: string): Promise<Row[]> {
  return q(actor, drizzleSql`SELECT * FROM rival_md_join(${code}, 'field')`)
}

/** Un Fijo con `admin` como creador y `others` anotados en la próxima fecha. */
async function group(others = 1) {
  const admin = await player()
  // Cada grupo en un horario distinto: un Fijo por creador, complejo y horario.
  const m = await create(admin, { startsAt: at(48 + nickSeq) })
  const members: string[] = []
  for (let i = 0; i < others; i++) {
    const p = await player()
    await join(p, m.code)
    members.push(p)
  }
  return { admin, members, ...m }
}

let bookingDay = 0

/** El turno de una fecha pasada: cada una en otro día, así no se pisan en la cancha. */
async function pastBooking(daysAgo: number, status = 'confirmed'): Promise<string> {
  const date = new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10)
  const hour = 8 + (bookingDay++ % 14)
  const h = (n: number) => `${String(n).padStart(2, '0')}:00`
  return insertBooking(adminSql(), {
    tenantId,
    courtId,
    date,
    timeStart: h(hour),
    timeEnd: h(hour + 1),
    status,
  })
}

type PlayedOpts = {
  daysAgo: number
  white: string[]
  bib?: string[]
  /** `[blancos, pechera]`; sin marcador = no hay resultado. */
  score?: [number, number]
  split?: boolean
  goals?: Record<string, number>
  /** 'unlinked' = sin turno. Otro valor = estado de la reserva. */
  booking?: 'unlinked' | 'confirmed' | 'completed' | 'no_show'
  status?: 'open' | 'canceled'
}

/** Siembra una fecha ya jugada del Fijo (como superusuario: la base no deja armar en el pasado). */
async function played(fijoId: string, creator: string, o: PlayedOpts): Promise<string> {
  const su = adminSql()
  const booking =
    o.booking === 'unlinked' ? null : await pastBooking(o.daysAgo, o.booking ?? 'confirmed')
  const code = Array.from(
    { length: 12 },
    () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 31)],
  ).join('')
  const startsAt = new Date(Date.now() - o.daysAgo * 86_400_000)
  const bib = o.bib ?? []
  const starters = o.white.length + bib.length
  const [m] = await su<Array<{ id: string }>>`
    INSERT INTO rival_matchdays (invite_code, tenant_id, creator_player_id, kind, fijo_id,
      booking_id, booking_linked, starts_at, format, max_starters, starters_count, entry_seq,
      status, canceled_at)
    VALUES (${code}, ${tenantId}, ${creator}, 'fijo', ${fijoId}, ${booking}, ${booking !== null},
      ${startsAt}, 7, 14, ${starters}, ${starters}, ${o.status ?? 'open'},
      ${o.status === 'canceled' ? new Date() : null})
    RETURNING id`
  const split = o.split ?? true
  let seq = 0
  for (const [team, ids] of [
    ['white', o.white],
    ['bib', bib],
  ] as const) {
    for (const p of ids) {
      await su`
        INSERT INTO rival_matchday_entries
          (matchday_id, origin, player_id, role, status, queue_seq, team, goals)
        VALUES (${m!.id}, 'self', ${p}, 'field', 'starter', ${++seq},
          ${split && o.score ? team : null}, ${o.goals?.[p] ?? 0})`
    }
  }
  if (o.score) {
    await su`
      INSERT INTO rival_matchday_results (matchday_id, white_score, bib_score, split)
      VALUES (${m!.id}, ${o.score[0]}, ${o.score[1]}, ${split})`
  }
  return m!.id
}

type TableRow = {
  nickname: string
  points: number
  played: number
  wins: number
  streak: number
  goals: number
  is_me: boolean
}

async function table(actor: string, fijoId: string): Promise<TableRow[]> {
  return (await q(
    actor,
    drizzleSql`SELECT * FROM rival_fijo_table(${fijoId}::uuid)`,
  )) as unknown as TableRow[]
}

async function row(actor: string, fijoId: string, of: string): Promise<TableRow | undefined> {
  const [c] = await adminSql()<Array<{ nickname: string }>>`
    SELECT nickname FROM rival_player_cards WHERE player_id = ${of}`
  return (await table(actor, fijoId)).find((r) => r.nickname === c!.nickname)
}

async function memberId(fijoId: string, p: string): Promise<string> {
  const [r] = await adminSql()<Array<{ member_id: string }>>`
    SELECT member_id FROM rival_fijo_members WHERE fijo_id = ${fijoId} AND player_id = ${p}`
  return r!.member_id
}

async function members(fijoId: string) {
  return adminSql()<Array<{ player_id: string; role: string; left_at: Date | null }>>`
    SELECT player_id, role, left_at FROM rival_fijo_members WHERE fijo_id = ${fijoId}
    ORDER BY joined_at, player_id`
}

async function fijo(fijoId: string) {
  const [r] = await adminSql()<
    Array<{
      name: string
      name_is_custom: boolean
      weekday: number
      local_time: string
      archived_at: Date | null
      creator_left_at: Date | null
    }>
  >`SELECT name, name_is_custom, weekday, local_time, archived_at, creator_left_at
    FROM rival_fijos WHERE id = ${fijoId}`
  return r!
}

const rename = (p: string, f: string, name: string | null) =>
  q(p, drizzleSql`SELECT rival_fijo_rename(${f}::uuid, ${name}::text)`)
const setSlot = async (p: string, f: string, weekday: number, time: string) =>
  (
    await q(
      p,
      drizzleSql`SELECT rival_fijo_set_slot(${f}::uuid, ${weekday}::int, ${time}::time) AS o`,
    )
  )[0]!.o
const setRole = (p: string, f: string, m: string, role: string) =>
  q(p, drizzleSql`SELECT rival_fijo_set_role(${f}::uuid, ${m}::uuid, ${role})`)
const remove = (p: string, f: string, m: string) =>
  q(p, drizzleSql`SELECT rival_fijo_remove_member(${f}::uuid, ${m}::uuid)`)
const leave = (p: string, f: string) => q(p, drizzleSql`SELECT rival_fijo_leave(${f}::uuid)`)

const READS = (f: string) => [
  drizzleSql`SELECT * FROM rival_fijo_summary(${f}::uuid)`,
  drizzleSql`SELECT * FROM rival_fijo_table(${f}::uuid)`,
  drizzleSql`SELECT * FROM rival_fijo_history(${f}::uuid, NULL, 20)`,
  drizzleSql`SELECT * FROM rival_fijo_roster(${f}::uuid)`,
]

/** La baja de cuenta como la corre el worker: rol, candado exclusivo y la función. */
function deleteAccount(p: string) {
  return adminSql().begin(async (tx) => {
    await tx`SET LOCAL ROLE turnogol_worker`
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`player-removal:${p}`}, 0))`
    await tx`SELECT rival_md_release_player(${p}::uuid)`
  })
}

// ─── 1. Acceso ───────────────────────────────────────────────────────────

describe('1. permisos', () => {
  const NEW_FUNCTIONS = [
    'rival_fijo_auto_name',
    'rival_fijo_require_member',
    'rival_fijo_lock_member',
    'rival_fijo_people',
    'rival_fijo_counted',
    'rival_fijo_list',
    'rival_fijo_summary',
    'rival_fijo_table',
    'rival_fijo_history',
    'rival_fijo_roster',
    'rival_md_fijo',
    'rival_card_mine',
    'rival_fijo_rename',
    'rival_fijo_set_slot',
    'rival_fijo_set_role',
    'rival_fijo_remove_member',
    'rival_fijo_leave',
    'rival_name_reset',
  ]

  it('anon y authenticated no ejecutan ninguna; la app, ni helpers ni la moderación', async () => {
    const rows = await adminSql()<Array<{ fn: string; role: string }>>`
      SELECT p.proname AS fn, r.rolname AS role FROM pg_proc p CROSS JOIN pg_roles r
      WHERE p.proname = ANY (${NEW_FUNCTIONS}) AND r.rolname IN ('authenticated', 'anon')
        AND has_function_privilege(r.oid, p.oid, 'EXECUTE')`
    expect(rows).toEqual([])
    const p = await player()
    await rejectsPermission(q(p, drizzleSql`SELECT * FROM rival_fijo_people(gen_random_uuid())`))
    await rejectsPermission(q(p, drizzleSql`SELECT * FROM rival_fijo_counted(gen_random_uuid())`))
    await rejectsPermission(q(p, drizzleSql`SELECT rival_fijo_lock_member(gen_random_uuid())`))
    await rejectsPermission(q(p, drizzleSql`SELECT rival_name_reset('fijo', gen_random_uuid())`))
  })

  it('las nuevas y las redefinidas fijan search_path', async () => {
    const rows = await adminSql()<Array<{ proname: string; cfg: string[] | null }>>`
      SELECT proname, proconfig AS cfg FROM pg_proc
      WHERE proname = ANY (${[
        ...NEW_FUNCTIONS,
        'rival_md_create',
        'rival_md_public',
        'rival_md_release_player',
      ]})`
    expect(rows).toHaveLength(NEW_FUNCTIONS.length + 3)
    for (const r of rows) expect(r.cfg, r.proname).toContain('search_path=public, pg_temp')
  })
})

describe('2. quien no es miembro recibe lo mismo que si el grupo no existiera', () => {
  it('ni ajeno ni ex miembro leen nada; un id inventado, igual', async () => {
    const g = await group(1)
    const stranger = await player()
    const ex = g.members[0]!
    for (const read of READS(g.fijoId)) await expect(q(ex, read)).resolves.toBeDefined()
    await leave(ex, g.fijoId)
    for (const actor of [stranger, ex]) {
      for (const read of READS(g.fijoId)) await rejectsRival('rival_not_found', q(actor, read))
    }
    for (const read of READS('00000000-0000-4000-8000-000000000000')) {
      await rejectsRival('rival_not_found', q(stranger, read))
    }
    for (const read of READS(g.fijoId)) await rejectsRival('rival_no_session', q(null, read))
    await rejectsRival('rival_not_found', rename(stranger, g.fijoId, 'Los otros'))
    await rejectsRival('rival_not_found', leave(stranger, g.fijoId))
    await rejectsRival('rival_not_found', setSlot(ex, g.fijoId, 3, '20:00'))
  })

  it('un miembro común no administra', async () => {
    const g = await group(2)
    const [a, b] = g.members
    const bId = await memberId(g.fijoId, b!)
    await rejectsRival('rival_forbidden_transition', rename(a!, g.fijoId, 'Los pibes'))
    await rejectsRival('rival_forbidden_transition', setSlot(a!, g.fijoId, 3, '20:00'))
    await rejectsRival('rival_forbidden_transition', setRole(a!, g.fijoId, bId, 'admin'))
    await rejectsRival('rival_forbidden_transition', remove(a!, g.fijoId, bId))
    await rename(g.admin, g.fijoId, 'Los pibes')
    expect((await fijo(g.fijoId)).name).toBe('Los pibes')
  })

  it('el admin de un Fijo no toca el member_id de otro', async () => {
    const mine = await group(1)
    const other = await group(1)
    const theirs = await memberId(other.fijoId, other.members[0]!)
    await rejectsRival('rival_not_found', remove(mine.admin, mine.fijoId, theirs))
    await rejectsRival('rival_not_found', setRole(mine.admin, mine.fijoId, theirs, 'admin'))
    expect((await members(other.fijoId)).every((m) => m.left_at === null)).toBe(true)
  })

  it('ninguna lectura devuelve player_id', async () => {
    const g = await group(2)
    await played(g.fijoId, g.admin, { daysAgo: 3, white: [g.admin], bib: g.members, score: [2, 1] })
    const ids = [g.admin, ...g.members]
    const reads = [
      ...READS(g.fijoId),
      drizzleSql`SELECT * FROM rival_fijo_list()`,
      drizzleSql`SELECT * FROM rival_md_fijo(${g.code})`,
    ]
    for (const read of reads) {
      const rows = await q(g.admin, read)
      expect(rows.length).toBeGreaterThan(0)
      const json = JSON.stringify(rows)
      for (const id of ids) expect(json).not.toContain(id)
    }
  })
})

// ─── 3. Reglas de la tabla ───────────────────────────────────────────────

describe('3. la tabla', () => {
  it('3 al que gana, 1 el empate, goles; solo marcador y sin marcador suman PJ', async () => {
    const g = await group(1)
    const [b] = g.members
    const sides = { white: [g.admin], bib: [b!] }
    await played(g.fijoId, g.admin, {
      daysAgo: 30,
      ...sides,
      score: [5, 3],
      goals: { [g.admin]: 4 },
    })
    await played(g.fijoId, g.admin, { daysAgo: 23, ...sides, score: [2, 2] })
    await played(g.fijoId, g.admin, {
      daysAgo: 16,
      white: [g.admin, b!],
      score: [6, 0],
      split: false,
    })
    await played(g.fijoId, g.admin, { daysAgo: 9, ...sides })
    expect(await row(g.admin, g.fijoId, g.admin)).toMatchObject({
      points: 4,
      played: 4,
      wins: 1,
      streak: 4,
      goals: 4,
      is_me: true,
    })
    expect(await row(g.admin, g.fijoId, b!)).toMatchObject({
      points: 1,
      played: 4,
      wins: 0,
      goals: 0,
      is_me: false,
    })
  })

  it('sin marcador cuenta recién a las 48 h', async () => {
    const g = await group(0)
    await played(g.fijoId, g.admin, { daysAgo: 1, white: [g.admin] })
    expect(await row(g.admin, g.fijoId, g.admin)).toMatchObject({ played: 0 })
    await played(g.fijoId, g.admin, { daysAgo: 3, white: [g.admin] })
    expect(await row(g.admin, g.fijoId, g.admin)).toMatchObject({ played: 1 })
  })

  it('no cuentan: turno ausente, fecha cancelada, sin turno ni más de 12 meses', async () => {
    const g = await group(0)
    const base = { white: [g.admin], score: [1, 0] as [number, number] }
    await played(g.fijoId, g.admin, { ...base, daysAgo: 5 })
    const later = await played(g.fijoId, g.admin, { ...base, daysAgo: 12 })
    await played(g.fijoId, g.admin, { ...base, daysAgo: 19, status: 'canceled' })
    await played(g.fijoId, g.admin, { ...base, daysAgo: 26, booking: 'unlinked' })
    await played(g.fijoId, g.admin, { ...base, daysAgo: 400 })
    expect(await row(g.admin, g.fijoId, g.admin)).toMatchObject({ played: 2, points: 6 })
    // El complejo marca el turno como ausente DESPUÉS: la fecha deja de contar.
    await adminSql()`UPDATE bookings SET status = 'no_show'
      WHERE id = (SELECT booking_id FROM rival_matchdays WHERE id = ${later})`
    expect(await row(g.admin, g.fijoId, g.admin)).toMatchObject({ played: 1, points: 3 })
  })

  it('racha: fechas seguidas que cuentan, desde la última; una suspendida no la corta', async () => {
    const g = await group(1)
    const [b] = g.members
    await played(g.fijoId, g.admin, { daysAgo: 40, white: [g.admin, b!] })
    await played(g.fijoId, g.admin, { daysAgo: 33, white: [b!] })
    await played(g.fijoId, g.admin, { daysAgo: 26, white: [g.admin, b!] })
    await played(g.fijoId, g.admin, { daysAgo: 19, white: [g.admin, b!], status: 'canceled' })
    await played(g.fijoId, g.admin, { daysAgo: 12, white: [g.admin] })
    expect(await row(g.admin, g.fijoId, g.admin)).toMatchObject({ played: 3, streak: 2 })
    expect(await row(g.admin, g.fijoId, b!)).toMatchObject({ played: 3, streak: 0 })
  })

  it('el invitado que reclamó cuenta; el que no, no aparece', async () => {
    const g = await group(0)
    const next = await create(g.admin, { fijoId: g.fijoId, startsAt: at(400) })
    const [guest] = await q(
      g.admin,
      drizzleSql`SELECT * FROM rival_md_add_guest(${next.code}, 'Primo', 'family', 'field')`,
    )
    await adminSql()`UPDATE rival_matchdays
      SET starts_at = now() - interval '3 days', booking_id = ${await pastBooking(3)}, booking_linked = true
      WHERE id = ${next.id}`
    expect(await table(g.admin, g.fijoId)).toHaveLength(1)
    const cousin = await player('Primo real')
    await adminSql()`UPDATE rival_matchday_entries SET player_id = ${cousin}, claimed_at = now()
      WHERE id = ${String(guest!.entry_id)}`
    await adminSql()`INSERT INTO rival_fijo_members (fijo_id, player_id) VALUES (${g.fijoId}, ${cousin})`
    expect(await row(g.admin, g.fijoId, cousin)).toMatchObject({ played: 1 })
  })

  it('el que se fue desaparece y, si vuelve, vuelve con lo suyo y como jugador', async () => {
    const g = await group(1)
    const [b] = g.members
    await setRole(g.admin, g.fijoId, await memberId(g.fijoId, b!), 'admin')
    await played(g.fijoId, g.admin, { daysAgo: 6, white: [b!], score: [3, 0] })
    await leave(b!, g.fijoId)
    expect(await row(g.admin, g.fijoId, b!)).toBeUndefined()
    const next = await create(g.admin, { fijoId: g.fijoId, startsAt: at(500) })
    await join(b!, next.code)
    expect(await row(g.admin, g.fijoId, b!)).toMatchObject({ played: 1, points: 3 })
    expect((await members(g.fijoId)).find((m) => m.player_id === b)?.role).toBe('member')
  })

  it('quien no aceptó las reglas nuevas no aparece; al aceptar, entra con lo que jugó', async () => {
    const g = await group(0)
    const old = await player('Viejo', OLD_TERMS)
    await join(old, g.code)
    await played(g.fijoId, g.admin, {
      daysAgo: 4,
      white: [g.admin],
      bib: [old],
      score: [0, 1],
      goals: { [old]: 1 },
    })
    const names = async () => (await table(g.admin, g.fijoId)).map((r) => r.nickname)
    expect(await names()).not.toContain('Viejo')
    const roster = () =>
      q(g.admin, drizzleSql`SELECT nickname FROM rival_fijo_roster(${g.fijoId}::uuid)`)
    expect(await roster()).toHaveLength(1)
    await q(old, drizzleSql`SELECT rival_card_accept('Viejo', ${TERMS})`)
    expect(await row(g.admin, g.fijoId, old)).toMatchObject({ points: 3, played: 1, goals: 1 })
    expect(await roster()).toHaveLength(2)
  })

  it('un año de fechas con 14 jugadores: la tabla tarda menos de 1 s', async () => {
    const g = await group(13)
    const all = [g.admin, ...g.members]
    for (let week = 1; week <= 51; week++) {
      await played(g.fijoId, g.admin, {
        daysAgo: week * 7 - 3,
        white: all.slice(0, 7),
        bib: all.slice(7),
        score: [week % 5, (week + 1) % 4],
      })
    }
    const t0 = performance.now()
    const rows = await table(g.admin, g.fijoId)
    const ms = performance.now() - t0
    expect(rows).toHaveLength(14)
    expect(rows[0]!.played).toBe(51)
    expect(ms, `tardó ${Math.round(ms)} ms`).toBeLessThan(1000)
  }, 120_000)
})

// ─── 4. Historial y cabecera ─────────────────────────────────────────────

describe('4. historial y cabecera', () => {
  it('sin canceladas; "Cargar" solo a quien gestiona y dentro de los 7 días; paginado', async () => {
    const g = await group(1)
    const [b] = g.members
    await played(g.fijoId, g.admin, { daysAgo: 1, white: [g.admin, b!] })
    await played(g.fijoId, g.admin, { daysAgo: 8, white: [g.admin], score: [2, 1] })
    await played(g.fijoId, g.admin, { daysAgo: 15, white: [g.admin], status: 'canceled' })
    await played(g.fijoId, g.admin, { daysAgo: 22, white: [g.admin], booking: 'no_show' })
    await played(g.fijoId, g.admin, { daysAgo: 29, white: [g.admin], booking: 'unlinked' })
    const history = (p: string, before: string | null, limit: number) =>
      q(
        p,
        drizzleSql`SELECT * FROM rival_fijo_history(${g.fijoId}::uuid, ${before}::timestamptz, ${limit}::int)`,
      )
    const all = await history(g.admin, null, 20)
    expect(all.map((r) => r.booking_state)).toEqual(['verified', 'verified', 'unlinked'])
    expect(all.map((r) => r.can_load)).toEqual([true, false, false])
    expect((await history(b!, null, 20)).every((r) => r.can_load === false)).toBe(true)
    const first = await history(g.admin, null, 1)
    const rest = await history(g.admin, new Date(String(first[0]!.starts_at)).toISOString(), 20)
    expect(rest).toHaveLength(2)
  })

  it('"Cargar" recién al terminar el turno: un evento largo todavía en juego, no (migr. 143)', async () => {
    const g = await group(1)
    const id = await played(g.fijoId, g.admin, { daysAgo: 1, white: [g.admin] })
    const history = async () =>
      (
        await q(g.admin, drizzleSql`SELECT * FROM rival_fijo_history(${g.fijoId}::uuid, NULL, 20)`)
      )[0]
    expect((await history())?.can_load).toBe(true)
    // Empezó y el turno vinculado todavía no terminó.
    await adminSql()`UPDATE bookings SET starts_at = now() - interval '1 hour',
        ends_at = now() + interval '1 hour'
      WHERE id = (SELECT booking_id FROM rival_matchdays WHERE id = ${id})`
    expect((await history())?.can_load).toBe(false)
    await adminSql()`UPDATE bookings SET ends_at = now() - interval '1 minute'
      WHERE id = (SELECT booking_id FROM rival_matchdays WHERE id = ${id})`
    expect((await history())?.can_load).toBe(true)
  })

  it('la cabecera señala la fecha sin turno que todavía se puede vincular', async () => {
    const g = await group(1)
    await played(g.fijoId, g.admin, { daysAgo: 2, white: [g.admin], booking: 'unlinked' })
    const summary = async (p: string) =>
      (await q(p, drizzleSql`SELECT * FROM rival_fijo_summary(${g.fijoId}::uuid)`))[0]!
    const mine = await summary(g.admin)
    expect(mine.pending_code).not.toBeNull()
    expect(mine.next_code).toBe(g.code)
    expect(mine.my_role).toBe('admin')
    expect((await summary(g.members[0]!)).pending_code).toBeNull()
    expect((await summary(g.members[0]!)).other_admin).toBeTruthy()
  })
})

// ─── 5. Nombre, horario y roles ──────────────────────────────────────────

describe('5. nombre y horario', () => {
  it('el nombre propio no sale sin sesión; con cuenta y el link, sí', async () => {
    const g = await group(1)
    const [before] = await q(null, drizzleSql`SELECT fijo_name FROM rival_md_public(${g.code})`)
    await rename(g.admin, g.fijoId, '  Los del martes ')
    const [anon] = await q(null, drizzleSql`SELECT fijo_name FROM rival_md_public(${g.code})`)
    expect(anon!.fijo_name).toBe(before!.fijo_name)
    expect(anon!.fijo_name).not.toContain('Los del martes')
    expect(await q(null, drizzleSql`SELECT * FROM rival_fijo_list()`)).toEqual([])
    expect(await q(null, drizzleSql`SELECT * FROM rival_md_fijo(${g.code})`)).toEqual([])
    const stranger = await player()
    const [pub] = await q(stranger, drizzleSql`SELECT fijo_name FROM rival_md_public(${g.code})`)
    expect(pub!.fijo_name).toBe('Los del martes')
    expect(await q(stranger, drizzleSql`SELECT * FROM rival_md_fijo(${g.code})`)).toEqual([
      { fijo_id: null, custom_name: 'Los del martes' },
    ])
    await rename(g.admin, g.fijoId, '')
    expect(await fijo(g.fijoId)).toMatchObject({
      name: before!.fijo_name,
      name_is_custom: false,
    })
  })

  it('3 a 24 caracteres y sin saltos; la moderación lo vuelve al automático', async () => {
    const g = await group(0)
    const auto = (await fijo(g.fijoId)).name
    await rejectsRival('rival_invalid_input', rename(g.admin, g.fijoId, 'ab'))
    await rejectsRival('rival_invalid_input', rename(g.admin, g.fijoId, 'x'.repeat(25)))
    await rejectsRival('rival_invalid_input', rename(g.admin, g.fijoId, 'dos\nlineas'))
    await rename(g.admin, g.fijoId, 'x'.repeat(24))
    await adminSql().begin(async (tx) => {
      await tx`SET LOCAL ROLE turnogol_worker`
      await tx`SELECT rival_name_reset('fijo', ${g.fijoId}::uuid)`
    })
    expect(await fijo(g.fijoId)).toMatchObject({ name: auto, name_is_custom: false })
  })

  it('cambiar día y hora recalcula el automático, respeta el propio y no toca las fechas', async () => {
    const g = await group(0)
    const startsAt = async () =>
      (await adminSql()`SELECT starts_at FROM rival_matchdays WHERE id = ${g.id}`)[0]!.starts_at
    const before = await startsAt()
    expect(await setSlot(g.admin, g.fijoId, 3, '22:00')).toBe('saved')
    expect((await fijo(g.fijoId)).name).toMatch(/^Miércoles 22:00 · /)
    await rename(g.admin, g.fijoId, 'Los mismos')
    expect(await setSlot(g.admin, g.fijoId, 4, '21:00')).toBe('saved')
    expect(await fijo(g.fijoId)).toMatchObject({ name: 'Los mismos', weekday: 4 })
    expect(await startsAt()).toEqual(before)
    await rejectsRival('rival_invalid_input', setSlot(g.admin, g.fijoId, 8, '21:00'))
  })

  it('si quien lo creó ya tiene otro a esa hora: slot_taken y no guarda', async () => {
    const g = await group(0)
    const other = await create(g.admin, { startsAt: at(100) })
    const o = await fijo(other.fijoId)
    expect(other.fijoId).not.toBe(g.fijoId)
    expect(await setSlot(g.admin, g.fijoId, o.weekday, o.local_time)).toBe('slot_taken')
    expect((await fijo(g.fijoId)).local_time).not.toBe(o.local_time)
  })
})

describe('6. salir, sacar y volver a armar', () => {
  it('quien fue sacado y arma en el mismo horario NO vuelve como admin: es otro Fijo', async () => {
    const creator = await player()
    const when = at(200)
    const m = await create(creator, { startsAt: when })
    const b = await player()
    await join(b, m.code)
    await setRole(creator, m.fijoId, await memberId(m.fijoId, b), 'admin')
    await remove(b, m.fijoId, await memberId(m.fijoId, creator))
    expect((await fijo(m.fijoId)).creator_left_at).not.toBeNull()
    const again = await create(creator, { startsAt: new Date(when.getTime() + 7 * 86_400_000) })
    expect(again.fijoId).not.toBe(m.fijoId)
    const old = (await members(m.fijoId)).find((x) => x.player_id === creator)!
    expect(old).toMatchObject({ role: 'member' })
    expect(old.left_at).not.toBeNull()
  })

  it('si sigue en el grupo, reusa el Fijo y no le cambia el rol', async () => {
    const creator = await player()
    const when = at(220)
    const m = await create(creator, { startsAt: when })
    const b = await player()
    await join(b, m.code)
    await setRole(creator, m.fijoId, await memberId(m.fijoId, b), 'admin')
    await setRole(b, m.fijoId, await memberId(m.fijoId, creator), 'member')
    const again = await create(creator, { startsAt: new Date(when.getTime() + 7 * 86_400_000) })
    expect(again.fijoId).toBe(m.fijoId)
    expect((await members(m.fijoId)).find((x) => x.player_id === creator)?.role).toBe('member')
  })

  it('sacarse uno mismo no; sacar al último admin por rol tampoco', async () => {
    const g = await group(1)
    const own = await memberId(g.fijoId, g.admin)
    await rejectsRival('rival_forbidden_transition', remove(g.admin, g.fijoId, own))
    await rejectsRival('rival_forbidden_transition', setRole(g.admin, g.fijoId, own, 'member'))
  })

  it('sale el único admin: hereda el más antiguo; sale el último: se archiva', async () => {
    const g = await group(2)
    const [a, b] = g.members
    await leave(g.admin, g.fijoId)
    const after = await members(g.fijoId)
    expect(after.find((m) => m.player_id === a)?.role).toBe('admin')
    expect(after.find((m) => m.player_id === b)?.role).toBe('member')
    await leave(a!, g.fijoId)
    await leave(b!, g.fijoId)
    expect((await fijo(g.fijoId)).archived_at).not.toBeNull()
  })

  it('la baja de cuenta del creador marca creator_left_at y archiva si no queda nadie', async () => {
    const g = await group(0)
    await deleteAccount(g.admin)
    const f = await fijo(g.fijoId)
    expect(f.creator_left_at).not.toBeNull()
    expect(f.archived_at).not.toBeNull()
  })
})

// ─── 7. Dos conexiones a la vez ──────────────────────────────────────────

describe('7. dos conexiones a la vez', () => {
  it('dos admins que se sacan a la vez: queda uno solo, y es admin', async () => {
    for (let i = 0; i < 5; i++) {
      const g = await group(1)
      const [b] = g.members
      const aId = await memberId(g.fijoId, g.admin)
      const bId = await memberId(g.fijoId, b!)
      await setRole(g.admin, g.fijoId, bId, 'admin')
      const out = await Promise.allSettled([
        remove(g.admin, g.fijoId, bId),
        remove(b!, g.fijoId, aId),
      ])
      expect(out.filter((o) => o.status === 'fulfilled')).toHaveLength(1)
      const lost = out.find((o) => o.status === 'rejected') as PromiseRejectedResult
      expect(rivalErrorCode(lost.reason)).toBe('rival_not_found')
      const active = (await members(g.fijoId)).filter((m) => m.left_at === null)
      expect(active.map((m) => m.role)).toEqual(['admin'])
    }
  }, 60_000)

  it('los dos admins salen a la vez: el tercero hereda', async () => {
    const g = await group(2)
    const [b, c] = g.members
    await setRole(g.admin, g.fijoId, await memberId(g.fijoId, b!), 'admin')
    await Promise.all([leave(g.admin, g.fijoId), leave(b!, g.fijoId)])
    const active = (await members(g.fijoId)).filter((m) => m.left_at === null)
    expect(active).toEqual([expect.objectContaining({ player_id: c, role: 'admin' })])
  })

  const writes: [string, (g: Awaited<ReturnType<typeof group>>, p: string) => Promise<unknown>][] =
    [
      ['cambiar el nombre', (g, p) => rename(p, g.fijoId, 'Los de siempre')],
      ['cambiar el horario', (g, p) => setSlot(p, g.fijoId, 2, '23:00')],
      ['hacer admin', async (g, p) => setRole(p, g.fijoId, await memberId(g.fijoId, p), 'admin')],
      ['sacar', async (g, p) => remove(p, g.fijoId, await memberId(g.fijoId, g.members[1]!))],
      ['salir', (g, p) => leave(p, g.fijoId)],
      ['armar otra fecha', (g, p) => create(p, { fijoId: g.fijoId, startsAt: at(700) })],
      ['anotarse', (g, p) => join(p, g.code)],
    ]

  it.for(writes)(
    'la baja de cuenta contra "%s": sin deadlock y sin dejar rastro',
    async ([, write]) => {
      const g = await group(2)
      const actor = g.admin
      const out = await Promise.allSettled([write(g, actor), deleteAccount(actor)])
      expect(out[1]!.status).toBe('fulfilled')
      if (out[0]!.status === 'rejected') {
        // Nunca un deadlock: o entró antes, o falló por no tener carta ni grupo.
        expect(['rival_welcome_required', 'rival_not_found', 'rival_fijo_forbidden']).toContain(
          rivalErrorCode(out[0]!.reason),
        )
      }
      expect((await members(g.fijoId)).find((m) => m.player_id === actor)?.left_at).not.toBeNull()
      const active = (await members(g.fijoId)).filter((m) => m.left_at === null)
      expect(active.some((m) => m.role === 'admin')).toBe(true)
    },
  )

  it('la baja espera al Fijo tomado por otro y termina (toma Fijos antes que partidos)', async () => {
    const g = await group(1)
    let release!: () => void
    const gate = new Promise<void>((res) => (release = res))
    let held!: () => void
    const heldP = new Promise<void>((res) => (held = res))
    const holder = adminSql().begin(async (tx) => {
      await tx`SELECT 1 FROM rival_fijos WHERE id = ${g.fijoId} FOR NO KEY UPDATE`
      held()
      await gate
      // Con el Fijo tomado, tomar el partido no se traba: la baja no llegó a él.
      await tx`SET LOCAL lock_timeout = '2s'`
      await tx`SELECT 1 FROM rival_matchdays WHERE id = ${g.id} FOR UPDATE`
    })
    await heldP
    const removal = deleteAccount(g.admin)
    let waiting = false
    for (let i = 0; i < 200 && !waiting; i++) {
      const [r] = await adminSql()<Array<{ n: number }>>`
        SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type = 'Lock'`
      waiting = (r?.n ?? 0) > 0
      if (!waiting) await new Promise((res) => setTimeout(res, 25))
    }
    release()
    await holder
    await removal
    expect(waiting).toBe(true)
  })
})
