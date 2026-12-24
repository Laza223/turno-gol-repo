/**
 * RIVAL Fase 1, Sprint 2, entrega 1 — vincular el partido al turno que carga el encargado
 * (migr. 131), medido con el ROL REAL de la app (`turnogol_app`, sin BYPASSRLS).
 *
 * Decisión: docs/producto/rival.md. Dos cosas se miden acá y no en
 * otro lado:
 *
 * 1. LA PRUEBA OBLIGATORIA. Con esta entrega pasan a estar vinculados turnos fijos y turnos
 *    cargados a mano, que el panel BORRA con el rol `turnogol_app` (`cancelAbonado`). El ON DELETE
 *    SET NULL de `rival_matchdays.booking_id` tiene que correr aunque la app no tenga permisos sobre
 *    esa tabla. El test del Sprint 1 borraba como superusuario: acá borra el panel de verdad.
 * 2. Las funciones nuevas (`rival_md_find_grid`, `rival_md_link_grid`, `rival_md_unlink`,
 *    `rival_md_link_info`) son SECURITY DEFINER sobre tablas deny-all: son la única barrera, así
 *    que cada rechazo va con su control (la misma operación hecha por quien SÍ puede).
 *
 * Mismo arnés que `rival-matchdays-app-role.test.ts` (LOGIN del rol mientras dura el archivo,
 * siembra por el pool admin, pool ancho para que las carreras choquen en Postgres). Lo que corre
 * como worker va con `SET LOCAL ROLE turnogol_worker` sobre el pool admin: en CI no existe
 * `WORKER_DATABASE_URL` y `getWorkerSql()` cae al rol web.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sql as drizzleSql, type SQL } from 'drizzle-orm'
import { cancelAbonado } from '@/modules/abonados/abonado.service'
import { releaseBlockBooking } from '@/modules/bookings/booking.service'
import {
  closeSql,
  getDb,
  getSql,
  getWorkerSql,
  withPlayerContext,
  withTenantContext,
} from '@/shared/db/client'
import { rivalErrorCode } from '@/shared/db/pg-errors'
import { adminSql } from '../helpers/admin-db'
import {
  cleanupAll,
  createTestPlayer,
  createTestStaffUser,
  createTestTenant,
} from '../helpers/tenant'
import { insertCourt } from '../helpers/factories'

const APP_TEST_PASSWORD = 'turnogol_app_rival_link'
const DEFAULT_URL = 'postgres://postgres:postgres@127.0.0.1:54322/postgres'
const POOL_MAX = '16'
const TERMS = 'rival-fase1-2026-12-11'
const HOUR = 3_600_000
const DAY = 24 * HOUR

let prevAppUrl: string | undefined
let prevAdminUrl: string | undefined
let prevPoolMax: string | undefined
let prevAppVerifier: string | null = null
let appCouldLoginBefore = false

let tenantId: string
let otherTenantId: string
let staffId: string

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
  otherTenantId = (await createTestTenant(su)).id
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

async function rejectsRival(code: string, p: Promise<unknown>): Promise<unknown> {
  const e = await caught(p)
  expect(rivalErrorCode(e), `error recibido: ${String((e as Error).message).slice(0, 200)}`).toBe(
    code,
  )
  return e
}

/** Las 21:00 de ART dentro de `days` días (ART = UTC-3 fijo). Horas ≤ 22: el turno cierra el día. */
function artSlot(days: number, hour = 21): Date {
  const art = new Date(Date.now() - 3 * HOUR)
  return new Date(
    Date.UTC(art.getUTCFullYear(), art.getUTCMonth(), art.getUTCDate() + days, hour + 3),
  )
}

/** El día ART de un instante (el `fromDate` de `cancelAbonado`). */
const artDate = (d: Date): string => new Date(d.getTime() - 3 * HOUR).toISOString().slice(0, 10)

let nameSeq = 0
/** Jugador con carta y nombre de cuenta elegido. */
async function named(first: string, last: string, withCard = true): Promise<string> {
  const su = adminSql()
  const id = (await createTestPlayer(su)).id
  await su`UPDATE players SET first_name = ${first}, last_name = ${last} WHERE id = ${id}`
  nameSeq += 1
  if (withCard) {
    await q(id, drizzleSql`SELECT rival_card_accept(${`J${nameSeq}`}, ${TERMS})`)
  }
  return id
}

async function court(format = 5, tenant = tenantId): Promise<string> {
  const su = adminSql()
  const id = await insertCourt(su, tenant)
  await su`UPDATE courts SET format = ${format}, capacity = ${format * 2} WHERE id = ${id}`
  return id
}

type BookingOpts = {
  court: string
  startsAt: Date
  guestName?: string | null
  playerId?: string | null
  type?: 'spontaneous' | 'fixed' | 'block'
  abonadoId?: string | null
  status?: string
  tenant?: string
}

/** Un turno como lo carga el encargado: sin cuenta, `guest_name` obligatorio. */
async function gridBooking(o: BookingOpts): Promise<string> {
  const su = adminSql()
  const rows = await su<{ id: string }[]>`
    INSERT INTO bookings (
      tenant_id, court_id, player_id, abonado_id, guest_name, type, status,
      date, time_start, time_end, starts_at, ends_at,
      price_snapshot, deposit_amount, deposit_status, payment_method
    ) VALUES (
      ${o.tenant ?? tenantId}, ${o.court}, ${o.playerId ?? null}, ${o.abonadoId ?? null},
      ${o.guestName === undefined ? 'Nico Pérez' : o.guestName},
      ${o.type ?? 'spontaneous'}::booking_type, ${o.status ?? 'confirmed'}::booking_status,
      (${o.startsAt} AT TIME ZONE 'America/Argentina/Buenos_Aires')::date,
      (${o.startsAt} AT TIME ZONE 'America/Argentina/Buenos_Aires')::time,
      -- El turno de 23 a 24 termina en '24:00' (chk_time_valid): pasa cuando el test arma un
      -- turno "de hace unos días a esta hora" y corre entre las 23 y la medianoche.
      CASE WHEN (${o.startsAt} AT TIME ZONE 'America/Argentina/Buenos_Aires')::time = '23:00'
        THEN '24:00'::time
        ELSE (${o.startsAt} AT TIME ZONE 'America/Argentina/Buenos_Aires')::time + interval '1 hour'
      END,
      ${o.startsAt}, ${new Date(o.startsAt.getTime() + HOUR)},
      800000, 0, 'not_required', NULL
    )
    RETURNING id
  `
  return rows[0]!.id
}

/** Turno fijo: el abonado y sus fechas (como las deja el worker), una por `starts`. */
async function abonadoWith(
  courtId: string,
  starts: Date[],
  o: { name?: string; playerId?: string | null } = {},
): Promise<{ abonadoId: string; bookings: string[] }> {
  const su = adminSql()
  const first = starts[0]!
  const [a] = await su<{ id: string }[]>`
    INSERT INTO abonados (
      tenant_id, court_id, player_id, contact_name, day_of_week, time_start, time_end,
      price_per_session, starts_on
    ) VALUES (
      ${tenantId}, ${courtId}, ${o.playerId ?? null}, ${o.name ?? 'Nico Pérez'},
      extract(dow FROM (${first} AT TIME ZONE 'America/Argentina/Buenos_Aires'))::int,
      (${first} AT TIME ZONE 'America/Argentina/Buenos_Aires')::time,
      CASE WHEN (${first} AT TIME ZONE 'America/Argentina/Buenos_Aires')::time = '23:00'
        THEN '24:00'::time
        ELSE (${first} AT TIME ZONE 'America/Argentina/Buenos_Aires')::time + interval '1 hour'
      END,
      1500000, (${first} AT TIME ZONE 'America/Argentina/Buenos_Aires')::date
    )
    RETURNING id
  `
  const bookings: string[] = []
  for (const s of starts) {
    bookings.push(
      await gridBooking({
        court: courtId,
        startsAt: s,
        guestName: o.name ?? 'Nico Pérez',
        playerId: o.playerId ?? null,
        type: 'fixed',
        abonadoId: a!.id,
      }),
    )
  }
  return { abonadoId: a!.id, bookings }
}

type CreateOpts = {
  kind?: 'casual' | 'fijo'
  fijoId?: string | null
  bookingId?: string | null
  startsAt: Date
  format?: number
  tenant?: string
}

async function create(actor: string, o: CreateOpts): Promise<{ id: string; code: string }> {
  const format = o.format ?? 5
  const rows = await q(
    actor,
    drizzleSql`SELECT * FROM rival_md_create(
      ${o.tenant ?? tenantId}::uuid, ${o.kind ?? 'casual'}, ${o.fijoId ?? null}::uuid,
      ${o.bookingId ?? null}::uuid, ${o.startsAt.toISOString()}::timestamptz, ${format}::int,
      ${format * 2}::int, 'field')`,
  )
  return { id: String(rows[0]!.matchday_id), code: String(rows[0]!.invite_code) }
}

type LinkOpts = { court?: string | null; name?: string | null; commit?: boolean; inList?: boolean }

function link(actor: string, code: string, o: LinkOpts = {}): Promise<Row[]> {
  return q(
    actor,
    drizzleSql`SELECT * FROM rival_md_link_grid(${code}, ${o.court ?? null}::uuid,
      ${o.name ?? null}::text, ${o.commit ?? true}, ${o.inList ?? true})`,
  )
}

type FindOpts = { startsAt: Date; fijo?: string | null; name?: string | null; inList?: boolean }

function find(actor: string, o: FindOpts, tenant = tenantId): Promise<Row[]> {
  return q(
    actor,
    drizzleSql`SELECT * FROM rival_md_find_grid(${tenant}::uuid,
      ${o.startsAt.toISOString()}::timestamptz, ${o.fijo ?? null}::uuid, ${o.name ?? null}::text,
      ${o.inList ?? true})`,
  )
}

async function state(matchdayId: string): Promise<{
  booking_id: string | null
  booking_linked: boolean
  booking_link_source: string | null
  booking_state: string
}> {
  const rows = await adminSql()<
    Array<{
      booking_id: string | null
      booking_linked: boolean
      booking_link_source: string | null
      booking_state: string
    }>
  >`
    SELECT m.booking_id, m.booking_linked, m.booking_link_source, s.booking_state
    FROM rival_matchdays m CROSS JOIN LATERAL rival_md_booking_state(m.id) s
    WHERE m.id = ${matchdayId}
  `
  return rows[0]!
}

const outcomes = (rows: Row[]) => rows.map((r) => r.outcome)

/** Corre como el worker sobre el pool admin (en CI el pool worker cae al rol web). */
function asWorker<T>(fn: (tx: ReturnType<typeof adminSql>) => Promise<T>): Promise<T> {
  return adminSql().begin(async (tx) => {
    await tx`SET LOCAL ROLE turnogol_worker`
    return fn(tx as unknown as ReturnType<typeof adminSql>)
  }) as Promise<T>
}

/** Espera a que alguna sesión de `turnogol_app` quede esperando un candado y devuelve su pid. */
async function waitForAppLockWait(): Promise<number> {
  const su = adminSql()
  for (let i = 0; i < 200; i++) {
    const [r] = await su<Array<{ pid: number }>>`
      SELECT pid FROM pg_stat_activity
      WHERE usename = 'turnogol_app' AND wait_event_type = 'Lock'
      LIMIT 1
    `
    if (r) return r.pid
    await new Promise((res) => setTimeout(res, 25))
  }
  throw new Error('la sesión de la app nunca quedó esperando el candado')
}

/** Espera a que la sesión `waiter` quede trabada justo por la sesión `holder`. */
async function waitBlockedBy(waiter: number, holder: number): Promise<void> {
  const su = adminSql()
  for (let i = 0; i < 200; i++) {
    const [r] = await su<Array<{ ok: boolean }>>`
      SELECT ${holder}::int = ANY (pg_blocking_pids(${waiter}::int)) AS ok
    `
    if (r?.ok) return
    await new Promise((res) => setTimeout(res, 25))
  }
  throw new Error(`la sesión ${waiter} nunca quedó esperando a la ${holder}`)
}

/** Una transacción de superusuario que tiene tomada la fila de un partido hasta `release()`. */
function holdMatchday(matchdayId: string) {
  let release!: () => void
  const gate = new Promise<void>((res) => (release = res))
  let pidOk!: (pid: number) => void
  let pidFail!: (e: unknown) => void
  const pid = new Promise<number>((res, rej) => ((pidOk = res), (pidFail = rej)))
  const done = adminSql().begin(async (tx) => {
    const [r] = await tx<Array<{ pid: number }>>`
      SELECT pg_backend_pid() AS pid FROM rival_matchdays WHERE id = ${matchdayId} FOR UPDATE
    `
    pidOk(r!.pid)
    await gate
  })
  done.catch(pidFail)
  return {
    pid,
    release: async () => {
      release()
      await done.catch(() => undefined)
    },
  }
}

/** Corre una sentencia en una transacción de la app que queda abierta hasta `release()`. */
function heldTx(actor: string, statement: SQL) {
  let ready!: () => void
  const done = new Promise<void>((res) => (ready = res))
  let release!: () => void
  const gate = new Promise<void>((res) => (release = res))
  const result = withPlayerContext(actor, async (tx) => {
    const rows = (await tx.execute(statement)) as unknown as Row[]
    ready()
    await gate
    return rows
  })
  return { done, release: () => release(), result }
}

// ─── 1. Coincidencia de nombre (función pura) ─────────────────────────────

describe('coincidencia de nombre', () => {
  async function matches(search: string, booked: string): Promise<boolean> {
    const [r] = await adminSql()<Array<{ m: boolean }>>`
      SELECT rival_md_name_matches(rival_md_name_words(${search}), ${booked}) AS m
    `
    return r!.m
  }

  it.each([
    ['Nicolás Pérez', 'Nicolás Pérez', true], // igual
    ['nicolas perez', 'NICOLÁS PÉREZ', true], // mayúsculas y tildes
    ['Nico Pérez', 'Nicolás Pérez', true], // prefijo de 4+ letras, en un sentido
    ['Nicolás Pérez', 'Nico Perez', true], // y en el otro
    ['Muñoz Güemes', 'munoz guemes', true], // ñ y ü
    ['François Díaz', 'Francois Diaz', true], // ç
    ['Juan', 'Juan Gómez', false], // una sola palabra no alcanza (migr. 146)
    ['Juan Pedro Carlos', 'Juan', false], // relleno: TODAS las palabras buscadas tienen que estar
    ['Juan Pérez', 'Juan Gómez', false],
    ['Nic', 'Nicolás', false], // prefijo de 3 letras: no alcanza
    ['Al Pérez', 'Pérez', false], // palabras de menos de 3 letras no cuentan: queda una
    ['Al Pérez Ríos', 'Pérez Ríos', true],
    ['Al', 'Al Pérez', false], // sin palabras válidas no coincide nada
    ['Lucho', '', false],
  ])('"%s" contra "%s" → %s', async (search, booked, expected) => {
    expect(await matches(search, booked)).toBe(expected)
  })
})

// ─── 2. Buscar y vincular ──────────────────────────────────────────────────

describe('buscar y vincular el turno de la grilla', () => {
  it('lo encuentra por nombre y apellido de la cuenta y lo vincula; nunca devuelve el nombre anotado', async () => {
    const actor = await named('Nicolás', 'Pérez')
    const c = await court()
    const starts = artSlot(2)
    const b = await gridBooking({ court: c, startsAt: starts, guestName: 'Nico Pérez' })

    const found = await find(actor, { startsAt: starts })
    expect(outcomes(found)).toEqual(['choose'])
    expect(found[0]!.court_id).toBe(c)
    expect(found[0]!.format).toBe(5)
    expect(found[0]!.link_source).toBe('grid')
    // Ninguna columna ni valor trae el nombre con que se anotó.
    expect(Object.keys(found[0]!).sort()).toEqual(
      ['by_name', 'court_id', 'court_name', 'format', 'link_source', 'outcome'].sort(),
    )
    expect(JSON.stringify(found)).not.toMatch(/Nico|Pérez/)

    const m = await create(actor, { startsAt: starts })
    const linked = await link(actor, m.code)
    expect(outcomes(linked)).toEqual(['linked'])
    expect(JSON.stringify(linked)).not.toMatch(/Nico|Pérez/)
    expect(await state(m.id)).toEqual({
      booking_id: b,
      booking_linked: true,
      booking_link_source: 'grid',
      booking_state: 'verified',
    })
    // Nunca se escribió el turno: sigue sin cuenta.
    const [bk] = await adminSql()<Array<{ player_id: string | null }>>`
      SELECT player_id FROM bookings WHERE id = ${b}
    `
    expect(bk!.player_id).toBeNull()
  })

  it('con nombre escrito; y el nombre escrito tiene tope de 3 palabras', async () => {
    const actor = await named('Martín', 'Gómez')
    const c = await court()
    const starts = artSlot(3)
    await gridBooking({ court: c, startsAt: starts, guestName: 'Lucho Paz' })
    const m = await create(actor, { startsAt: starts })

    expect(outcomes(await link(actor, m.code, { commit: false }))).toEqual(['not_found'])
    expect(outcomes(await link(actor, m.code, { name: 'Lucho Paz', commit: false }))).toEqual([
      'choose',
    ])
    await rejectsRival(
      'rival_invalid_input',
      link(actor, m.code, { name: 'Lucho de los Palotes', commit: false }),
    )
    await rejectsRival('rival_invalid_input', link(actor, m.code, { name: 'L'.repeat(41) }))
    expect(outcomes(await link(actor, m.code, { name: 'Lucho Paz' }))).toEqual(['linked'])
  })

  it('p_court_id solo elige entre los que coinciden: no saltea el nombre', async () => {
    const actor = await named('Ramiro', 'Sosa')
    const c1 = await court()
    const c2 = await court()
    const starts = artSlot(4)
    await gridBooking({ court: c1, startsAt: starts, guestName: 'Ramiro Sosa' })
    const other = await gridBooking({ court: c2, startsAt: starts, guestName: 'Otro Señor' })
    const m = await create(actor, { startsAt: starts })

    expect(outcomes(await link(actor, m.code, { court: c2 }))).toEqual(['not_found'])
    expect((await state(m.id)).booking_id).toBeNull()
    // Control: con la cancha que sí coincide, vincula.
    expect(outcomes(await link(actor, m.code, { court: c1 }))).toEqual(['linked'])
    expect((await state(m.id)).booking_id).not.toBe(other)
  })

  it('dos canchas que coinciden: elige la persona (solo cancha y formato)', async () => {
    const actor = await named('Bruno', 'Díaz')
    const c1 = await court(5)
    const c2 = await court(7)
    const starts = artSlot(5)
    await gridBooking({ court: c1, startsAt: starts, guestName: 'Bruno Díaz' })
    const b2 = await gridBooking({ court: c2, startsAt: starts, guestName: 'bruno diaz' })

    const found = await find(actor, { startsAt: starts })
    expect(outcomes(found)).toEqual(['choose', 'choose'])
    expect(found.map((r) => r.format).sort()).toEqual([5, 7])

    // El partido de F7 solo ve el de F7 (mismo formato): vincula sin elegir.
    const m7 = await create(actor, { startsAt: starts, format: 7 })
    expect(outcomes(await link(actor, m7.code))).toEqual(['linked'])
    expect((await state(m7.id)).booking_id).toBe(b2)
  })

  it('dos turnos del mismo formato: con commit sin cancha devuelve "choose" y no vincula', async () => {
    const actor = await named('Bruno', 'Paz')
    const c1 = await court()
    const c2 = await court()
    const starts = artSlot(5, 20)
    await gridBooking({ court: c1, startsAt: starts, guestName: 'Bruno Paz' })
    await gridBooking({ court: c2, startsAt: starts, guestName: 'Bruno Paz' })
    const m = await create(actor, { startsAt: starts })
    expect(outcomes(await link(actor, m.code))).toEqual(['choose', 'choose'])
    expect((await state(m.id)).booking_linked).toBe(false)
    expect(outcomes(await link(actor, m.code, { court: c2 }))).toEqual(['linked'])
  })

  it('fuera de los candidatos: cuenta ajena, otro complejo, otra hora, otro formato, cancelado, bloqueo y v1', async () => {
    const actor = await named('Tomás', 'Ríos')
    const stranger = (await createTestPlayer(adminSql())).id
    const starts = artSlot(6)
    const m = await create(actor, { startsAt: starts })

    // Cuenta ajena.
    await gridBooking({
      court: await court(),
      startsAt: starts,
      guestName: 'Tomás Ríos',
      playerId: stranger,
    })
    // Otro complejo.
    await gridBooking({
      court: await court(5, otherTenantId),
      startsAt: starts,
      guestName: 'Tomás Ríos',
      tenant: otherTenantId,
    })
    // Otra hora.
    await gridBooking({ court: await court(), startsAt: artSlot(6, 20), guestName: 'Tomás Ríos' })
    // Otro formato.
    await gridBooking({ court: await court(7), startsAt: starts, guestName: 'Tomás Ríos' })
    // Cancelado por el complejo.
    await gridBooking({
      court: await court(),
      startsAt: starts,
      guestName: 'Tomás Ríos',
      status: 'canceled_no_refund',
    })
    // Bloqueo.
    await gridBooking({
      court: await court(),
      startsAt: starts,
      guestName: 'Tomás Ríos',
      type: 'block',
    })
    // Con partido de v1 abierto.
    const v1 = await gridBooking({
      court: await court(),
      startsAt: starts,
      guestName: 'Tomás Ríos',
    })
    await adminSql()`
      INSERT INTO rival_matches (tenant_id, organizer_player_id, booking_id, starts_at, format, capacity, level)
      VALUES (${tenantId}, ${stranger}, ${v1}, ${starts}, 5, 10, 'parejo')
    `

    expect(outcomes(await link(actor, m.code, { commit: false }))).toEqual(['not_found'])

    // Control: la reserva PROPIA (player_id = quien vincula) sí entra, como "own".
    const own = await gridBooking({
      court: await court(),
      startsAt: starts,
      guestName: null,
      playerId: actor,
    })
    const r = await link(actor, m.code)
    expect(outcomes(r)).toEqual(['linked'])
    expect(r[0]!.link_source).toBe('own')
    expect((await state(m.id)).booking_id).toBe(own)
  })

  it('un turno que ya tiene partido responde igual que uno que no existe', async () => {
    const a = await named('Ezequiel', 'Luna')
    const b = await named('Ezequiel', 'Luna')
    const starts = artSlot(7)
    await gridBooking({ court: await court(), startsAt: starts, guestName: 'Ezequiel Luna' })
    const ma = await create(a, { startsAt: starts })
    const mb = await create(b, { startsAt: starts })
    expect(outcomes(await link(a, ma.code))).toEqual(['linked'])
    const taken = await link(b, mb.code, { commit: false })
    const none = await link(b, mb.code, { name: 'Nadie Existe', commit: false })
    expect(taken).toEqual(none)
  })

  it('carrera: dos partidos vinculan el mismo turno a la vez → uno linked, el otro not_found', async () => {
    const a = await named('Gastón', 'Vera')
    const b = await named('Gastón', 'Vera')
    const starts = artSlot(8)
    const bk = await gridBooking({
      court: await court(),
      startsAt: starts,
      guestName: 'Gastón Vera',
    })
    const ma = await create(a, { startsAt: starts })
    const mb = await create(b, { startsAt: starts })
    const [ra, rb] = await Promise.all([link(a, ma.code), link(b, mb.code)])
    expect([ra[0]!.outcome, rb[0]!.outcome].sort()).toEqual(['linked', 'not_found'])
    const linked = (await state(ma.id)).booking_id ?? (await state(mb.id)).booking_id
    expect(linked).toBe(bk)
  })

  it('dos vínculos a la vez en el mismo partido: el segundo espera el candado y ve el turno ya puesto', async () => {
    const actor = await named('Tomás', 'Iriarte')
    const starts = artSlot(32)
    const c1 = await court()
    const c2 = await court()
    const b1 = await gridBooking({ court: c1, startsAt: starts, guestName: 'Tomás Iriarte' })
    await gridBooking({ court: c2, startsAt: starts, guestName: 'Tomás Iriarte' })
    const m = await create(actor, { startsAt: starts })
    const first = heldTx(
      actor,
      drizzleSql`SELECT * FROM rival_md_link_grid(${m.code}, ${c1}::uuid, NULL::text, true, true)`,
    )
    await first.done
    const second = caught(link(actor, m.code, { court: c2 }))
    await waitForAppLockWait()
    first.release()
    expect(outcomes(await first.result)).toEqual(['linked'])
    // Sin el candado del partido, el segundo pisaría el vínculo del primero y también diría
    // "linked".
    expect(rivalErrorCode(await second)).toBe('rival_forbidden_transition')
    expect((await state(m.id)).booking_id).toBe(b1)
  })

  it('vínculo contra un borrado del panel en otra transacción → not_found, sin 500', async () => {
    const actor = await named('Pablo', 'Ruiz')
    const starts = artSlot(9)
    const bk = await gridBooking({
      court: await court(),
      startsAt: starts,
      guestName: 'Pablo Ruiz',
    })
    const m = await create(actor, { startsAt: starts })

    let release!: () => void
    const gate = new Promise<void>((res) => (release = res))
    let deleted!: () => void
    const deletedSignal = new Promise<void>((res) => (deleted = res))
    const panel = adminSql().begin(async (tx) => {
      await tx`DELETE FROM bookings WHERE id = ${bk}`
      deleted()
      await gate
    })
    await deletedSignal
    const linking = link(actor, m.code)
    await waitForAppLockWait()
    release()
    await panel
    expect(outcomes(await linking)).toEqual(['not_found'])
    expect((await state(m.id)).booking_linked).toBe(false)
  })

  it('después de la hora: hasta 7 días sí, después no', async () => {
    const actor = await named('Diego', 'Sanz')
    const c = await court()
    // Armado a futuro y "jugado" moviendo la hora para atrás (como si hubiera pasado el tiempo).
    const m = await create(actor, { startsAt: artSlot(10) })
    const past = new Date(Math.floor((Date.now() - 2 * DAY) / HOUR) * HOUR)
    await adminSql()`UPDATE rival_matchdays SET starts_at = ${past} WHERE id = ${m.id}`
    await gridBooking({ court: c, startsAt: past, guestName: 'Diego Sanz' })
    expect(outcomes(await link(actor, m.code))).toEqual(['linked'])

    const old = await create(actor, { startsAt: artSlot(11) })
    const longAgo = new Date(Math.floor((Date.now() - 8 * DAY) / HOUR) * HOUR)
    await adminSql()`UPDATE rival_matchdays SET starts_at = ${longAgo} WHERE id = ${old.id}`
    await gridBooking({ court: c, startsAt: longAgo, guestName: 'Diego Sanz' })
    await rejectsRival('rival_expired', link(actor, old.code))
  })

  it('solo quien gestiona; el plantel no puede vincular ni desvincular', async () => {
    const owner = await named('Ariel', 'Mora')
    const intruder = await named('Ariel', 'Mora')
    const starts = artSlot(12)
    await gridBooking({ court: await court(), startsAt: starts, guestName: 'Ariel Mora' })
    const m = await create(owner, { startsAt: starts })
    await q(intruder, drizzleSql`SELECT * FROM rival_md_join(${m.code}, 'field')`)
    await rejectsRival('rival_forbidden_transition', link(intruder, m.code))
    expect(outcomes(await link(owner, m.code))).toEqual(['linked'])
    await rejectsRival(
      'rival_forbidden_transition',
      q(intruder, drizzleSql`SELECT rival_md_unlink(${m.code})`),
    )
    // La lectura no le da nada a quien no gestiona: ni acciones ni de dónde salió el turno.
    const [info] = await q(intruder, drizzleSql`SELECT * FROM rival_md_link_info(${m.code}, true)`)
    expect(info).toMatchObject({
      link_source: null,
      can_link: false,
      can_unlink: false,
      by_name: false,
    })
    const [mine] = await q(owner, drizzleSql`SELECT * FROM rival_md_link_info(${m.code}, true)`)
    expect(mine).toMatchObject({ link_source: 'grid', can_unlink: true })
  })

  it('desvincular: el partido vuelve a sin turno y la lista queda igual', async () => {
    const owner = await named('Hernán', 'Vidal')
    const friend = await named('Hugo', 'Paz')
    const starts = artSlot(13)
    await gridBooking({ court: await court(), startsAt: starts, guestName: 'Hernán Vidal' })
    const m = await create(owner, { startsAt: starts })
    await q(friend, drizzleSql`SELECT * FROM rival_md_join(${m.code}, 'field')`)
    expect(outcomes(await link(owner, m.code))).toEqual(['linked'])
    const [info] = await q(owner, drizzleSql`SELECT * FROM rival_md_link_info(${m.code}, true)`)
    expect(info).toMatchObject({ link_source: 'grid', can_link: false, can_unlink: true })

    await q(owner, drizzleSql`SELECT rival_md_unlink(${m.code})`)
    expect(await state(m.id)).toMatchObject({
      booking_id: null,
      booking_linked: false,
      booking_link_source: null,
      booking_state: 'unlinked',
    })
    const [{ n }] = (await adminSql()`
      SELECT count(*)::int AS n FROM rival_matchday_entries WHERE matchday_id = ${m.id}
    `) as unknown as Array<{ n: number }>
    expect(n).toBe(2)
    // Desvincular dos veces es un estado viejo.
    await rejectsRival(
      'rival_forbidden_transition',
      q(owner, drizzleSql`SELECT rival_md_unlink(${m.code})`),
    )
  })

  it('ningún error lleva el nombre escrito', async () => {
    const actor = await named('Iván', 'Roca')
    const m = await create(actor, { startsAt: artSlot(14) })
    const e = await caught(link(actor, m.code, { name: 'Zacarías Perdomo Villalba Sur' }))
    expect(rivalErrorCode(e)).toBe('rival_invalid_input')
    // El mensaje de Postgres es solo el código; el de Drizzle trae los parámetros y por eso las
    // actions reportan sin mensaje (`linkFailure`, tests/unit/matchday-actions.test.ts).
    const pg = (e as { cause?: { message?: string } }).cause?.message ?? ''
    expect(pg).toBe('rival_invalid_input')
  })
})

// ─── 3. Tope de búsquedas, contado en la base ─────────────────────────────

describe('tope de búsquedas por nombre (rival_link_attempts)', () => {
  it('5 búsquedas sin vínculo por día; la 6ª corta con rival_link_limit', async () => {
    const actor = await named('Leandro', 'Funes')
    const starts = artSlot(15)
    for (let i = 0; i < 5; i++) {
      expect(outcomes(await find(actor, { startsAt: starts, name: `Nadie${i}` }))).toEqual([
        'not_found',
      ])
    }
    await rejectsRival('rival_link_limit', find(actor, { startsAt: starts }))
    const [r] = await adminSql()<Array<{ count: number }>>`
      SELECT count FROM rival_link_attempts WHERE player_id = ${actor}
    `
    expect(r!.count).toBe(5)
  })

  it('buscar para mostrar y después vincular cuenta una sola vez (aunque sea la 5ª)', async () => {
    const actor = await named('Mauro', 'Ibáñez')
    const starts = artSlot(16)
    await gridBooking({ court: await court(), startsAt: starts, guestName: 'Mauro Ibáñez' })
    const m = await create(actor, { startsAt: starts })
    for (let i = 0; i < 4; i++) {
      await link(actor, m.code, { name: `Nadie${i}`, commit: false })
    }
    expect(outcomes(await link(actor, m.code, { commit: false }))).toEqual(['choose'])
    // Ya llegó a 5: otra búsqueda corta…
    await rejectsRival('rival_link_limit', link(actor, m.code, { commit: false }))
    // …pero confirmar el turno recién encontrado, no.
    expect(outcomes(await link(actor, m.code))).toEqual(['linked'])
    const [r] = await adminSql()<Array<{ count: number }>>`
      SELECT count FROM rival_link_attempts WHERE player_id = ${actor}
    `
    expect(r!.count).toBe(5)
  })

  it('en el tope, confirmar pasa para el turno ya mostrado, aunque escriba el nombre distinto', async () => {
    const actor = await named('Pablo', 'Sosa')
    const starts = artSlot(27)
    await gridBooking({ court: await court(), startsAt: starts, guestName: 'Pablo Sosa' })
    const m = await create(actor, { startsAt: starts })
    for (let i = 0; i < 4; i++) {
      await link(actor, m.code, { name: `Nadie${i}`, commit: false })
    }
    expect(outcomes(await link(actor, m.code, { commit: false }))).toEqual(['choose'])
    // Otro nombre que da con el mismo turno: es confirmar lo que ya vio.
    expect(outcomes(await link(actor, m.code, { name: 'Sosa Pablo' }))).toEqual(['linked'])
    const [r] = await adminSql()<Array<{ count: number; found_bookings: string[] }>>`
      SELECT count, found_bookings FROM rival_link_attempts WHERE player_id = ${actor}
    `
    expect(r).toMatchObject({ count: 5, found_bookings: [] })
  })

  it('en el tope, un nombre que no da con el turno mostrado gasta la confirmación: no se puede adivinar', async () => {
    const actor = await named('Pablo', 'Ríos')
    const starts = artSlot(34)
    const c = await court()
    await gridBooking({ court: c, startsAt: starts, guestName: 'Pablo Ríos' })
    await gridBooking({ court: await court(), startsAt: starts, guestName: 'Otro Señor' })
    const m = await create(actor, { startsAt: starts })
    for (let i = 0; i < 4; i++) {
      await link(actor, m.code, { name: `Nadie${i}`, commit: false })
    }
    expect(outcomes(await link(actor, m.code, { commit: false }))).toEqual(['choose'])
    // Un nombre que no coincide con nada: "no lo encontramos", sin sumar y sin error.
    expect(outcomes(await link(actor, m.code, { name: 'Nadie9' }))).toEqual(['not_found'])
    const [r] = await adminSql()<Array<{ count: number; found_bookings: string[] }>>`
      SELECT count, found_bookings FROM rival_link_attempts WHERE player_id = ${actor}
    `
    expect(r).toMatchObject({ count: 5, found_bookings: [] })
    // La confirmación ya se gastó: ni el nombre correcto pasa hoy.
    await rejectsRival('rival_link_limit', link(actor, m.code, { court: c }))
    await rejectsRival('rival_link_limit', link(actor, m.code, { name: 'Otro Señor' }))
    expect((await state(m.id)).booking_id).toBeNull()
  })

  it('en el tope, un nombre que da con otro turno responde "no lo encontramos" y gasta la confirmación', async () => {
    const actor = await named('Pablo', 'Vega')
    const starts = artSlot(35)
    await gridBooking({ court: await court(), startsAt: starts, guestName: 'Pablo Vega' })
    await gridBooking({ court: await court(), startsAt: starts, guestName: 'Otro Vecino' })
    const m = await create(actor, { startsAt: starts })
    for (let i = 0; i < 4; i++) {
      await link(actor, m.code, { name: `Nadie${i}`, commit: false })
    }
    expect(outcomes(await link(actor, m.code, { commit: false }))).toEqual(['choose'])
    expect(outcomes(await link(actor, m.code, { name: 'Otro Vecino' }))).toEqual(['not_found'])
    await rejectsRival('rival_link_limit', link(actor, m.code))
    expect((await state(m.id)).booking_id).toBeNull()
  })

  it('buscar en Armar y vincular ese turno al crear cuentan una sola vez', async () => {
    const actor = await named('Ramiro', 'Quiroga')
    const starts = artSlot(28)
    const c = await court()
    await gridBooking({ court: c, startsAt: starts, guestName: 'Ramiro Quiroga' })
    // Armar: la tarjeta "Encontramos tu turno" (cuenta 1).
    expect(outcomes(await find(actor, { startsAt: starts }))).toEqual(['choose'])
    // Crear + vincular la cancha mostrada, en la misma transacción (como createMatchday).
    const linked = await withPlayerContext(actor, async (tx) => {
      const [md] = (await tx.execute(drizzleSql`SELECT * FROM rival_md_create(
        ${tenantId}::uuid, 'casual', NULL::uuid, NULL::uuid,
        ${starts.toISOString()}::timestamptz, 5, 10, 'field')`)) as unknown as Row[]
      return (await tx.execute(drizzleSql`SELECT * FROM rival_md_link_grid(
        ${String(md!.invite_code)}, ${c}::uuid, NULL::text, true, true)`)) as unknown as Row[]
    })
    expect(outcomes(linked)).toEqual(['linked'])
    const [r] = await adminSql()<Array<{ count: number }>>`
      SELECT count FROM rival_link_attempts WHERE player_id = ${actor}
    `
    expect(r!.count).toBe(1)
  })

  it('dos búsquedas a la vez con una sola disponible: la fila del día las ordena y la segunda corta', async () => {
    const actor = await named('Ulises', 'Paz')
    const starts = artSlot(30)
    for (let i = 0; i < 4; i++) {
      await find(actor, { startsAt: starts, name: `Nadie${i}` })
    }
    const first = heldTx(
      actor,
      drizzleSql`SELECT * FROM rival_md_find_grid(${tenantId}::uuid,
        ${starts.toISOString()}::timestamptz, NULL::uuid, 'Nadie8', true)`,
    )
    await first.done
    const second = caught(find(actor, { startsAt: starts, name: 'Nadie9' }))
    await waitForAppLockWait()
    first.release()
    expect(outcomes(await first.result)).toEqual(['not_found'])
    expect(rivalErrorCode(await second)).toBe('rival_link_limit')
    const [r] = await adminSql()<Array<{ count: number }>>`
      SELECT count FROM rival_link_attempts WHERE player_id = ${actor}
    `
    expect(r!.count).toBe(5)
  })

  it('la comprobación del tope espera a otra búsqueda que tiene tomada la fila del día', async () => {
    const actor = await named('Valentín', 'Ruiz')
    const starts = artSlot(33)
    for (let i = 0; i < 4; i++) {
      await find(actor, { startsAt: starts, name: `Nadie${i}` })
    }
    // Otra búsqueda de la misma cuenta a mitad de camino: ya pasó la comprobación (tiene la fila)
    // y todavía no sumó su intento.
    let locked!: () => void
    const isLocked = new Promise<void>((res) => (locked = res))
    let release!: () => void
    const gate = new Promise<void>((res) => (release = res))
    const other = adminSql().begin(async (tx) => {
      await tx`SELECT 1 FROM rival_link_attempts WHERE player_id = ${actor} FOR UPDATE`
      locked()
      await gate
      await tx`UPDATE rival_link_attempts SET count = count + 1 WHERE player_id = ${actor}`
    })
    await isLocked
    const second = caught(find(actor, { startsAt: starts, name: 'Nadie9' }))
    await waitForAppLockWait()
    release()
    await other
    // Sin el FOR UPDATE de la comprobación, leería 4, buscaría y terminaría en 6.
    expect(rivalErrorCode(await second)).toBe('rival_link_limit')
    const [r] = await adminSql()<Array<{ count: number }>>`
      SELECT count FROM rival_link_attempts WHERE player_id = ${actor}
    `
    expect(r!.count).toBe(5)
  })

  it('la app no lee ni escribe la tabla de intentos', async () => {
    const actor = await named('Nadia', 'Cruz')
    const e = await caught(q(actor, drizzleSql`SELECT * FROM rival_link_attempts`))
    expect(pgCode(e)).toBe('42501')
    const e2 = await caught(
      q(actor, drizzleSql`DELETE FROM rival_link_attempts WHERE player_id = ${actor}`),
    )
    expect(pgCode(e2)).toBe('42501')
    // Ni los helpers internos.
    const e3 = await caught(
      q(actor, drizzleSql`SELECT rival_md_link_count(${actor}::uuid, 'miss', false, NULL::uuid[])`),
    )
    expect(pgCode(e3)).toBe('42501')
  })
})

// ─── 4. Cadena del turno fijo ─────────────────────────────────────────────

describe('cadena del turno fijo', () => {
  /** Un Fijo cuya fecha 1 quedó vinculada por nombre al turno fijo; `member` está en el Fijo. */
  // Cada Fijo a su propia hora: las fechas de un test no son candidatas en otro.
  let chainHour = 13
  async function fijoChain() {
    chainHour += 1
    const hour = chainHour
    const admin = await named('Nicolás', 'Pérez')
    const member = await named('Otro', 'Miembro')
    const c = await court()
    const weeks = [artSlot(17, hour), artSlot(24, hour), artSlot(31, hour)]
    const ab = await abonadoWith(c, weeks)
    const w1 = await create(admin, { kind: 'fijo', startsAt: weeks[0]! })
    const [{ fijo_id: fijoId }] = (await adminSql()`
      SELECT fijo_id FROM rival_matchdays WHERE id = ${w1.id}
    `) as unknown as Array<{ fijo_id: string }>
    await q(member, drizzleSql`SELECT * FROM rival_md_join(${w1.code}, 'field')`)
    return { admin, member, c, weeks, ab, w1, fijoId }
  }

  it('la fecha nueva se vincula sola al turno del mismo abonado, aunque la arme un miembro sin lista', async () => {
    const f = await fijoChain()
    expect(outcomes(await link(f.admin, f.w1.code))).toEqual(['linked'])

    const w2 = await create(f.member, { kind: 'fijo', fijoId: f.fijoId, startsAt: f.weeks[1]! })
    // Buscar antes de armar (lo que ve Armar): el turno fijo, sin nombre.
    const found = await find(f.member, { startsAt: f.weeks[2]!, fijo: f.fijoId, inList: false })
    expect(found[0]).toMatchObject({ outcome: 'not_found' }) // la fecha anterior (w2) todavía no tiene turno
    const r = await link(f.member, w2.code, { inList: false })
    expect(r[0]).toMatchObject({ outcome: 'linked', link_source: 'fijo', by_name: false })
    expect((await state(w2.id)).booking_id).toBe(f.ab.bookings[1])
    // Y ahora la fecha 3 se encuentra por la cadena.
    const next = await find(f.member, { startsAt: f.weeks[2]!, fijo: f.fijoId, inList: false })
    expect(next[0]).toMatchObject({ outcome: 'choose', link_source: 'fijo' })
    // La cadena no cuenta intentos.
    const attempts =
      await adminSql()`SELECT 1 FROM rival_link_attempts WHERE player_id = ${f.member} AND count > 0`
    expect(attempts.length).toBe(0)
    // Un miembro común no busca por nombre (ni al armar ni en La cancha); control: el admin sí.
    await rejectsRival(
      'rival_forbidden_transition',
      find(f.member, { startsAt: f.weeks[2]!, fijo: f.fijoId, name: 'Nico Pérez', inList: false }),
    )
    const w3 = await create(f.member, { kind: 'fijo', fijoId: f.fijoId, startsAt: f.weeks[2]! })
    await q(f.member, drizzleSql`SELECT rival_md_unlink(${w2.code})`)
    await rejectsRival(
      'rival_forbidden_transition',
      link(f.member, w3.code, { name: 'Nico Pérez', inList: false, commit: false }),
    )
    expect(
      outcomes(
        await find(f.admin, {
          startsAt: f.weeks[2]!,
          fijo: f.fijoId,
          name: 'Nico Pérez',
          inList: false,
        }),
      ),
    ).toEqual(['choose'])
  })

  it('una fecha armada en otro horario, sin turno, no corta la cadena', async () => {
    const f = await fijoChain()
    expect(outcomes(await link(f.admin, f.w1.code))).toEqual(['linked'])
    // Entre la fecha 1 y la 2 el grupo arma otra, fuera de su horario.
    const extra = new Date(f.weeks[0]!.getTime() + 26 * 3_600_000)
    await create(f.admin, { kind: 'fijo', fijoId: f.fijoId, startsAt: extra })
    const w2 = await create(f.member, { kind: 'fijo', fijoId: f.fijoId, startsAt: f.weeks[1]! })
    const r = await link(f.member, w2.code, { inList: false })
    expect(r[0]).toMatchObject({ outcome: 'linked', link_source: 'fijo' })
  })

  it('con el turno del abonado a nombre de una cuenta ajena no vincula', async () => {
    const stranger = (await createTestPlayer(adminSql())).id
    const f = await fijoChain()
    expect(outcomes(await link(f.admin, f.w1.code))).toEqual(['linked'])
    // La fecha 2 del mismo abonado quedó con una cuenta ajena: la cadena no la toma.
    await adminSql()`UPDATE bookings SET player_id = ${stranger} WHERE id = ${f.ab.bookings[1]!}`
    const w2 = await create(f.member, { kind: 'fijo', fijoId: f.fijoId, startsAt: f.weeks[1]! })
    expect(outcomes(await link(f.member, w2.code, { inList: false }))).toEqual(['not_found'])
    // Ni el admin del Fijo por nombre (la cuenta es ajena).
    expect(outcomes(await link(f.admin, w2.code, { commit: false }))).toEqual(['not_found'])
  })

  it('dos turnos del abonado a la misma hora: no vincula', async () => {
    const f = await fijoChain()
    expect(outcomes(await link(f.admin, f.w1.code))).toEqual(['linked'])
    await gridBooking({
      court: await court(),
      startsAt: f.weeks[1]!,
      type: 'fixed',
      abonadoId: f.ab.abonadoId,
    })
    const w2 = await create(f.member, { kind: 'fijo', fijoId: f.fijoId, startsAt: f.weeks[1]! })
    expect(outcomes(await link(f.member, w2.code, { inList: false }))).toEqual(['not_found'])
  })

  it('una fecha cancelada no es origen: la cadena sigue desde la última fecha no cancelada', async () => {
    const f = await fijoChain()
    expect(outcomes(await link(f.admin, f.w1.code))).toEqual(['linked'])
    // Fecha 2: el admin la vinculó por nombre al turno fijo de un homónimo y, en vez de
    // desvincularla, la canceló.
    const homonym = await abonadoWith(await court(), [f.weeks[1]!, f.weeks[2]!], {
      name: 'Nicolás Pérez',
    })
    const w2 = await create(f.admin, { kind: 'fijo', fijoId: f.fijoId, startsAt: f.weeks[1]! })
    const homonymCourt = (
      await adminSql()<Array<{ court_id: string }>>`
      SELECT court_id FROM bookings WHERE id = ${homonym.bookings[0]!}
    `
    )[0]!.court_id
    expect(outcomes(await link(f.admin, w2.code, { court: homonymCourt }))).toEqual(['linked'])
    expect((await state(w2.id)).booking_id).toBe(homonym.bookings[0])
    await q(f.admin, drizzleSql`SELECT rival_md_cancel(${w2.code})`)

    // Fecha 3: la cadena sale de la fecha 1 (el abonado del grupo), no del homónimo.
    const w3 = await create(f.member, { kind: 'fijo', fijoId: f.fijoId, startsAt: f.weeks[2]! })
    const r = await link(f.member, w3.code, { inList: false })
    expect(r[0]).toMatchObject({ outcome: 'linked', link_source: 'fijo' })
    expect((await state(w3.id)).booking_id).toBe(f.ab.bookings[2])
  })

  it('tras desvincular, la cadena no vuelve hasta que se vincule de nuevo por nombre', async () => {
    const f = await fijoChain()
    expect(outcomes(await link(f.admin, f.w1.code))).toEqual(['linked'])
    const w2 = await create(f.member, { kind: 'fijo', fijoId: f.fijoId, startsAt: f.weeks[1]! })
    expect(outcomes(await link(f.member, w2.code, { inList: false }))).toEqual(['linked'])
    await q(f.member, drizzleSql`SELECT rival_md_unlink(${w2.code})`)

    const w3 = await create(f.member, { kind: 'fijo', fijoId: f.fijoId, startsAt: f.weeks[2]! })
    expect(outcomes(await link(f.member, w3.code, { inList: false }))).toEqual(['not_found'])
    // Control: el admin del Fijo vuelve a vincular la fecha 2 (la hoja se lo propone y él
    // confirma) y la cadena se rearma para la fecha 3.
    expect(outcomes(await link(f.admin, w2.code))).toEqual(['linked'])
    expect((await state(w2.id)).booking_id).toBe(f.ab.bookings[1])
    expect(outcomes(await link(f.member, w3.code, { inList: false }))).toEqual(['linked'])
  })
})

// ─── 5. PRUEBA OBLIGATORIA: el panel borra turnos vinculados ──────────────

describe('el panel borra o cancela turnos vinculados (rol real)', () => {
  it('cancelAbonado de un turno fijo con fechas vinculadas: el panel no falla y los partidos quedan "turno cancelado"', async () => {
    const admin = await named('Nicolás', 'Pérez')
    const member = await named('Otro', 'Más')
    const c = await court()
    const weeks = [artSlot(18), artSlot(25)]
    const ab = await abonadoWith(c, weeks)
    const w1 = await create(admin, { kind: 'fijo', startsAt: weeks[0]! })
    const [{ fijo_id: fijoId }] = (await adminSql()`
      SELECT fijo_id FROM rival_matchdays WHERE id = ${w1.id}
    `) as unknown as Array<{ fijo_id: string }>
    await q(member, drizzleSql`SELECT * FROM rival_md_join(${w1.code}, 'field')`)
    expect(outcomes(await link(admin, w1.code))).toEqual(['linked'])
    const w2 = await create(member, { kind: 'fijo', fijoId, startsAt: weeks[1]! })
    expect(outcomes(await link(member, w2.code, { inList: false }))).toEqual(['linked'])

    // El rol de la app no tiene ningún permiso sobre la tabla de partidos.
    const [{ priv }] = (await adminSql()`
      SELECT has_table_privilege('turnogol_app', 'rival_matchdays', 'UPDATE') AS priv
    `) as unknown as Array<{ priv: boolean }>
    expect(priv).toBe(false)

    const out = await withTenantContext(tenantId, (tx) =>
      cancelAbonado(tenantId, ab.abonadoId, artDate(weeks[0]!), staffId, tx),
    )
    expect(out.keptDates).toEqual([])

    for (const m of [w1, w2]) {
      expect(await state(m.id)).toEqual({
        booking_id: null,
        booking_linked: true,
        booking_link_source: m === w1 ? 'grid' : 'fijo',
        booking_state: 'lost',
      })
    }
    const left = await adminSql()`SELECT 1 FROM bookings WHERE abonado_id = ${ab.abonadoId}`
    expect(left.length).toBe(0)
    // El partido muestra "turno cancelado" y nadie más se anota.
    const late = await named('Llega', 'Tarde')
    await rejectsRival(
      'rival_booking_lost',
      q(late, drizzleSql`SELECT * FROM rival_md_join(${w1.code}, 'field')`),
    )
  })

  it('borrado de un turno cargado a mano y vinculado, con el rol de la app', async () => {
    const actor = await named('Carla', 'Ponce')
    const starts = artSlot(19)
    const bk = await gridBooking({
      court: await court(),
      startsAt: starts,
      guestName: 'Carla Ponce',
    })
    const m = await create(actor, { startsAt: starts })
    expect(outcomes(await link(actor, m.code))).toEqual(['linked'])

    await withTenantContext(tenantId, (tx) =>
      tx.execute(drizzleSql`DELETE FROM bookings WHERE id = ${bk} AND tenant_id = ${tenantId}`),
    )
    expect(await state(m.id)).toMatchObject({ booking_id: null, booking_state: 'lost' })
  })

  it('el complejo cancela un turno vinculado (UPDATE de estado): "turno cancelado"', async () => {
    const actor = await named('Rocío', 'Lagos')
    const starts = artSlot(20)
    const bk = await gridBooking({
      court: await court(),
      startsAt: starts,
      guestName: 'Rocío Lagos',
    })
    const m = await create(actor, { startsAt: starts })
    expect(outcomes(await link(actor, m.code))).toEqual(['linked'])
    await withTenantContext(tenantId, (tx) =>
      tx.execute(drizzleSql`
        UPDATE bookings SET status = 'canceled_no_refund', canceled_by = 'admin', canceled_at = now()
        WHERE id = ${bk} AND tenant_id = ${tenantId}`),
    )
    expect(await state(m.id)).toMatchObject({ booking_id: bk, booking_state: 'lost' })
    // Con el turno caído se puede vincular otro (sin turno vigente).
    const [info] = await q(actor, drizzleSql`SELECT * FROM rival_md_link_info(${m.code}, true)`)
    expect(info).toMatchObject({ can_link: true })
  })

  it('releaseBlockBooking: un bloqueo nunca se vincula y liberarlo sigue andando', async () => {
    const actor = await named('Bloque', 'Ado')
    const starts = artSlot(21)
    const block = await gridBooking({
      court: await court(),
      startsAt: starts,
      guestName: 'Bloque Ado',
      type: 'block',
    })
    const m = await create(actor, { startsAt: starts })
    expect(outcomes(await link(actor, m.code, { commit: false }))).toEqual(['not_found'])
    await withTenantContext(tenantId, (tx) => releaseBlockBooking(tenantId, block, staffId, tx))
    const left = await adminSql()`SELECT 1 FROM bookings WHERE id = ${block}`
    expect(left.length).toBe(0)
  })

  it('bloqueo cruzado con rival_md_release_player: Postgres corta a uno y el reintento anda', async () => {
    // Dos fechas vinculadas a un turno fijo y una persona anotada en las dos. La baja de cuenta
    // (worker) lockea los partidos en orden de id; `cancelAbonado` los toma por el SET NULL en el
    // orden en que borra las fechas, que depende del plan y de dónde quedaron las filas en disco.
    // Por eso no se adivina: dos sesiones toman los dos partidos, el panel queda esperando el
    // primero de SU orden, y recién ahí el worker toma el segundo. El cruce sale siempre.
    const admin = await named('Nicolás', 'Pérez')
    const leaving = await named('Se', 'Va')
    const c = await court()
    const weeks = [artSlot(22), artSlot(29)]
    const ab = await abonadoWith(c, weeks)
    const w1 = await create(admin, { kind: 'fijo', startsAt: weeks[0]! })
    const [{ fijo_id: fijoId }] = (await adminSql()`
      SELECT fijo_id FROM rival_matchdays WHERE id = ${w1.id}
    `) as unknown as Array<{ fijo_id: string }>
    await q(leaving, drizzleSql`SELECT * FROM rival_md_join(${w1.code}, 'field')`)
    expect(outcomes(await link(admin, w1.code))).toEqual(['linked'])
    const w2 = await create(admin, { kind: 'fijo', fijoId, startsAt: weeks[1]! })
    await q(leaving, drizzleSql`SELECT * FROM rival_md_join(${w2.code}, 'field')`)
    expect(outcomes(await link(admin, w2.code))).toEqual(['linked'])

    const h1 = holdMatchday(w1.id)
    const h2 = holdMatchday(w2.id)
    let startWorker!: (id: string | null) => void
    const workerStart = new Promise<string | null>((res) => (startWorker = res))
    let workerReady!: (pid: number) => void
    const workerLocked = new Promise<number>((res) => (workerReady = res))
    let goWorker!: () => void
    const workerGo = new Promise<void>((res) => (goWorker = res))
    // El worker: toma el partido que el panel pide SEGUNDO y después corre la baja entera, que
    // pide también el otro.
    const worker = asWorker(async (tx) => {
      const id = await workerStart
      if (id === null) return
      const [r] = await tx<Array<{ pid: number }>>`
        SELECT pg_backend_pid() AS pid FROM rival_matchdays WHERE id = ${id} FOR UPDATE
      `
      workerReady(r!.pid)
      await workerGo
      await tx`SELECT rival_md_release_player(${leaving}::uuid)`
    })
    let panel: Promise<unknown> = Promise.resolve()
    let wr: PromiseSettledResult<unknown>
    let pr: PromiseSettledResult<unknown>
    try {
      const pid1 = await h1.pid
      await h2.pid
      panel = withTenantContext(tenantId, (tx) =>
        cancelAbonado(tenantId, ab.abonadoId, artDate(weeks[0]!), staffId, tx),
      )
      const panelPid = await waitForAppLockWait()
      const [{ first }] = await adminSql()<Array<{ first: boolean }>>`
        SELECT ${pid1}::int = ANY (pg_blocking_pids(${panelPid}::int)) AS first
      `
      // `before` = el que el panel pide primero; `after`, el segundo.
      const [before, after] = first ? [w1, w2] : [w2, w1]
      const [holdBefore, holdAfter] = first ? [h1, h2] : [h2, h1]
      await holdAfter.release()
      startWorker(after.id)
      const workerPid = await workerLocked
      await holdBefore.release()
      await waitBlockedBy(panelPid, workerPid)
      // Precondición: el panel ya tiene el primero y espera el segundo (si no, no hay cruce).
      const probe = await caught(
        adminSql().begin(async (tx) => {
          await tx`SELECT 1 FROM rival_matchdays WHERE id = ${before.id} FOR UPDATE NOWAIT`
        }),
      )
      expect(pgCode(probe)).toBe('55P03')
      goWorker()
      ;[wr, pr] = await Promise.allSettled([worker, panel])
    } finally {
      // Si algo falló a mitad de camino, nada queda colgado esperando (ni trabando otros archivos).
      startWorker(null)
      goWorker()
      await h1.release()
      await h2.release()
      await Promise.allSettled([worker, panel])
    }
    const failed = [wr, pr].filter((r) => r.status === 'rejected')
    expect(failed.length).toBe(1)
    expect(pgCode((failed[0] as PromiseRejectedResult).reason)).toBe('40P01')

    // El que perdió reintenta y anda: es lo que hace el encargado (o el próximo tick del worker).
    if (wr.status === 'rejected') {
      await asWorker((tx) => tx`SELECT rival_md_release_player(${leaving}::uuid)`)
    } else {
      await withTenantContext(tenantId, (tx) =>
        cancelAbonado(tenantId, ab.abonadoId, artDate(weeks[0]!), staffId, tx),
      )
    }
    for (const m of [w1, w2]) expect((await state(m.id)).booking_state).toBe('lost')
    const entries = await adminSql()`
      SELECT 1 FROM rival_matchday_entries WHERE player_id = ${leaving}
    `
    expect(entries.length).toBe(0)
  }, 30_000)
})

// ─── 6. Baja de cuenta: un partido que ya empezó no se cancela ────────────

describe('rival_md_release_player con partidos ya jugados', () => {
  it('no cancela el partido del creador que ya empezó ni sube a nadie del banco; el futuro sí se cancela', async () => {
    const creator = await named('Crea', 'Dor')
    const starter = await named('Titu', 'Lar')
    const benched = await named('Su', 'Plente')
    const played = await create(creator, { startsAt: artSlot(23), format: 4 })
    const future = await create(creator, { startsAt: artSlot(24, 20) })
    // Lleno el jugado (8 titulares) y un suplente.
    const extra: string[] = []
    for (let i = 0; i < 6; i++) extra.push(await named(`Ex${i}`, 'Tra'))
    for (const p of [starter, ...extra]) {
      await q(p, drizzleSql`SELECT * FROM rival_md_join(${played.code}, 'field')`)
    }
    await q(benched, drizzleSql`SELECT * FROM rival_md_join(${played.code}, 'field')`)
    // Pasó la hora.
    const past = new Date(Math.floor((Date.now() - 3 * HOUR) / HOUR) * HOUR)
    await adminSql()`UPDATE rival_matchdays SET starts_at = ${past} WHERE id = ${played.id}`

    await asWorker((tx) => tx`SELECT rival_md_release_player(${creator}::uuid)`)

    const rows = (await adminSql()`
      SELECT id, status FROM rival_matchdays WHERE id IN (${played.id}, ${future.id})
    `) as unknown as Array<{ id: string; status: string }>
    const byId = Object.fromEntries(rows.map((r) => [r.id, r.status]))
    expect(byId[played.id]).toBe('open')
    expect(byId[future.id]).toBe('canceled')
    // El creador salió del acta y nadie subió del banco.
    const [b] = (await adminSql()`
      SELECT status FROM rival_matchday_entries WHERE matchday_id = ${played.id} AND player_id = ${benched}
    `) as unknown as Array<{ status: string }>
    expect(b!.status).toBe('bench')
    const gone = await adminSql()`
      SELECT 1 FROM rival_matchday_entries WHERE matchday_id = ${played.id} AND player_id = ${creator}
    `
    expect(gone.length).toBe(0)
  })

  it('en un partido futuro sigue subiendo el banco (control)', async () => {
    const creator = await named('Org', 'Futuro')
    const leaving = await named('Me', 'Voy')
    const benched = await named('Es', 'Pera')
    const m = await create(creator, { startsAt: artSlot(25), format: 4 })
    const extra: string[] = []
    for (let i = 0; i < 6; i++) extra.push(await named(`Fx${i}`, 'Tra'))
    for (const p of [leaving, ...extra]) {
      await q(p, drizzleSql`SELECT * FROM rival_md_join(${m.code}, 'field')`)
    }
    await q(benched, drizzleSql`SELECT * FROM rival_md_join(${m.code}, 'field')`)
    await asWorker((tx) => tx`SELECT rival_md_release_player(${leaving}::uuid)`)
    const [b] = (await adminSql()`
      SELECT status FROM rival_matchday_entries WHERE matchday_id = ${m.id} AND player_id = ${benched}
    `) as unknown as Array<{ status: string }>
    expect(b!.status).toBe('starter')
  })

  it('la baja borra el conteo de búsquedas', async () => {
    const p = await named('Borra', 'Conteo')
    await find(p, { startsAt: artSlot(26), name: 'Nadie' })
    await asWorker((tx) => tx`SELECT rival_md_release_player(${p}::uuid)`)
    const left = await adminSql()`SELECT 1 FROM rival_link_attempts WHERE player_id = ${p}`
    expect(left.length).toBe(0)
  })
})
