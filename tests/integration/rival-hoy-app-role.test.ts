/**
 * RIVAL Fase 1, Sprint 3, entrega 3 — Hoy, el cambio de turno y "Pedí tu cancha" (migr. 137),
 * medido con el ROL REAL de la app. El panel mueve, cancela y borra turnos vinculados como lo hace
 * en producción (mismo rol, contexto de complejo): nada de RIVAL puede frenarlo.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sql as drizzleSql, type SQL } from 'drizzle-orm'
import {
  closeSql,
  getDb,
  getSql,
  getWorkerSql,
  withPlayerContext,
  withTenantContext,
} from '@/shared/db/client'
import {
  ackTurnChange,
  createVenueRequest,
  getHome,
  getTurnChange,
} from '@/modules/rival/hoy.service'
import { listPlayed } from '@/modules/rival/safety.service'
import { rivalErrorCode } from '@/shared/db/pg-errors'
import { adminSql } from '../helpers/admin-db'
import { cleanupAll, createTestPlayer, createTestTenant } from '../helpers/tenant'
import { insertBooking, insertCourt } from '../helpers/factories'

const APP_TEST_PASSWORD = 'turnogol_app_rival_hoy'
const DEFAULT_URL = 'postgres://postgres:postgres@127.0.0.1:54322/postgres'
const TERMS = 'rival-fase1-2026-12-16'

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

async function player(): Promise<string> {
  const id = (await createTestPlayer(adminSql())).id
  await q(id, drizzleSql`SELECT rival_card_accept(${`H${++nickSeq}`}, ${TERMS})`)
  return id
}

let slot = 0

/** Una reserva online confirmada: cada una en otro horario, así no se pisan en la cancha. */
async function booking(playerId: string | null, days = 3, court = courtId): Promise<string> {
  slot++
  const date = new Date(Date.now() + (days + Math.floor(slot / 12)) * 86_400_000)
    .toISOString()
    .slice(0, 10)
  const h = (n: number) => `${String(n).padStart(2, '0')}:00`
  return insertBooking(adminSql(), {
    tenantId,
    courtId: court,
    playerId,
    date,
    timeStart: h(8 + (slot % 12)),
    timeEnd: h(9 + (slot % 12)),
    status: 'confirmed',
  })
}

async function createFor(actor: string, bookingId: string, kind: 'casual' | 'fijo' = 'casual') {
  const [r] = await q(
    actor,
    drizzleSql`SELECT * FROM rival_md_create(
      ${tenantId}::uuid, ${kind}, NULL::uuid, ${bookingId}::uuid, NULL::timestamptz, NULL::integer,
      10, 'field')`,
  )
  return { id: String(r!.matchday_id), code: String(r!.invite_code) }
}

async function createUnlinked(
  actor: string,
  startsAt: Date,
  kind: 'casual' | 'fijo' = 'casual',
  format = 5,
) {
  const [r] = await q(
    actor,
    drizzleSql`SELECT * FROM rival_md_create(
      ${tenantId}::uuid, ${kind}, NULL::uuid, NULL::uuid, ${startsAt.toISOString()}::timestamptz,
      ${format}, ${format * 2}, 'field')`,
  )
  const id = String(r!.matchday_id)
  const [m] = await adminSql()<Array<{ fijo_id: string | null }>>`
    SELECT fijo_id FROM rival_matchdays WHERE id = ${id}`
  return { id, code: String(r!.invite_code), fijoId: m!.fijo_id }
}

const join = (actor: string, code: string) =>
  q(actor, drizzleSql`SELECT * FROM rival_md_join(${code}, 'field')`)

function at(hours: number): Date {
  const d = new Date(Date.now() + hours * 3_600_000)
  d.setUTCSeconds(0, 0)
  return d
}

async function seen(matchdayId: string) {
  const [r] = await adminSql()<
    Array<{ seen_starts_at: Date | null; seen_court_id: string | null; booking_id: string | null }>
  >`SELECT seen_starts_at, seen_court_id, booking_id FROM rival_matchdays WHERE id = ${matchdayId}`
  return r!
}

/** El panel: rol de la app con contexto de complejo, como `withTenant`. */
const panel = (statement: SQL) =>
  withTenantContext(tenantId, async (tx) => (await tx.execute(statement)) as unknown as Row[])

const move = (bookingId: string, hours: number, court = courtId) =>
  panel(drizzleSql`UPDATE bookings SET court_id = ${court},
    starts_at = starts_at + make_interval(hours => ${hours}),
    ends_at = ends_at + make_interval(hours => ${hours})
    WHERE id = ${bookingId} RETURNING id`)

async function change(actor: string | null, code: string) {
  const [r] = await q(actor, drizzleSql`SELECT * FROM rival_md_change(${code})`)
  return r
}

async function ack(actor: string, code: string, startsAt: unknown, court: unknown) {
  const [r] = await q(
    actor,
    drizzleSql`SELECT rival_md_ack_change(${code}, ${new Date(String(startsAt)).toISOString()}::timestamptz,
      ${String(court)}::uuid) AS ok`,
  )
  return r!.ok
}

describe('lo que el grupo vio del turno', () => {
  it('se guarda al vincular, y queda vacío sin turno', async () => {
    const org = await player()
    const b = await booking(org)
    const m = await createFor(org, b)
    const s = await seen(m.id)
    expect(s.seen_court_id).toBe(courtId)
    expect(s.seen_starts_at).not.toBeNull()
    const free = await createUnlinked(org, at(30))
    expect((await seen(free.id)).seen_starts_at).toBeNull()
  })

  it('el panel mueve dos veces: se ve lo último; "Ya avisé" solo da por visto lo que se veía', async () => {
    const org = await player()
    const mate = await player()
    const b = await booking(org, 6)
    const m = await createFor(org, b)
    await join(mate, m.code)
    expect(await change(org, m.code)).toBeUndefined()

    expect(await move(b, 24 * 10)).toHaveLength(1)
    const first = await change(mate, m.code)
    expect(first).toMatchObject({ kind: 'moved', court_id: courtId, format_changed: false })
    // Sin sesión no hay aviso.
    expect(await change(null, m.code)).toBeUndefined()

    await move(b, 1)
    // Volvió a cambiar con la pantalla abierta: lo viejo no apaga nada.
    expect(await ack(org, m.code, first!.starts_at, first!.court_id)).toBe(false)
    const second = await change(org, m.code)
    expect(second!.starts_at).not.toEqual(first!.starts_at)

    // Solo quien gestiona.
    await rejectsRival(
      'rival_forbidden_transition',
      ack(mate, m.code, second!.starts_at, second!.court_id),
    )
    expect(await ack(org, m.code, second!.starts_at, second!.court_id)).toBe(true)
    expect(await change(mate, m.code)).toBeUndefined()
    // Si lo vuelve a mover, vuelve a aparecer.
    await move(b, 1)
    expect(await change(mate, m.code)).toMatchObject({ kind: 'moved' })
  })

  it('cambio de cancha a otro formato: el aviso lo dice', async () => {
    const su = adminSql()
    const seven = await insertCourt(su, tenantId)
    await su`UPDATE courts SET format = 7, capacity = 14, name = 'Cancha 7' WHERE id = ${seven}`
    const org = await player()
    const b = await booking(org, 20)
    const m = await createFor(org, b)
    await move(b, 0, seven)
    expect(await change(org, m.code)).toMatchObject({
      kind: 'moved',
      court_name: 'Cancha 7',
      format: 7,
      format_changed: true,
    })
  })

  it('el panel cancela: aviso de cancelado, y dice si lo canceló el jugador', async () => {
    const org = await player()
    const b = await booking(org, 25)
    const m = await createFor(org, b)
    await panel(drizzleSql`UPDATE bookings SET status = 'canceled_no_refund', canceled_by = 'admin',
      canceled_at = now() WHERE id = ${b} RETURNING id`)
    expect(await change(org, m.code)).toMatchObject({
      kind: 'canceled',
      canceled_by_player: false,
    })

    const mine = await booking(org, 26)
    const own = await createFor(org, mine)
    await adminSql()`UPDATE bookings SET status = 'canceled_no_refund', canceled_by = 'player',
      canceled_at = now() WHERE id = ${mine}`
    expect(await change(org, own.code)).toMatchObject({ canceled_by_player: true })
  })

  it('el panel borra el turno vinculado: sale bien y el partido queda como cancelado', async () => {
    const org = await player()
    const b = await booking(org, 28)
    const m = await createFor(org, b)
    const before = await seen(m.id)
    expect(await panel(drizzleSql`DELETE FROM bookings WHERE id = ${b} RETURNING id`)).toHaveLength(
      1,
    )
    // El SET NULL no ejecuta el trigger: lo visto queda como estaba.
    expect(await seen(m.id)).toEqual({ ...before, booking_id: null })
    expect(await change(org, m.code)).toMatchObject({ kind: 'canceled' })
  })

  it('lo mueven y después lo cancelan: el aviso no se pierde aunque la hora original ya pasó', async () => {
    const org = await player()
    const b = await booking(org, 34)
    const m = await createFor(org, b)
    // La hora con la que se armó ya pasó; el complejo lo había pasado para más adelante.
    await adminSql()`UPDATE rival_matchdays SET starts_at = now() - interval '1 day',
      seen_starts_at = now() - interval '1 day' WHERE id = ${m.id}`
    await panel(drizzleSql`UPDATE bookings SET status = 'canceled_no_refund', canceled_by = 'admin',
      canceled_at = now() WHERE id = ${b} RETURNING id`)
    expect(await change(org, m.code)).toMatchObject({ kind: 'canceled' })
    expect((await ofKind(org, 'match'))[0]).toMatchObject({
      code: m.code,
      booking_state: 'lost',
    })
  })

  it('Fijo sin turno: armar la misma fecha crea otro partido y cierra el perdido', async () => {
    const org = await player()
    const b = await booking(org, 36)
    const lost = await createFor(org, b, 'fijo')
    await panel(drizzleSql`UPDATE bookings SET status = 'canceled_no_refund', canceled_by = 'admin',
      canceled_at = now() WHERE id = ${b} RETURNING id`)
    const [row] = await adminSql()<Array<{ fijo_id: string; starts_at: Date }>>`
      SELECT fijo_id, starts_at FROM rival_matchdays WHERE id = ${lost.id}`
    const [next] = await q(
      org,
      drizzleSql`SELECT * FROM rival_md_create(
        ${tenantId}::uuid, 'fijo', ${row!.fijo_id}::uuid, NULL::uuid,
        ${row!.starts_at.toISOString()}::timestamptz, 5, 10, 'field')`,
    )
    expect(next).toMatchObject({ created: true })
    expect(next!.invite_code).not.toBe(lost.code)
    const [old] = await adminSql()<Array<{ status: string }>>`
      SELECT status FROM rival_matchdays WHERE id = ${lost.id}`
    expect(old!.status).toBe('canceled')
  })

  it('mis partidos jugados: solo los que ya empezaron y en los que estuve', async () => {
    const org = await player()
    const m = await createFor(org, await booking(org, 40))
    expect(await listPlayed(org)).toEqual([])
    await adminSql()`UPDATE bookings SET starts_at = now() - interval '3 hours',
      ends_at = now() - interval '2 hours'
      WHERE id = (SELECT booking_id FROM rival_matchdays WHERE id = ${m.id})`
    expect((await listPlayed(org)).map((p) => p.code)).toEqual([m.code])
    expect(await listPlayed(await player())).toEqual([])
  })

  it('pasada la hora no hay aviso', async () => {
    const org = await player()
    const b = await booking(org, 33)
    const m = await createFor(org, b)
    await adminSql()`UPDATE bookings SET starts_at = now() - interval '1 hour',
      ends_at = now() WHERE id = ${b}`
    expect(await change(org, m.code)).toBeUndefined()
  })
})

/** El lunes (00:00 ART) de dentro de `weeks` semanas, más `day` días y `hour` horas. */
function inWeek(weeks: number, day: number, hour: number): Date {
  const art = new Date(Date.now() - 3 * 3_600_000)
  const monday = art.getUTCDate() - ((art.getUTCDay() + 6) % 7)
  return new Date(
    Date.UTC(art.getUTCFullYear(), art.getUTCMonth(), monday + weeks * 7 + day, hour + 3),
  )
}

describe('armar en otro horario en un Fijo', () => {
  /** Una fecha de un Fijo en `at` a la que el complejo le canceló el turno. */
  async function lostDate(
    org: string,
    at: Date,
    fijoId: string | null = null,
    movedTo?: Date,
    movedCourt?: string,
  ) {
    const b = await booking(org, 45)
    await adminSql()`UPDATE bookings SET starts_at = ${at},
      ends_at = ${new Date(at.getTime() + 3_600_000)} WHERE id = ${b}`
    const [r] = await q(
      org,
      drizzleSql`SELECT * FROM rival_md_create(
        ${tenantId}::uuid, 'fijo', ${fijoId}::uuid, ${b}::uuid, ${at.toISOString()}::timestamptz,
        5, 10, 'field')`,
    )
    if (movedTo) {
      await adminSql()`UPDATE bookings SET starts_at = ${movedTo},
        ends_at = ${new Date(movedTo.getTime() + 3_600_000)},
        court_id = COALESCE(${movedCourt ?? null}::uuid, court_id) WHERE id = ${b}`
    }
    await panel(drizzleSql`UPDATE bookings SET status = 'canceled_no_refund', canceled_by = 'admin',
      canceled_at = now() WHERE id = ${b} RETURNING id`)
    const [m] = await adminSql()<Array<{ fijo_id: string }>>`
      SELECT fijo_id FROM rival_matchdays WHERE id = ${String(r!.matchday_id)}`
    return { id: String(r!.matchday_id), code: String(r!.invite_code), fijoId: m!.fijo_id }
  }

  const arm = async (actor: string, fijoId: string, at: Date) => {
    const [r] = await q(
      actor,
      drizzleSql`SELECT * FROM rival_md_create(
        ${tenantId}::uuid, 'fijo', ${fijoId}::uuid, NULL::uuid, ${at.toISOString()}::timestamptz,
        5, 10, 'field')`,
    )
    return r!
  }

  const statusOf = async (id: string) =>
    (
      await adminSql()<Array<{ status: string }>>`
      SELECT status FROM rival_matchdays WHERE id = ${id}`
    )[0]!.status

  const slotOf = async (fijoId: string) =>
    (
      await adminSql()<Array<{ weekday: number; local_time: string }>>`
      SELECT weekday, local_time::text FROM rival_fijos WHERE id = ${fijoId}`
    )[0]!

  it.each([
    ['otra hora el mismo día', 1, 22],
    ['otro día de la semana', 3, 20],
    ['el domingo de esa semana', 6, 23],
  ])('%s: cierra la perdida y el grupo conserva su horario', async (_, day, hour) => {
    const org = await player()
    const lost = await lostDate(org, inWeek(2, 1, 21))
    const before = await slotOf(lost.fijoId)
    expect(await arm(org, lost.fijoId, inWeek(2, day, hour))).toMatchObject({ created: true })
    expect(await statusOf(lost.id)).toBe('canceled')
    expect(await slotOf(lost.fijoId)).toEqual(before)
  })

  it('no toca la fecha perdida de la semana que viene', async () => {
    const org = await player()
    const lost = await lostDate(org, inWeek(2, 1, 21))
    const next = await lostDate(org, inWeek(3, 1, 21), lost.fijoId)
    await arm(org, lost.fijoId, inWeek(2, 4, 20))
    expect(await statusOf(lost.id)).toBe('canceled')
    expect(await statusOf(next.id)).toBe('open')
  })

  it('pasado a otra semana y cancelado: armar el horario de siempre no devuelve ese', async () => {
    const org = await player()
    const at = inWeek(2, 1, 21)
    const lost = await lostDate(org, at, null, inWeek(3, 2, 21))
    expect(await arm(org, lost.fijoId, at)).toMatchObject({ created: true })
    expect(await statusOf(lost.id)).toBe('canceled')
  })

  it('una fecha sin turno que ya tiene resultado no se cierra', async () => {
    const org = await player()
    const lost = await lostDate(org, inWeek(2, 1, 21))
    await adminSql()`INSERT INTO rival_matchday_results
      (matchday_id, white_score, bib_score, split, saved_by) VALUES (${lost.id}, 3, 2, false, ${org})`
    await arm(org, lost.fijoId, inWeek(2, 3, 20))
    expect(await statusOf(lost.id)).toBe('open')
  })

  /** El lunes de la semana de `d`, en hora argentina. */
  const weekOf = (d: Date) => {
    const art = new Date(d.getTime() - 3 * 3_600_000)
    return art.getUTCDate() - ((art.getUTCDay() + 6) % 7)
  }
  const played = new Date(Date.now() - 2 * 60_000)
  const soon = new Date(Date.now() + 20 * 60_000)

  // Sin lugar para las dos en la misma semana justo al filo del lunes.
  it.skipIf(weekOf(played) !== weekOf(soon))(
    'una fecha sin turno que ya pasó no se cierra',
    async () => {
      const org = await player()
      // El turno se adelantó a hace un rato y después se cayó.
      // En otra cancha: cerca de "ahora" las demás pruebas ya ocupan la de siempre.
      const other = await insertCourt(adminSql(), tenantId)
      const lost = await lostDate(org, inWeek(2, 1, 21), null, played, other)
      await arm(org, lost.fijoId, soon)
      expect(await statusOf(lost.id)).toBe('open')
    },
  )

  it('dos admins a la vez: un solo partido nuevo y la perdida cerrada', async () => {
    const org = await player()
    const mate = await player()
    const lost = await lostDate(org, inWeek(2, 1, 21))
    await adminSql()`INSERT INTO rival_fijo_members (fijo_id, player_id, role)
      VALUES (${lost.fijoId}, ${mate}, 'admin')`
    const at = inWeek(2, 2, 22)
    const [a, b] = await Promise.all([arm(org, lost.fijoId, at), arm(mate, lost.fijoId, at)])
    expect(a.invite_code).toBe(b.invite_code)
    expect([a.created, b.created].filter(Boolean)).toHaveLength(1)
    expect(await statusOf(lost.id)).toBe('canceled')
  })

  it('quien no es del grupo no puede, y la fecha queda como estaba', async () => {
    const org = await player()
    const lost = await lostDate(org, inWeek(2, 1, 21))
    await rejectsRival('rival_fijo_forbidden', arm(await player(), lost.fijoId, inWeek(2, 2, 22)))
    expect(await statusOf(lost.id)).toBe('open')
  })
})

const home = async (actor: string) => q(actor, drizzleSql`SELECT * FROM rival_home()`)
const ofKind = async (actor: string, kind: string) =>
  (await home(actor)).filter((r) => r.kind === kind)

describe('rival_home', () => {
  it('sin nada, vuelve vacío; sin sesión, rechaza', async () => {
    expect(await home(await player())).toEqual([])
    await rejectsRival('rival_no_session', q(null, drizzleSql`SELECT * FROM rival_home()`))
  })

  it('reserva sin partido; al armarlo pasa a ser mi partido y deja de ofrecerse', async () => {
    const org = await player()
    const b = await booking(org, 2)
    expect((await ofKind(org, 'booking'))[0]).toMatchObject({ booking_id: b })
    const m = await createFor(org, b)
    expect(await ofKind(org, 'booking')).toEqual([])
    expect(await ofKind(org, 'match')).toEqual([
      expect.objectContaining({ code: m.code, my_status: 'starter', moved: false }),
    ])
    await move(b, 1)
    expect((await ofKind(org, 'match'))[0]).toMatchObject({ moved: true })
  })

  it('no ofrece una reserva más lejana de lo que Armar acepta', async () => {
    const org = await player()
    await booking(org, 9)
    expect(await ofKind(org, 'booking')).toEqual([])
  })

  it('los partidos, del más cercano al más lejano, y solo los míos o de mis Fijos', async () => {
    const org = await player()
    const other = await player()
    const later = await createUnlinked(org, at(100))
    const sooner = await createUnlinked(org, at(50))
    await createUnlinked(other, at(20))
    expect((await ofKind(org, 'match')).map((r) => r.code)).toEqual([sooner.code, later.code])

    // Un miembro del Fijo ve la fecha aunque no haya tocado "Voy".
    const first = await createUnlinked(org, at(70), 'fijo')
    await join(other, first.code)
    await adminSql()`DELETE FROM rival_matchday_entries
      WHERE matchday_id = ${first.id} AND player_id = ${other}`
    expect((await ofKind(other, 'match')).find((r) => r.code === first.code)).toMatchObject({
      my_status: null,
    })
  })

  it('Fijo: con fecha armada no pide armar; sin ella, sí, con mi puesto', async () => {
    const org = await player()
    const m = await createUnlinked(org, at(24), 'fijo')
    expect((await ofKind(org, 'fijo'))[0]).toMatchObject({
      fijo_id: m.fijoId,
      starts_at: null,
      table_rank: 1,
      table_points: 0,
      table_dates: 0,
    })
    await adminSql()`UPDATE rival_matchdays SET starts_at = now() - interval '3 days' WHERE id = ${m.id}`
    const [f] = await ofKind(org, 'fijo')
    expect(f!.starts_at).not.toBeNull()
    expect(new Date(String(f!.starts_at)).getTime()).toBeGreaterThan(Date.now())
  })

  it('una fecha cancelada por el grupo no vuelve a pedir que la armen', async () => {
    const org = await player()
    const m = await createUnlinked(org, at(36), 'fijo')
    await q(org, drizzleSql`SELECT rival_md_cancel(${m.code})`)
    expect((await ofKind(org, 'fijo'))[0]).toMatchObject({ starts_at: null })
  })

  it('en juego sigue en Hoy como "playing", hasta que se puede cargar el resultado', async () => {
    const org = await player()
    const m = await createUnlinked(org, at(30))
    const start = (ago: string) =>
      adminSql()`UPDATE rival_matchdays SET starts_at = now() - ${ago}::interval WHERE id = ${m.id}`
    await start('10 minutes')
    expect(await ofKind(org, 'match')).toEqual([])
    expect(await ofKind(org, 'playing')).toEqual([expect.objectContaining({ code: m.code })])
    expect(await ofKind(org, 'result')).toEqual([])
    await start('61 minutes')
    expect(await ofKind(org, 'playing')).toEqual([])
    expect(await ofKind(org, 'result')).toEqual([expect.objectContaining({ code: m.code })])
  })

  it('cancelado por otro: lo ve quien estaba anotado, hasta la hora; quien canceló, no', async () => {
    const org = await player()
    const other = await player()
    const m = await createUnlinked(org, at(40))
    await join(other, m.code)
    await q(org, drizzleSql`SELECT rival_md_cancel(${m.code})`)
    expect(await ofKind(org, 'canceled')).toEqual([])
    expect(await ofKind(await player(), 'canceled')).toEqual([])
    expect(await ofKind(other, 'match')).toEqual([])
    expect(await ofKind(other, 'canceled')).toEqual([
      expect.objectContaining({ code: m.code, my_status: 'starter' }),
    ])
    await adminSql()`UPDATE rival_matchdays SET starts_at = now() - interval '1 minute'
      WHERE id = ${m.id}`
    expect(await ofKind(other, 'canceled')).toEqual([])
  })

  it('cancelado y vuelto a armar en el mismo horario: solo se ve el nuevo', async () => {
    const org = await player()
    const other = await player()
    const when = at(44)
    const old = await createUnlinked(org, when)
    await join(other, old.code)
    await q(org, drizzleSql`SELECT rival_md_cancel(${old.code})`)
    expect(await ofKind(other, 'canceled')).toHaveLength(1)
    const next = await createUnlinked(org, when)
    await join(other, next.code)
    expect(await ofKind(other, 'canceled')).toEqual([])
    expect((await ofKind(other, 'match')).map((r) => r.code)).toEqual([next.code])
  })

  it('resultado por cargar: solo quien puede, dentro de los 7 días', async () => {
    const org = await player()
    const mate = await player()
    const m = await createUnlinked(org, at(40))
    await join(mate, m.code)
    await adminSql()`UPDATE rival_matchdays SET starts_at = now() - interval '2 days' WHERE id = ${m.id}`
    expect((await ofKind(org, 'result')).map((r) => r.code)).toEqual([m.code])
    expect(await ofKind(mate, 'result')).toEqual([])
    await adminSql()`UPDATE rival_matchdays SET starts_at = now() - interval '8 days' WHERE id = ${m.id}`
    expect(await ofKind(org, 'result')).toEqual([])
    // En juego todavía no (sin turno, termina a la hora + 60 min; migr. 143).
    await adminSql()`UPDATE rival_matchdays SET starts_at = now() - interval '30 minutes' WHERE id = ${m.id}`
    expect(await ofKind(org, 'result')).toEqual([])
    await adminSql()`UPDATE rival_matchdays SET starts_at = now() - interval '61 minutes' WHERE id = ${m.id}`
    expect((await ofKind(org, 'result')).map((r) => r.code)).toEqual([m.code])
  })
})

const request = async (actor: string | null, venue = 'La Redonda', instagram = '@laredonda') => {
  const [r] = await q(
    actor,
    drizzleSql`SELECT rival_venue_request(${venue}, 'Luján', ${instagram}, 'weekly') AS id`,
  )
  return r!.id as string | null
}

describe('Pedí tu cancha', () => {
  it('3 por día argentino y cuenta; el de ayer no cuenta', async () => {
    const p = await player()
    for (let i = 0; i < 3; i++) expect(await request(p)).not.toBeNull()
    expect(await request(p)).toBeNull()
    expect(await request(await player())).not.toBeNull()
    await adminSql()`UPDATE rival_venue_requests SET created_at = created_at - interval '1 day'
      WHERE player_id = ${p}`
    expect(await request(p)).not.toBeNull()
  })

  it('cuatro a la vez no pasan el tope', async () => {
    const p = await player()
    const ids = await Promise.all([request(p), request(p), request(p), request(p)])
    expect(ids.filter((id) => id !== null)).toHaveLength(3)
  })

  it('guarda el usuario de Instagram sin @ y sin nada de la persona', async () => {
    const p = await player()
    const id = await request(p, '  La Canchita  ')
    const [row] = await adminSql()`SELECT venue_name, instagram FROM rival_venue_requests
      WHERE id = ${id}`
    expect(row).toEqual({ venue_name: 'La Canchita', instagram: 'laredonda' })
  })

  it('pide carta y datos válidos', async () => {
    const without = (await createTestPlayer(adminSql())).id
    await rejectsRival('rival_welcome_required', request(without))
    await rejectsRival('rival_no_session', request(null))
    const p = await player()
    await rejectsRival('rival_invalid_input', request(p, 'x'))
    await rejectsRival('rival_invalid_input', request(p, 'La Redonda', 'con espacio'))
  })

  it('la app no toca la tabla; el worker la lee y la borra, y la baja anula la cuenta', async () => {
    const p = await player()
    const id = await request(p)
    await rejectsPermission(q(p, drizzleSql`SELECT * FROM rival_venue_requests`))
    await rejectsPermission(q(p, drizzleSql`SELECT rival_md_mark_seen()`))
    const su = adminSql()
    await su.begin(async (tx) => {
      await tx`SET LOCAL ROLE turnogol_worker`
      expect(await tx`SELECT id FROM rival_venue_requests WHERE id = ${id}`).toHaveLength(1)
      await tx`SELECT rival_md_release_player(${p}::uuid)`
    })
    const [row] = await su`SELECT player_id FROM rival_venue_requests WHERE id = ${id}`
    expect(row).toEqual({ player_id: null })
    await su.begin(async (tx) => {
      await tx`SET LOCAL ROLE turnogol_worker`
      await tx`DELETE FROM rival_venue_requests WHERE id = ${id}`
    })
  })
})

describe('hoy.service (lo que ve la pantalla)', () => {
  it('arma Hoy, el aviso y "Ya avisé" con los tipos de la pantalla', async () => {
    const org = await player()
    const b = await booking(org, 2)
    const m = await createFor(org, b)
    await createUnlinked(org, at(90), 'fijo')
    await booking(org, 3)

    const before = await getHome(org)
    expect(before.matches[0]).toMatchObject({ myStatus: 'starter', format: expect.any(Number) })
    expect(before.matches.map((x) => x.startsAt)).toEqual(
      before.matches.map(() => expect.any(Date)),
    )
    expect(before.booking?.startsAt).toBeInstanceOf(Date)
    expect(before.fijos[0]).toMatchObject({ rank: 1, unarmedAt: null })

    await move(b, 2)
    const moved = await getTurnChange(org, m.code)
    if (moved?.kind !== 'moved') throw new Error('faltó el aviso')
    expect(moved.startsAt.getTime() - moved.seenStartsAt.getTime()).toBe(2 * 3_600_000)
    expect(await ackTurnChange(org, m.code, moved.startsAt, moved.courtId)).toBe(true)
    expect(await getTurnChange(org, m.code)).toBeNull()
  })

  it('el pedido de cancha devuelve el id y después el tope', async () => {
    const p = await player()
    const input = { venueName: 'La Redonda', city: 'Luján', instagram: '', frequency: 'weekly' }
    const send = () => createVenueRequest(p, { ...input, frequency: 'weekly' })
    for (let i = 0; i < 3; i++) expect(await send()).toEqual(expect.any(String))
    expect(await send()).toBeNull()
  })
})
