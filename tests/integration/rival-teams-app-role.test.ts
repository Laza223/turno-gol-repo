/**
 * RIVAL Fase 1, Sprint 2, entrega 2 — cuestionario de división y Armar equipos
 * (migr. 133), medido con el ROL REAL de la app (`turnogol_app`, sin
 * BYPASSRLS) por `withPlayerContext`.
 *
 * Mismo arnés que `rival-matchdays-app-role.test.ts`: LOGIN del rol mientras
 * dura el archivo y siembra por el pool admin. Lo que corre como el worker (la
 * baja de cuenta) va con `SET LOCAL ROLE turnogol_worker` sobre el pool admin:
 * en CI no existe `WORKER_DATABASE_URL`.
 *
 * Cada rechazo lleva su control: la misma operación hecha por quien SÍ puede.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('@/shared/jobs/boss', () => ({ getBoss: async () => ({ send: vi.fn() }) }))
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn(), captureMessage: vi.fn() }))
import { sql as drizzleSql, type SQL } from 'drizzle-orm'
import { closeSql, getDb, getSql, getWorkerSql, withPlayerContext } from '@/shared/db/client'
import { rivalErrorCode } from '@/shared/db/pg-errors'
import { adminSql } from '../helpers/admin-db'
import { cleanupAll, createTestPlayer, createTestTenant } from '../helpers/tenant'
import { insertBooking, insertCourt } from '../helpers/factories'
import {
  draftTeams,
  getMatchdayTeams,
  joinMatchday,
  saveTeams,
  skipPlayerProfile,
} from '@/modules/rival/matchday.service'

const APP_TEST_PASSWORD = 'turnogol_app_rival_teams'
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

async function create(
  actor: string,
  o: { role?: 'field' | 'goalkeeper' | 'none'; format?: number; max?: number; fijo?: boolean } = {},
): Promise<{ id: string; code: string }> {
  const format = o.format ?? 5
  const rows = await q(
    actor,
    drizzleSql`SELECT * FROM rival_md_create(
      ${tenantId}::uuid, ${o.fijo ? 'fijo' : 'casual'}, NULL::uuid, NULL::uuid,
      ${slot(48).toISOString()}::timestamptz, ${format}::int, ${o.max ?? format * 2}::int,
      ${o.role ?? 'field'})`,
  )
  return { id: String(rows[0]!.matchday_id), code: String(rows[0]!.invite_code) }
}

async function join(actor: string, code: string, role: 'field' | 'goalkeeper' = 'field') {
  const rows = await q(actor, drizzleSql`SELECT * FROM rival_md_join(${code}, ${role})`)
  return rows[0] as { entry_id: string; status: string; joined: boolean }
}

async function addGuest(actor: string, code: string, role: 'field' | 'goalkeeper' = 'field') {
  const rows = await q(
    actor,
    drizzleSql`SELECT * FROM rival_md_add_guest(${code}, 'Invi', 'friend', ${role})`,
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

function save(actor: string, code: string, white: string[], bib: string[], manual = false) {
  return q(
    actor,
    drizzleSql`SELECT * FROM rival_md_save_teams(${code}, ${uuidArray(white)}, ${uuidArray(bib)}, ${manual})`,
  )
}

type Entry = {
  id: string
  status: string
  role: string
  team: string | null
  player_id: string | null
}

async function entries(matchdayId: string): Promise<Entry[]> {
  return adminSql()<Entry[]>`
    SELECT id, status, role, team, player_id FROM rival_matchday_entries
    WHERE matchday_id = ${matchdayId} ORDER BY queue_seq`
}

async function card(p: string) {
  const [r] = await adminSql()<
    Array<{ position: string | null; division: string | null; profile_source: string | null }>
  >`SELECT position, division, profile_source FROM rival_player_cards WHERE player_id = ${p}`
  return r ?? null
}

function setProfile(p: string, pos: string, a: number | null, b: number | null, c: number | null) {
  return q(p, drizzleSql`SELECT rival_card_set_profile(${pos}, ${a}::int, ${b}::int, ${c}::int)`)
}

/** Partido con el creador y `extra` jugadores más (todos titulares). */
async function matchWith(extra: number, o: Parameters<typeof create>[1] = {}) {
  const creator = await player()
  const m = await create(creator, o)
  const others: string[] = []
  for (let i = 0; i < extra; i++) {
    const p = await player()
    await join(p, m.code)
    others.push(p)
  }
  const es = await entries(m.id)
  return { creator, ...m, others, starters: es.filter((e) => e.status === 'starter') }
}

const ids = (es: Entry[]) => es.map((e) => e.id)

function asWorker<T>(fn: (tx: ReturnType<typeof adminSql>) => Promise<T>): Promise<T> {
  return adminSql().begin(async (tx) => {
    await tx`SET LOCAL ROLE turnogol_worker`
    return fn(tx as unknown as ReturnType<typeof adminSql>)
  }) as Promise<T>
}

// ─── 1. Cuestionario ─────────────────────────────────────────────────────

describe('1. cuestionario: puesto y división, nunca las respuestas', () => {
  it('la app no lee la carta directo (deny-all)', async () => {
    const p = await player()
    await rejectsPermission(q(p, drizzleSql`SELECT division FROM rival_player_cards LIMIT 1`))
  })

  it.for([
    [1, 1, 1, 'amateur'],
    [1, 1, 2, 'primera_d'],
    [2, 2, 1, 'primera_d'],
    [2, 2, 2, 'primera_c'],
    [3, 2, 2, 'primera_c'],
    [3, 3, 2, 'b_metro'],
    [3, 3, 3, 'b_metro'],
  ] as const)('respuestas %i+%i+%i → %s, y no devuelve nada', async ([a, b, c, div]) => {
    const p = await player()
    const rows = await setProfile(p, 'defender', a, b, c)
    // void: postgres-js lo lee como ''. Ni la suma ni la división salen de acá.
    expect(rows).toEqual([{ rival_card_set_profile: '' }])
    expect(await card(p)).toEqual({
      position: 'defender',
      division: div,
      profile_source: 'questionnaire',
    })
  })

  it.for([
    ['defender', 0, 1, 1],
    ['defender', 1, 4, 1],
    ['defender', 1, 1, null],
    ['delantero', 1, 1, 1],
    ['', 1, 1, 1],
  ] as const)('fuera de rango (%s, %s, %s, %s) → rival_invalid_input', async ([pos, a, b, c]) => {
    const p = await player()
    await rejectsRival('rival_invalid_input', setProfile(p, pos, a, b, c))
    expect((await card(p))!.profile_source).toBeNull()
  })

  it('sin sesión, sin carta o baneado no escribe', async () => {
    await rejectsRival(
      'rival_no_session',
      setProfile(null as unknown as string, 'forward', 1, 1, 1),
    )
    const sinCarta = await player(false)
    await rejectsRival('rival_welcome_required', setProfile(sinCarta, 'forward', 1, 1, 1))
    const baneado = await player()
    await adminSql()`UPDATE players SET status = 'banned' WHERE id = ${baneado}`
    await rejectsRival('rival_banned', setProfile(baneado, 'forward', 1, 1, 1))
  })

  it('se pregunta una vez: un segundo cuestionario no cambia nada; "Saltar" tampoco', async () => {
    const p = await player()
    expect(await q(p, drizzleSql`SELECT rival_card_profile_pending() AS v`)).toEqual([{ v: true }])
    await setProfile(p, 'forward', 3, 3, 3)
    await setProfile(p, 'defender', 1, 1, 1)
    await q(p, drizzleSql`SELECT rival_card_skip_profile('goalkeeper')`)
    expect(await card(p)).toEqual({
      position: 'forward',
      division: 'b_metro',
      profile_source: 'questionnaire',
    })
    expect(await q(p, drizzleSql`SELECT rival_card_profile_pending() AS v`)).toEqual([{ v: false }])
  })

  it('"Saltar": arquero si se anotó de arquero, si no mediocampista; primera_c; completar le gana', async () => {
    const gk = await player()
    await q(gk, drizzleSql`SELECT rival_card_skip_profile('goalkeeper')`)
    expect(await card(gk)).toEqual({
      position: 'goalkeeper',
      division: 'primera_c',
      profile_source: 'skipped',
    })
    const field = await player()
    await q(field, drizzleSql`SELECT rival_card_skip_profile('field')`)
    expect((await card(field))!.position).toBe('midfielder')
    await rejectsRival(
      'rival_invalid_input',
      q(field, drizzleSql`SELECT rival_card_skip_profile('none')`),
    )
    await setProfile(field, 'forward', 1, 1, 1)
    expect(await card(field)).toEqual({
      position: 'forward',
      division: 'amateur',
      profile_source: 'questionnaire',
    })
  })

  it('sin sesión o sin carta, pending = false', async () => {
    expect(await q(null, drizzleSql`SELECT rival_card_profile_pending() AS v`)).toEqual([
      { v: false },
    ])
    const sinCarta = await player(false)
    expect(await q(sinCarta, drizzleSql`SELECT rival_card_profile_pending() AS v`)).toEqual([
      { v: false },
    ])
  })
})

// ─── 2. Lo que lee el motor ──────────────────────────────────────────────

describe('2. rival_md_team_inputs: solo quien gestiona, titulares con peso', () => {
  it('pesos: división de la carta, 3 sin perfil y 3 el invitado; el banco no entra', async () => {
    const m = await matchWith(0, { format: 4, max: 8 })
    await setProfile(m.creator, 'defender', 3, 3, 3) // b_metro = 4
    const a = await player()
    await join(a, m.code)
    await setProfile(a, 'goalkeeper', 1, 1, 1) // amateur = 1
    const sinPerfil = await player()
    await join(sinPerfil, m.code)
    const guest = await addGuest(m.creator, m.code)
    const rows = await q(m.creator, drizzleSql`SELECT * FROM rival_md_team_inputs(${m.code})`)
    expect(rows.map((r) => [r.weight, r.field_position])).toEqual([
      [4, 'defender'],
      [1, 'goalkeeper'],
      [3, null],
      [3, null],
    ])
    expect(rows.at(-1)!.entry_id).toBe(guest.entry_id)
    // Lleno el partido y anoto a uno más: queda en el banco y no aparece.
    for (let i = 0; i < 4; i++) await join(await player(), m.code)
    const bench = await join(await player(), m.code)
    expect(bench.status).toBe('bench')
    const after = await q(m.creator, drizzleSql`SELECT * FROM rival_md_team_inputs(${m.code})`)
    expect(after).toHaveLength(8)
    expect(after.map((r) => r.entry_id)).not.toContain(bench.entry_id)
  })

  it('quien no gestiona (aunque esté anotado) no ve los pesos; un admin del Fijo sí', async () => {
    const m = await matchWith(3, { fijo: true })
    await rejectsRival(
      'rival_forbidden_transition',
      q(m.others[0]!, drizzleSql`SELECT * FROM rival_md_team_inputs(${m.code})`),
    )
    await rejectsRival(
      'rival_no_session',
      q(null, drizzleSql`SELECT * FROM rival_md_team_inputs(${m.code})`),
    )
    await adminSql()`
      UPDATE rival_fijo_members SET role = 'admin'
      WHERE player_id = ${m.others[0]!} AND fijo_id = (SELECT fijo_id FROM rival_matchdays WHERE id = ${m.id})`
    const rows = await q(m.others[0]!, drizzleSql`SELECT * FROM rival_md_team_inputs(${m.code})`)
    expect(rows).toHaveLength(4)
  })
})

// ─── 3. Guardar equipos ──────────────────────────────────────────────────

describe('3. rival_md_save_teams', () => {
  it('guarda: equipo por lugar, hora del guardado y si fue a mano', async () => {
    const m = await matchWith(3)
    const [a, b, c, d] = ids(m.starters)
    const rows = await save(m.creator, m.code, [a!, c!], [b!, d!], true)
    expect(rows).toEqual([{ outcome: 'saved', entry_id: null }])
    const es = await entries(m.id)
    expect(es.map((e) => e.team)).toEqual(['white', 'bib', 'white', 'bib'])
    const [md] = await adminSql()<Array<{ teams_saved_at: Date | null; teams_manual: boolean }>>`
      SELECT teams_saved_at, teams_manual FROM rival_matchdays WHERE id = ${m.id}`
    expect(md!.teams_saved_at).not.toBeNull()
    expect(md!.teams_manual).toBe(true)
  })

  it('quien no gestiona: rival_forbidden_transition (control: el creador sí)', async () => {
    const m = await matchWith(3)
    const [a, b, c, d] = ids(m.starters)
    await rejectsRival('rival_forbidden_transition', save(m.others[0]!, m.code, [a!, b!], [c!, d!]))
    expect((await entries(m.id)).every((e) => e.team === null)).toBe(true)
    expect((await save(m.creator, m.code, [a!, b!], [c!, d!]))[0]!.outcome).toBe('saved')
  })

  it('con menos de 4 titulares: rival_teams_too_few', async () => {
    const m = await matchWith(2)
    const [a, b, c] = ids(m.starters)
    await rejectsRival('rival_teams_too_few', save(m.creator, m.code, [a!, b!], [c!]))
  })

  it('cambió la lista: devuelve stale con los titulares de ahora y no escribe', async () => {
    const m = await matchWith(3)
    const [a, b, c, d] = ids(m.starters)
    const nuevo = await join(await player(), m.code)
    const rows = await save(m.creator, m.code, [a!, b!], [c!, d!])
    expect(rows.map((r) => r.outcome)).toEqual(['stale', 'stale', 'stale', 'stale', 'stale'])
    expect(rows.map((r) => r.entry_id)).toEqual([a, b, c, d, nuevo.entry_id])
    expect((await entries(m.id)).every((e) => e.team === null)).toBe(true)
    // Uno que ya no está (o un id cualquiera) también es stale.
    const ajeno = '00000000-0000-4000-8000-000000000000'
    const r2 = await save(m.creator, m.code, [a!, b!, ajeno], [c!, d!, nuevo.entry_id])
    expect(r2[0]!.outcome).toBe('stale')
  })

  it('repetidos, nulos, tamaños desparejos o dos arqueros juntos: rival_invalid_input', async () => {
    const creator = await player()
    const m = await create(creator, { role: 'goalkeeper' })
    await join(await player(), m.code, 'goalkeeper')
    await join(await player(), m.code)
    await join(await player(), m.code)
    await join(await player(), m.code)
    const [gk1, gk2, x, y, z] = ids(await entries(m.id))
    await rejectsRival(
      'rival_invalid_input',
      save(creator, m.code, [gk1!, gk1!, x!], [gk2!, y!, z!]),
    )
    await rejectsRival('rival_invalid_input', save(creator, m.code, [gk1!, x!, y!, z!], [gk2!]))
    await rejectsRival('rival_invalid_input', save(creator, m.code, [gk1!, gk2!], [x!, y!, z!]))
    await rejectsRival(
      'rival_invalid_input',
      q(
        creator,
        drizzleSql`SELECT * FROM rival_md_save_teams(${m.code}, NULL::uuid[], ${uuidArray([gk1!])}, false)`,
      ),
    )
    await rejectsRival(
      'rival_invalid_input',
      q(
        creator,
        drizzleSql`SELECT * FROM rival_md_save_teams(${m.code}, ARRAY[NULL]::uuid[], ${uuidArray([gk1!])}, false)`,
      ),
    )
    // Control: impares con un arquero en cada lado.
    expect((await save(creator, m.code, [gk1!, x!, y!], [gk2!, z!]))[0]!.outcome).toBe('saved')
  })

  it('partido cancelado, turno perdido o ya empezado: no se arma', async () => {
    const m1 = await matchWith(3)
    await q(m1.creator, drizzleSql`SELECT rival_md_cancel(${m1.code})`)
    const s1 = ids(m1.starters)
    await rejectsRival('rival_canceled', save(m1.creator, m1.code, s1.slice(0, 2), s1.slice(2)))

    const m2 = await matchWith(3)
    const s2 = ids(m2.starters)
    await adminSql()`UPDATE rival_matchdays SET starts_at = now() - interval '1 minute' WHERE id = ${m2.id}`
    await rejectsRival('rival_expired', save(m2.creator, m2.code, s2.slice(0, 2), s2.slice(2)))

    const m3 = await matchWith(3)
    const s3 = ids(m3.starters)
    const date = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)
    const booking = await insertBooking(adminSql(), {
      tenantId,
      courtId,
      playerId: null,
      date,
      status: 'canceled_no_refund',
    })
    await adminSql()`UPDATE rival_matchdays SET booking_id = ${booking}, booking_linked = true WHERE id = ${m3.id}`
    await rejectsRival('rival_booking_lost', save(m3.creator, m3.code, s3.slice(0, 2), s3.slice(2)))
  })

  it('el candado del partido: un "Me bajo" en curso hace que el guardado vea la lista nueva', async () => {
    const m = await matchWith(4)
    const all = ids(m.starters)
    const leaving = m.others[3]!
    let release!: () => void
    const gate = new Promise<void>((res) => (release = res))
    let left!: () => void
    const leftP = new Promise<void>((res) => (left = res))
    const leaveTx = withPlayerContext(leaving, async (tx) => {
      await tx.execute(drizzleSql`SELECT * FROM rival_md_leave(${m.code})`)
      left()
      await gate
    })
    await leftP
    const saveP = save(m.creator, m.code, all.slice(0, 3), all.slice(3))
    // El guardado tiene que quedar esperando la fila del partido.
    const su = adminSql()
    let waiting = false
    for (let i = 0; i < 200 && !waiting; i++) {
      const [r] = await su<Array<{ n: number }>>`
        SELECT count(*)::int AS n FROM pg_stat_activity
        WHERE usename = 'turnogol_app' AND wait_event_type = 'Lock'`
      waiting = (r?.n ?? 0) > 0
      if (!waiting) await new Promise((res) => setTimeout(res, 25))
    }
    release()
    await leaveTx
    const rows = await saveP
    expect(waiting).toBe(true)
    expect(rows[0]!.outcome).toBe('stale')
    expect(rows.map((r) => r.entry_id)).toHaveLength(4)
  })
})

describe('3b. candado de baja de cuenta', () => {
  it('guardar equipos espera a una baja de cuenta en curso (candado exclusivo de lockPlayerRemoval)', async () => {
    const m = await matchWith(3)
    const all = ids(m.starters)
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
    const saveP = save(m.creator, m.code, all.slice(0, 2), all.slice(2))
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
    expect((await saveP)[0]!.outcome).toBe('saved')
    expect(waiting).toBe(true)
  })
})

// ─── 4. Quien entra con equipos guardados ────────────────────────────────

describe('4. trigger: el que entra hereda el hueco', () => {
  it('sin equipos guardados, nadie tiene equipo', async () => {
    const m = await matchWith(4)
    expect((await entries(m.id)).every((e) => e.team === null)).toBe(true)
  })

  it('"Voy" va al equipo con menos titulares; empate: sin pechera', async () => {
    const m = await matchWith(3)
    const [a, b, c, d] = ids(m.starters)
    await save(m.creator, m.code, [a!, b!], [c!, d!])
    const x = await join(await player(), m.code)
    const y = await join(await player(), m.code)
    const team = new Map((await entries(m.id)).map((e) => [e.id, e.team]))
    expect(team.get(x.entry_id)).toBe('white')
    expect(team.get(y.entry_id)).toBe('bib')
  })

  it('el que sube del banco hereda el equipo del que se bajó (y el invitado también entra)', async () => {
    const m = await matchWith(9) // 10/10
    const all = ids(m.starters)
    const white = all.filter((_, i) => i % 2 === 0)
    const bib = all.filter((_, i) => i % 2 === 1)
    const benchP = await player()
    const bench = await join(benchP, m.code)
    expect(bench.status).toBe('bench')
    await save(m.creator, m.code, white, bib)
    expect((await entries(m.id)).find((e) => e.id === bench.entry_id)!.team).toBeNull()
    // Se baja uno de la pechera: sube el del banco y va a la pechera.
    const leaver = (await entries(m.id)).find((e) => e.id === bib[2])!.player_id!
    await q(leaver, drizzleSql`SELECT * FROM rival_md_leave(${m.code})`)
    const up = (await entries(m.id)).find((e) => e.id === bench.entry_id)!
    expect(up).toMatchObject({ status: 'starter', team: 'bib' })
  })

  it('invitado con equipos guardados: también entra a un equipo', async () => {
    const m = await matchWith(4)
    const [a, b, c, d, e] = ids(m.starters)
    await save(m.creator, m.code, [a!, b!, c!], [d!, e!])
    const g = await addGuest(m.creator, m.code)
    expect((await entries(m.id)).find((x) => x.id === g.entry_id)!.team).toBe('bib')
  })

  it('arquero: con el arco de su equipo ocupado va al otro si la diferencia queda en 1', async () => {
    const creator = await player()
    const m = await create(creator, { role: 'goalkeeper' })
    for (let i = 0; i < 3; i++) await join(await player(), m.code)
    const [gk, x, y, z] = ids(await entries(m.id))
    // white tiene el arquero y los tamaños empatan: el próximo iría a white.
    await save(creator, m.code, [gk!, x!], [y!, z!])
    const gk2 = await join(await player(), m.code, 'goalkeeper')
    expect((await entries(m.id)).find((e) => e.id === gk2.entry_id)!.team).toBe('bib')
    // Control: un jugador de campo en la misma situación va a white.
    const f = await join(await player(), m.code)
    expect((await entries(m.id)).find((e) => e.id === f.entry_id)!.team).toBe('white')
  })

  it('reclamar un invitado no cambia su equipo', async () => {
    const m = await matchWith(3)
    const g = await addGuest(m.creator, m.code)
    const all = ids(await entries(m.id))
    await save(m.creator, m.code, all.slice(0, 3), all.slice(3))
    const before = (await entries(m.id)).find((e) => e.id === g.entry_id)!.team
    const claimer = await player()
    await q(claimer, drizzleSql`SELECT * FROM rival_md_claim_guest(${m.code}, ${g.entry_id}::uuid)`)
    const after = (await entries(m.id)).find((e) => e.id === g.entry_id)!
    expect(after.player_id).toBe(claimer)
    expect(after.team).toBe(before)
  })
})

// ─── 5. Lectura de equipos ───────────────────────────────────────────────

describe('5. rival_md_teams', () => {
  it('con sesión (aunque no esté anotado) ve el equipo de cada lugar; sin sesión no', async () => {
    const m = await matchWith(3)
    const viewer = await player()
    expect(await q(viewer, drizzleSql`SELECT * FROM rival_md_teams(${m.code})`)).toEqual([])
    const [a, b, c, d] = ids(m.starters)
    await save(m.creator, m.code, [a!, b!], [c!, d!])
    const rows = await q(viewer, drizzleSql`SELECT * FROM rival_md_teams(${m.code})`)
    expect(rows.map((r) => [r.entry_id, r.team, r.manual])).toEqual([
      [a, 'white', false],
      [b, 'white', false],
      [c, 'bib', false],
      [d, 'bib', false],
    ])
    expect(Object.keys(rows[0]!).sort()).toEqual(['entry_id', 'manual', 'saved_at', 'team'])
    await rejectsRival(
      'rival_no_session',
      q(null, drizzleSql`SELECT * FROM rival_md_teams(${m.code})`),
    )
  })
})

// ─── 6. Baja de cuenta y grants ──────────────────────────────────────────

describe('6. baja de cuenta y permisos', () => {
  it('rival_md_release_player borra la carta con puesto y división, y el que sube hereda el equipo', async () => {
    const m = await matchWith(9)
    const all = ids(m.starters)
    const bench = await join(await player(), m.code)
    await save(
      m.creator,
      m.code,
      all.filter((_, i) => i % 2 === 0),
      all.filter((_, i) => i % 2 === 1),
    )
    const leaving = m.others[0]! // segundo lugar: pechera
    await setProfile(leaving, 'forward', 2, 2, 2)
    await asWorker((tx) => tx`SELECT rival_md_release_player(${leaving}::uuid)`)
    expect(await card(leaving)).toBeNull()
    expect((await entries(m.id)).find((e) => e.id === bench.entry_id)).toMatchObject({
      status: 'starter',
      team: 'bib',
    })
  })

  it('la app no ejecuta los helpers ni la función del trigger', async () => {
    const p = await player()
    await rejectsPermission(
      q(p, drizzleSql`SELECT rival_md_can_manage(gen_random_uuid(), ${p}::uuid)`),
    )
    await rejectsPermission(q(p, drizzleSql`SELECT rival_md_entry_team()`))
  })

  it('anon y authenticated no ejecutan ninguna función nueva', async () => {
    const rows = await adminSql()<Array<{ fn: string; role: string }>>`
      SELECT p.oid::regprocedure::text AS fn, r.rolname AS role
      FROM pg_proc p CROSS JOIN pg_roles r
      WHERE p.proname IN ('rival_card_set_profile', 'rival_card_skip_profile',
        'rival_card_profile_pending', 'rival_md_team_inputs', 'rival_md_save_teams',
        'rival_md_teams', 'rival_md_can_manage', 'rival_md_entry_team')
        AND r.rolname IN ('authenticated', 'anon', 'public')
        AND has_function_privilege(r.oid, p.oid, 'EXECUTE')`
    expect(rows).toEqual([])
  })
})

// ─── 7. El servicio (lo que llama la action) ─────────────────────────────

describe('7. servicio: cuestionario tras el primer "Voy" y equipos sin números', () => {
  it('askProfile: el primer "Voy" de una cuenta sin perfil lo pide; después de "Saltar", no', async () => {
    const creator = await player()
    const m1 = await create(creator)
    const m2 = await create(creator)
    const p = await player()
    expect((await joinMatchday(p, m1.code, 'field')).askProfile).toBe(true)
    // Repetir el "Voy" en el mismo partido no lo vuelve a pedir.
    expect((await joinMatchday(p, m1.code, 'field')).askProfile).toBe(false)
    await skipPlayerProfile(p, 'field')
    expect((await joinMatchday(p, m2.code, 'field')).askProfile).toBe(false)
  })

  it('draftTeams: equipos parejos con solo ids y el plantel; nunca pesos ni puestos', async () => {
    const m = await matchWith(5)
    await setProfile(m.others[0]!, 'defender', 3, 3, 3)
    await setProfile(m.others[1]!, 'defender', 3, 3, 3)
    const d = await draftTeams(m.creator, m.code, 'balance', null, 1)
    expect(Object.keys(d).sort()).toEqual(['bib', 'starters', 'white'])
    expect(d.white.length + d.bib.length).toBe(6)
    const json = JSON.stringify(d)
    expect(json).not.toMatch(/weight|position|division|b_metro|defender/)
    // Los dos de peso 4 y defensores quedan separados.
    const es = await entries(m.id)
    const strong = es.filter((e) => e.player_id === m.others[0] || e.player_id === m.others[1])
    expect(d.white.includes(strong[0]!.id)).not.toBe(d.white.includes(strong[1]!.id))
    // Quien no gestiona no pide equipos.
    await expect(draftTeams(m.others[2]!, m.code, 'balance', null, 1)).rejects.toMatchObject({
      code: 'rival_forbidden_transition',
    })
  })

  it('saveTeams: si cambió la lista devuelve los equipos acomodados y no guarda; después guarda', async () => {
    const m = await matchWith(5)
    const d = await draftTeams(m.creator, m.code, 'balance', null, 1)
    const leaving = m.others[4]!
    await q(leaving, drizzleSql`SELECT * FROM rival_md_leave(${m.code})`)
    const nuevo = await join(await player(), m.code)
    const res = await saveTeams(m.creator, m.code, { white: d.white, bib: d.bib }, false)
    expect(res.outcome).toBe('stale')
    if (res.outcome !== 'stale') return
    const all = [...res.draft.white, ...res.draft.bib]
    expect(all).toContain(nuevo.entry_id)
    expect(all).toHaveLength(6)
    expect(await getMatchdayTeams(m.creator, m.code)).toBeNull()
    const ok = await saveTeams(
      m.creator,
      m.code,
      { white: res.draft.white, bib: res.draft.bib },
      true,
    )
    expect(ok).toEqual({ outcome: 'saved' })
    const t = await getMatchdayTeams(m.others[0]!, m.code)
    expect(t?.manual).toBe(true)
    expect(Object.keys(t!.byEntry)).toHaveLength(6)
  })
})
