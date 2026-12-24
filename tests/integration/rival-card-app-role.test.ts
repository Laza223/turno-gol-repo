/**
 * RIVAL Fase 1, Sprint 4, entrega 1 — Tu Carta (migr. 144), con el ROL REAL de la app
 * (`turnogol_app`, sin BYPASSRLS). La Carta la lee solo su dueño y se calcula al leer. Mismo arnés
 * que `rival-fijos-app-role.test.ts`. Cada rechazo lleva su control.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sql as drizzleSql, type SQL } from 'drizzle-orm'
import { closeSql, getDb, getSql, getWorkerSql, withPlayerContext } from '@/shared/db/client'
import { rivalErrorCode } from '@/shared/db/pg-errors'
import { adminSql } from '../helpers/admin-db'
import { cleanupAll, createTestPlayer, createTestTenant } from '../helpers/tenant'
import { insertCourt } from '../helpers/factories'
import {
  editCard,
  getMyCard,
  markCardSeen,
  pinBadges,
  setCardFace,
  syncCardAwards,
} from '@/modules/rival/card.service'
import { acceptRivalCard } from '@/modules/rival/matchday.service'
import { getSearchApplicants } from '@/modules/rival/search.service'
import { RivalError } from '@/modules/rival/rival.errors'

const APP_TEST_PASSWORD = 'turnogol_app_rival_carta'
const DEFAULT_URL = 'postgres://postgres:postgres@127.0.0.1:54322/postgres'
const TERMS = 'rival-fase1-2026-12-22'
/** La que dice que los marcos y los logros se guardan (migr. 147). */
const AWARD_TERMS = 'rival-fase1-2026-12-26'
/** Una versión de las reglas anterior a la que cuenta los partidos del postulado. */
const OLD_TERMS = 'rival-fase1-2026-12-20'
const HOUR = 3_600_000
const DAY = 24 * HOUR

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
  const got = e instanceof RivalError ? e.code : rivalErrorCode(e)
  expect(got, `error recibido: ${String((e as Error).message).slice(0, 200)}`).toBe(code)
}

async function rejectsPermission(p: Promise<unknown>): Promise<void> {
  const e = (await caught(p)) as { code?: string; cause?: { code?: string } }
  expect(e.code ?? e.cause?.code).toBe('42501')
}

let seq = 0

async function player(terms = TERMS, nickname = `T${++seq}`): Promise<string> {
  const id = (await createTestPlayer(adminSql())).id
  await q(id, drizzleSql`SELECT rival_card_accept(${nickname}, ${terms})`)
  return id
}

const ART = 'America/Argentina/Buenos_Aires'
/** El día argentino de un instante, `YYYY-MM-DD`. */
const artDay = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: ART })
const addDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10)
/** El lunes de la semana de ese día. */
function mondayOf(day: string): string {
  const dow = new Date(`${day}T12:00:00Z`).getUTCDay()
  return addDays(day, -((dow + 6) % 7))
}
const thisMonday = () => mondayOf(artDay(new Date()))

type Booking = { startsAt: Date; day?: string; status?: string }

/** El turno, en una cancha propia. `day` es el día operativo (puede no ser el del calendario). */
async function booking(o: Booking): Promise<string> {
  const su = adminSql()
  const court = await insertCourt(su, tenantId)
  const [b] = await su<{ id: string }[]>`
    INSERT INTO bookings (tenant_id, court_id, guest_name, type, status, date, time_start, time_end,
      starts_at, ends_at, price_snapshot, deposit_amount, deposit_status)
    VALUES (${tenantId}, ${court}, 'Turno de prueba', 'spontaneous'::booking_type,
      ${o.status ?? 'confirmed'}::booking_status, ${o.day ?? artDay(o.startsAt)}, '20:00', '21:00',
      ${o.startsAt}, ${new Date(o.startsAt.getTime() + HOUR)}, 800000, 0, 'not_required')
    RETURNING id`
  return b!.id
}

type Side = 'white' | 'bib'
type Seat = {
  id: string
  side?: Side
  status?: 'starter' | 'bench'
  figura?: boolean
  /** Lugar de invitado que reclamó con su cuenta. */
  claimed?: boolean
}
type Game = Partial<Booking> & {
  seats: Seat[]
  /** `[sin pechera, con pechera]` o, de club, `[local, visitante]`. */
  score?: [number, number]
  split?: boolean
  unlinked?: boolean
  matchStatus?: 'open' | 'canceled'
  fijoId?: string
  clubs?: { home: string; away: string; status: 'pending' | 'confirmed' | 'no_agreement' }
}

const newCode = () =>
  Array.from(
    { length: 12 },
    () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 31)],
  ).join('')

/** Siembra un partido ya jugado (como superusuario: la base no deja armar en el pasado). */
async function game(o: Game): Promise<{ id: string; bookingId: string | null }> {
  const su = adminSql()
  const startsAt = o.startsAt ?? new Date(Date.now() - 5 * DAY)
  const bookingId = o.unlinked ? null : await booking({ ...o, startsAt })
  const starters = o.seats.filter((s) => s.status !== 'bench').length
  const kind = o.clubs ? 'club' : o.fijoId ? 'fijo' : 'casual'
  const [m] = await su<{ id: string }[]>`
    INSERT INTO rival_matchdays (invite_code, tenant_id, creator_player_id, kind, fijo_id, booking_id,
      booking_linked, starts_at, format, max_starters, starters_count, entry_seq, status, canceled_at)
    VALUES (${newCode()}, ${tenantId}, ${o.seats[0]!.id}, ${kind}, ${o.fijoId ?? null}, ${bookingId},
      ${bookingId !== null}, ${startsAt}, 7, 14, ${starters}, ${o.seats.length},
      ${o.matchStatus ?? 'open'}, ${o.matchStatus === 'canceled' ? new Date() : null})
    RETURNING id`
  const id = m!.id
  if (o.clubs) {
    await su`INSERT INTO rival_club_matches (matchday_id, home_club_id, away_club_id, rival_token, accepted_at)
      VALUES (${id}, ${o.clubs.home}, ${o.clubs.away}, ${'A'.repeat(32)}, now())`
  }
  const split = o.split ?? true
  let figura: string | null = null
  let n = 0
  for (const s of o.seats) {
    const club = o.clubs ? (s.side === 'bib' ? o.clubs.away : o.clubs.home) : null
    const team = !o.clubs && o.score && split && s.status !== 'bench' ? (s.side ?? 'white') : null
    const [e] = await su<{ id: string }[]>`
      INSERT INTO rival_matchday_entries (matchday_id, origin, player_id, added_by_player_id,
        guest_relation, claimed_at, role, status, queue_seq, team, club_id)
      VALUES (${id}, ${s.claimed ? 'guest' : 'self'}, ${s.id}, ${s.claimed ? o.seats[0]!.id : null},
        ${s.claimed ? 'friend' : null}, ${s.claimed ? new Date() : null}, 'field',
        ${s.status ?? 'starter'}, ${++n}, ${team}, ${club})
      RETURNING id`
    if (s.figura) figura = e!.id
  }
  if (o.score && o.clubs) {
    await su`INSERT INTO rival_club_results (matchday_id, home_score, away_score, proposed_by_club,
        status, confirmed_at, figura_entry_id)
      VALUES (${id}, ${o.score[0]}, ${o.score[1]}, ${o.clubs.home}, ${o.clubs.status},
        ${o.clubs.status === 'confirmed' ? new Date() : null}, ${figura})`
  } else if (o.score) {
    await su`INSERT INTO rival_matchday_results (matchday_id, white_score, bib_score, split, figura_entry_id)
      VALUES (${id}, ${o.score[0]}, ${o.score[1]}, ${split}, ${figura})`
  }
  return { id, bookingId }
}

async function totals(p: string) {
  const c = await getMyCard(p)
  return { played: c!.played, wins: c!.wins, figuras: c!.figuras, weeks: c!.weeks }
}
const ZERO = { played: 0, wins: 0, figuras: 0, weeks: 0 }

let clubSeq = 0
/** Un club con su capitán y, si se pide, oficial. */
async function club(captain: string, o: { official?: boolean; number?: number } = {}) {
  const su = adminSql()
  const n = ++clubSeq
  const [c] = await su<{ id: string }[]>`
    INSERT INTO rival_clubs (name, name_key, initials, shield, pattern, color_a, color_b,
      invite_token, activated_at)
    VALUES (${`Club Carta ${n}`}, ${`clubcarta${n}`}, 'CC', 'swiss', 'sash', 'blue', 'yellow',
      ${`${'ABCDEFGHJK'[n % 10]}${'B'.repeat(20)}${String(n).padStart(11, '2').replace(/[01]/g, '9')}`},
      ${(o.official ?? true) ? new Date() : null})
    RETURNING id`
  await su`INSERT INTO rival_club_members (club_id, player_id, role, number)
    VALUES (${c!.id}, ${captain}, 'captain', ${o.number ?? 10})`
  return c!.id
}

async function fijoOf(admin: string, members: string[]): Promise<string> {
  const su = adminSql()
  const [f] = await su<{ id: string }[]>`
    INSERT INTO rival_fijos (tenant_id, created_by_player_id, name, weekday, local_time)
    VALUES (${tenantId}, ${admin}, 'Martes 20:00', 2, '20:00') RETURNING id`
  for (const [i, p] of [admin, ...members].entries()) {
    await su`INSERT INTO rival_fijo_members (fijo_id, player_id, role)
      VALUES (${f!.id}, ${p}, ${i === 0 ? 'admin' : 'member'})`
  }
  return f!.id
}

// ─── Permisos ────────────────────────────────────────────────────────────

describe('la Carta es solo de su dueño', () => {
  it('las que reciben el jugador no se pueden llamar desde la app', async () => {
    const [me, other] = [await player(), await player()]
    await game({ seats: [{ id: other }], score: [1, 0] })
    await rejectsPermission(q(me, drizzleSql`SELECT * FROM rival_card_counted(${other}::uuid)`))
    await rejectsPermission(q(me, drizzleSql`SELECT * FROM rival_card_totals(${other}::uuid)`))
    // Control: el dueño la ve, con su partido; el otro ve la suya, vacía.
    expect((await getMyCard(other))!.played).toBe(1)
    expect((await getMyCard(me))!.played).toBe(0)
  })

  it('ninguna función de la Carta que pueda llamar la app recibe un uuid', async () => {
    const rows = await adminSql()<
      Array<{ name: string; args: string; app: boolean; worker: boolean }>
    >`
      SELECT p.proname AS name, pg_get_function_identity_arguments(p.oid) AS args,
        has_function_privilege('turnogol_app', p.oid, 'EXECUTE') AS app,
        has_function_privilege('turnogol_worker', p.oid, 'EXECUTE') AS worker
      FROM pg_proc p WHERE p.proname LIKE 'rival\\_card\\_%' ORDER BY 1`
    const app = rows.filter((r) => r.app)
    expect(app.map((r) => r.name)).toEqual(
      expect.arrayContaining(['rival_card_me', 'rival_card_edit', 'rival_card_mine']),
    )
    expect(app.filter((r) => r.args.includes('uuid'))).toEqual([])
    expect(rows.find((r) => r.name === 'rival_card_totals')).toMatchObject({
      app: false,
      worker: true,
    })
    expect(rows.find((r) => r.name === 'rival_card_counted')).toMatchObject({ app: false })
  })

  it('sin sesión o sin carta no hay fila, y sin sesión no se edita', async () => {
    expect(await q(null, drizzleSql`SELECT * FROM rival_card_me()`)).toHaveLength(0)
    const noCard = (await createTestPlayer(adminSql())).id
    expect(await getMyCard(noCard)).toBeNull()
    await rejectsRival(
      'rival_no_session',
      q(null, drizzleSql`SELECT rival_card_edit('Nico', NULL)`),
    )
    await rejectsRival(
      'rival_welcome_required',
      editCard(noCard, { nickname: 'Nico', position: null }),
    )
  })
})

// ─── Qué cuenta ──────────────────────────────────────────────────────────

describe('qué cuenta', () => {
  it('coincide con la tabla del Fijo para los mismos partidos', async () => {
    const [a, b, c] = [await player(), await player(), await player()]
    const fijoId = await fijoOf(a, [b, c])
    const ago = (d: number) => new Date(Date.now() - d * DAY)
    const seats = (w: string[], x: string[]): Seat[] => [
      ...w.map((id) => ({ id, side: 'white' as const })),
      ...x.map((id) => ({ id, side: 'bib' as const })),
    ]
    await game({ fijoId, startsAt: ago(3), seats: seats([a], [b, c]), score: [3, 1] })
    await game({ fijoId, startsAt: ago(10), seats: seats([a, c], [b]), score: [0, 2] })
    await game({ fijoId, startsAt: ago(17), seats: seats([a, b], [c]), score: [1, 1] })
    await game({ fijoId, startsAt: ago(24), seats: seats([a, b], []), score: [4, 2], split: false })
    // Sin resultado: pasadas las 48 h cuenta; antes, no.
    await game({ fijoId, startsAt: ago(31), seats: seats([a, b], []) })
    await game({ fijoId, startsAt: ago(1), seats: seats([a, b, c], []) })
    // Lo que no cuenta en ninguna de las dos.
    await game({
      fijoId,
      startsAt: ago(5),
      seats: seats([a, b], []),
      score: [1, 0],
      unlinked: true,
    })
    await game({
      fijoId,
      startsAt: ago(6),
      seats: seats([a, b], []),
      score: [1, 0],
      status: 'no_show',
    })
    await game({ fijoId, startsAt: ago(7), seats: seats([a, b], []), matchStatus: 'canceled' })
    await game({ fijoId, startsAt: ago(370), seats: seats([a, b], []), score: [1, 0] })
    await game({
      fijoId,
      startsAt: ago(12),
      seats: [{ id: a }, { id: b, status: 'bench' }],
      score: [2, 0],
    })

    const table = await q(a, drizzleSql`SELECT * FROM rival_fijo_table(${fijoId}::uuid)`)
    expect(table).toHaveLength(3)
    for (const p of [a, b, c]) {
      const card = (await getMyCard(p))!
      const row = table.find((r) => r.nickname === card.nickname)!
      expect({ played: card.played, wins: card.wins }).toEqual({
        played: row.played,
        wins: row.wins,
      })
    }
    // Y contra la cuenta a mano, para que no fallen las dos igual.
    expect(await totals(a)).toMatchObject({ played: 6, wins: 2 })
    expect(await totals(b)).toMatchObject({ played: 5, wins: 1 })
    expect(await totals(c)).toMatchObject({ played: 3, wins: 0 })
  })

  it('suelto: Figura, lugar reclamado con la cuenta y reserva completada cuentan', async () => {
    const [a, b] = [await player(), await player()]
    await game({
      status: 'completed',
      seats: [{ id: a }, { id: b, claimed: true, side: 'bib', figura: true }],
      score: [1, 2],
    })
    expect(await totals(a)).toMatchObject({ played: 1, wins: 0, figuras: 0 })
    expect(await totals(b)).toMatchObject({ played: 1, wins: 1, figuras: 1 })
  })

  it('de club: solo el resultado oficial, con el marcador de su club', async () => {
    const [h, a] = [await player(), await player()]
    const [home, away] = [await club(h), await club(a)]
    const seats: Seat[] = [{ id: h }, { id: a, side: 'bib', figura: true }]
    const clubs = (status: 'pending' | 'confirmed' | 'no_agreement') => ({ home, away, status })
    // Más de 48 h atrás: si fuera un suelto, contarían.
    await game({ seats, clubs: clubs('no_agreement'), score: [1, 3] })
    await game({ seats, clubs: clubs('pending'), score: [1, 3] })
    await game({ seats, clubs: clubs('pending') })
    expect(await totals(h)).toEqual(ZERO)
    expect(await totals(a)).toEqual(ZERO)
    await game({ seats, clubs: clubs('confirmed'), score: [1, 3] })
    expect(await totals(h)).toMatchObject({ played: 1, wins: 0, figuras: 0 })
    expect(await totals(a)).toMatchObject({ played: 1, wins: 1, figuras: 1 })
  })
})

// ─── Semanas ─────────────────────────────────────────────────────────────

describe('semanas seguidas', () => {
  /** Un partido con resultado el día operativo `day`, a las 20. */
  const on = (p: string, day: string) =>
    game({ day, startsAt: new Date(`${day}T20:00:00-03:00`), seats: [{ id: p }], score: [1, 0] })
  const week = (n: number) => addDays(thisMonday(), -7 * n)

  it('51 semanas seguidas cruzan el año sin cortarse; un hueco corta', async () => {
    const [p, gap] = [await player(), await player()]
    // La ventana es de 12 meses: 51 semanas cruzan el año salvo que se corra en sus últimos días.
    for (let n = 1; n <= 51; n++) await on(p, addDays(week(n), n % 7))
    for (const n of [1, 2, 4, 5, 6]) await on(gap, week(n))
    expect((await totals(p)).weeks).toBe(51)
    expect((await totals(gap)).weeks).toBe(2)
  }, 60_000)

  it('dos partidos en la misma semana son una; la semana en curso no corta', async () => {
    const p = await player()
    await on(p, week(1))
    await on(p, addDays(week(1), 6))
    await on(p, week(2))
    expect(await totals(p)).toMatchObject({ played: 3, weeks: 2 })
    const old = await player()
    await on(old, week(2))
    expect(await totals(old)).toMatchObject({ played: 1, weeks: 0 })
  })

  it('el turno de la 1 de la mañana del lunes es de la semana del domingo', async () => {
    const [night, calendar] = [await player(), await player()]
    // Calendario: lunes de la semana 1. Día operativo: el domingo de la semana 2.
    const startsAt = new Date(`${week(1)}T01:00:00-03:00`)
    await game({ startsAt, day: addDays(week(1), -1), seats: [{ id: night }], score: [1, 0] })
    await on(night, week(1))
    expect((await totals(night)).weeks).toBe(2)
    // Control: por la fecha del calendario, los dos son de la misma semana.
    await game({ startsAt, day: week(1), seats: [{ id: calendar }], score: [1, 0] })
    await on(calendar, week(1))
    expect((await totals(calendar)).weeks).toBe(1)
  })

  it('el partido del domingo sin resultado, mirado el lunes, no corta las semanas', async () => {
    const [p, late] = [await player(), await player()]
    for (const id of [p, late]) {
      await on(id, week(2))
      await on(id, week(3))
    }
    // La semana pasada solo tiene ese partido, jugado hace horas (la base usa el día operativo).
    const sunday = addDays(week(1), 6)
    const g = await game({
      startsAt: new Date(Date.now() - 20 * HOUR),
      day: sunday,
      seats: [{ id: p }],
    })
    expect(await totals(p)).toMatchObject({ played: 2, weeks: 2 })
    // Con el resultado cargado, suma.
    await adminSql()`INSERT INTO rival_matchday_results (matchday_id, white_score, bib_score, split)
      VALUES (${g.id}, 1, 0, false)`
    expect(await totals(p)).toMatchObject({ played: 3, weeks: 3 })
    // Control: sin ningún partido la semana pasada, se cortó.
    expect(await totals(late)).toMatchObject({ played: 2, weeks: 0 })
  })

  it('un partido de club sin confirmar corta recién pasadas las 48 h', async () => {
    const [h, a] = [await player(), await player()]
    const [home, away] = [await club(h), await club(a)]
    await on(h, week(2))
    await on(h, week(3))
    const { bookingId } = await game({
      startsAt: new Date(Date.now() - 47 * HOUR),
      day: addDays(week(1), 5),
      seats: [{ id: h }, { id: a, side: 'bib' }],
      clubs: { home, away, status: 'pending' },
      score: [1, 0],
    })
    expect((await totals(h)).weeks).toBe(2)
    await adminSql()`UPDATE bookings SET starts_at = starts_at - interval '2 hours',
      ends_at = ends_at - interval '2 hours' WHERE id = ${bookingId}`
    expect((await totals(h)).weeks).toBe(0)
  })
})

// ─── Club, apodo y puesto ────────────────────────────────────────────────

describe('la Carta y su edición', () => {
  it('escudo y número solo con club oficial; nunca la división', async () => {
    const [official, forming, gone] = [await player(), await player(), await player()]
    await club(official, { number: 7 })
    await club(forming, { official: false })
    const left = await club(gone)
    await adminSql()`UPDATE rival_club_members SET left_at = now(), left_official = true
      WHERE club_id = ${left}`
    expect((await getMyCard(official))!.club).toMatchObject({ number: 7, look: { initials: 'CC' } })
    expect((await getMyCard(forming))!.club).toBeNull()
    expect((await getMyCard(gone))!.club).toBeNull()
    const [raw] = await q(official, drizzleSql`SELECT * FROM rival_card_me()`)
    expect(Object.keys(raw!).join()).not.toMatch(/division|player_id/)
  })

  it('editar cambia apodo y puesto sin tocar la aceptación ni la división', async () => {
    const [p, other] = [await player(), await player()]
    await q(p, drizzleSql`SELECT rival_card_set_profile('defender', 3, 3, 3)`)
    const read = async (id: string) =>
      (await adminSql()`SELECT * FROM rival_player_cards WHERE player_id = ${id}`)[0]!
    const [before, otherBefore] = [await read(p), await read(other)]
    await editCard(p, { nickname: 'Tano', position: 'forward' })
    const after = await read(p)
    expect(after).toMatchObject({ nickname: 'Tano', position: 'forward', division: 'b_metro' })
    expect(after.accepted_at).toEqual(before.accepted_at)
    expect(after.terms_version).toBe(before.terms_version)
    expect(after.profile_source).toBe('questionnaire')
    expect(await read(other)).toEqual(otherBefore)
    await editCard(p, { nickname: 'Tanito', position: null })
    expect(await getMyCard(p)).toMatchObject({ nickname: 'Tanito', position: 'forward' })
    await rejectsRival(
      'rival_invalid_input',
      q(p, drizzleSql`SELECT rival_card_edit('A', 'libero')`),
    )
  })

  it('el puesto se puede elegir sin el cuestionario, que se sigue ofreciendo', async () => {
    const p = await player()
    await editCard(p, { nickname: 'Rulo', position: 'defender' })
    expect(await getMyCard(p)).toMatchObject({ position: 'defender', questionnaireDone: false })
    expect(await q(p, drizzleSql`SELECT rival_card_profile_pending() AS v`)).toEqual([{ v: true }])
    // "Saltar" no pisa el puesto que ya eligió.
    await q(p, drizzleSql`SELECT rival_card_skip_profile('goalkeeper')`)
    expect(await getMyCard(p)).toMatchObject({ position: 'defender', questionnaireDone: false })
    await q(p, drizzleSql`SELECT rival_card_set_profile('forward', 1, 1, 1)`)
    expect(await getMyCard(p)).toMatchObject({ position: 'forward', questionnaireDone: true })
  })

  it('el puesto de relleno de "Saltar" no se muestra hasta que lo elige', async () => {
    const p = await player()
    await q(p, drizzleSql`SELECT rival_card_skip_profile('field')`)
    const [row] = await adminSql()`SELECT position FROM rival_player_cards WHERE player_id = ${p}`
    expect(row).toEqual({ position: 'midfielder' })
    expect((await getMyCard(p))!.position).toBeNull()
    // Cambiar solo el apodo tampoco lo da por elegido.
    await editCard(p, { nickname: 'Rulo', position: null })
    expect((await getMyCard(p))!.position).toBeNull()
    await editCard(p, { nickname: 'Rulo', position: 'midfielder' })
    expect((await getMyCard(p))!.position).toBe('midfielder')
  })

  it('una cuenta suspendida no edita', async () => {
    const p = await player()
    await adminSql()`UPDATE players SET status = 'banned' WHERE id = ${p}`
    await rejectsRival('rival_banned', editCard(p, { nickname: 'Rulo', position: null }))
  })

  it('el filtro corre al elegir el apodo y al cambiarlo, no con el de siempre', async () => {
    const fresh = (await createTestPlayer(adminSql())).id
    await rejectsRival('rival_nickname_rejected', acceptRivalCard(fresh, 'El Puto'))
    expect(await getMyCard(fresh)).toBeNull()
    await acceptRivalCard(fresh, 'Gil')
    await rejectsRival(
      'rival_nickname_rejected',
      editCard(fresh, { nickname: '1155443322', position: null }),
    )
    await rejectsRival('rival_nickname_rejected', acceptRivalCard(fresh, 'Forro'))
    expect((await getMyCard(fresh))!.nickname).toBe('Gil')
    // Quien ya tenía uno que hoy no pasaría acepta las reglas nuevas y cambia el puesto igual.
    const old = await player(OLD_TERMS, 'Forro')
    await acceptRivalCard(old, 'Forro')
    await editCard(old, { nickname: 'Forro', position: 'forward' })
    expect(await getMyCard(old)).toMatchObject({ nickname: 'Forro', position: 'forward' })
  })
})

// ─── Postulados ──────────────────────────────────────────────────────────

describe('partidos jugados del postulado', () => {
  it('solo si jugó y aceptó las reglas que lo cuentan, y solo a quien maneja', async () => {
    const su = adminSql()
    const [owner, two, none, old] = [
      await player(),
      await player(),
      await player(),
      await player(OLD_TERMS),
    ]
    for (const days of [5, 12]) {
      await game({
        startsAt: new Date(Date.now() - days * DAY),
        seats: [{ id: two }, { id: old }],
        score: [1, 0],
      })
    }
    const next = await game({ startsAt: new Date(Date.now() + 2 * DAY), seats: [{ id: owner }] })
    const [s] = await su<{ id: string }[]>`
      INSERT INTO rival_searches (matchday_id, players_wanted, published_by)
      VALUES (${next.id}, 3, ${owner}) RETURNING id`
    for (const p of [two, none, old]) {
      await su`INSERT INTO rival_search_applications (search_id, player_id, role)
        VALUES (${s!.id}, ${p}, 'field')`
    }
    const nick = new Map<string, string>()
    for (const p of [two, none, old]) nick.set(p, (await getMyCard(p))!.nickname)
    const list = await getSearchApplicants(owner, s!.id)
    const by = (p: string) => list.find((a) => a.nickname === nick.get(p))!.played
    expect(list).toHaveLength(3)
    expect([by(two), by(none), by(old)]).toEqual([2, null, null])
    // Al aceptar las reglas nuevas, aparece.
    await acceptRivalCard(old, nick.get(old)!)
    const again = await getSearchApplicants(owner, s!.id)
    expect(again.find((a) => a.nickname === nick.get(old))!.played).toBe(2)
    await rejectsRival('rival_not_found', getSearchApplicants(two, s!.id))
  })
})

// ─── Marcos y logros (migr. 147) ─────────────────────────────────────────

describe('marcos y logros', () => {
  const ago = (days: number) => new Date(Date.now() - days * DAY)
  /** Mediodía argentino de hace `days` días: nunca cuenta como último turno. */
  const noon = (days: number) => new Date(`${artDay(ago(days))}T15:00:00Z`)
  const album = async (p: string) => {
    await syncCardAwards(p)
    return (await getMyCard(p))!.album
  }
  /** Lo que se carga después de armar el equipo: goles y arquero. */
  const seat = (matchday: string, p: string, o: { goals?: number; keeper?: boolean }) =>
    adminSql()`
      UPDATE rival_matchday_entries
      SET goals = ${o.goals ?? 0}, role = ${o.keeper ? 'goalkeeper' : 'field'}
      WHERE matchday_id = ${matchday} AND player_id = ${p}`
  const past = (p: string, n: number) =>
    adminSql()`UPDATE rival_player_cards SET past_played = ${n} WHERE player_id = ${p}`
  const bank = (ids: string[]) =>
    adminSql().begin(async (tx) => {
      await tx`SELECT rival_card_bank(${ids}::uuid[])`
      await tx`DELETE FROM rival_matchdays WHERE id = ANY(${ids}::uuid[])`
    })

  it('sin partidos no hay marco; con uno, Debutante y el logro Debut', async () => {
    const p = await player(AWARD_TERMS)
    expect(await album(p)).toMatchObject({ frame: null, newFrame: null, badges: [] })
    await game({ startsAt: noon(5), seats: [{ id: p }], score: [0, 1] })
    expect(await album(p)).toMatchObject({
      frame: 'debut',
      newFrame: 'debut',
      badges: ['debut'],
      progress: { played: 1, organized: 1, venues: 1, winRun: 0 },
    })
  })

  it('no anota nada a quien no aceptó las reglas que lo dicen', async () => {
    const p = await player(TERMS)
    await game({ startsAt: noon(5), seats: [{ id: p }], score: [1, 0] })
    expect(await album(p)).toMatchObject({ frame: null, badges: [] })
    // Control: al aceptarlas, aparece.
    await q(p, drizzleSql`SELECT rival_card_accept('Nico', ${AWARD_TERMS})`)
    expect(await album(p)).toMatchObject({ frame: 'debut', badges: ['debut'] })
  })

  it.each([
    [8, 'debut'],
    [9, 'starter'],
    [23, 'starter'],
    [24, 'leader'],
    [49, 'idol'],
    [98, 'idol'],
    [99, 'legend'],
  ])('con %i de antes y uno más, el marco es %s', async (before, frame) => {
    const p = await player(AWARD_TERMS)
    await past(p, before)
    await game({ startsAt: noon(5), seats: [{ id: p }], score: [0, 1] })
    expect((await album(p)).frame).toBe(frame)
  })

  it('goles, triplete, figura y arco en cero', async () => {
    const [p, rival] = [await player(AWARD_TERMS), await player(AWARD_TERMS)]
    const one = await game({
      startsAt: noon(5),
      seats: [
        { id: p, figura: true },
        { id: rival, side: 'bib' },
      ],
      score: [3, 0],
    })
    await seat(one.id, p, { goals: 2, keeper: true })
    await seat(one.id, rival, { goals: 0, keeper: true })
    const a = await album(p)
    expect([...a.badges].sort()).toEqual(['clean_sheet', 'debut', 'figura'])
    expect((await getMyCard(p))!.goals).toBe(2)
    // El arquero del otro lado recibió 3.
    expect((await album(rival)).badges).toEqual(['debut'])
    await seat(one.id, p, { goals: 3, keeper: true })
    expect((await album(p)).badges).toContain('hat_trick')
  })

  it('tres al hilo: sin marcador no corta, y una derrota sí', async () => {
    const p = await player(AWARD_TERMS)
    const play = (days: number, score?: [number, number]) =>
      game({ startsAt: noon(days), seats: [{ id: p }], ...(score ? { score } : {}) })
    await play(20, [1, 0])
    await play(18, [0, 1])
    await play(16, [2, 0])
    await play(14)
    await play(12, [2, 1])
    let a = await album(p)
    expect(a.badges).not.toContain('three_wins')
    expect(a.progress.winRun).toBe(2)
    await play(10, [1, 0])
    a = await album(p)
    expect(a.badges).toContain('three_wins')
    // Perder después no lo saca: queda ganado y el avance vuelve a cero.
    await play(8, [0, 1])
    a = await album(p)
    expect(a.badges).toContain('three_wins')
    expect(a.progress.winRun).toBe(0)
  })

  it('un mes firme pide 4 semanas seguidas', async () => {
    const p = await player(AWARD_TERMS)
    const week = (n: number) => new Date(`${addDays(thisMonday(), -7 * n)}T15:00:00Z`)
    for (const n of [1, 2, 3, 5]) {
      await game({ startsAt: week(n), seats: [{ id: p }], score: [0, 1] })
    }
    expect((await album(p)).badges).not.toContain('month')
    await game({ startsAt: week(4), seats: [{ id: p }], score: [0, 1] })
    expect((await album(p)).badges).toContain('month')
  })

  it.each([
    ['22:59', false],
    ['23:00', true],
    ['00:30', true],
    ['05:00', false],
  ])('último turno: a las %s es %s', async (time, won) => {
    const p = await player(AWARD_TERMS)
    await game({
      startsAt: new Date(`${artDay(ago(5))}T${time}:00-03:00`),
      seats: [{ id: p }],
      score: [0, 1],
    })
    expect((await album(p)).badges.includes('last_slot')).toBe(won)
  })

  it('con el club: ganar es Oficial y 5 con el mismo, Por los colores', async () => {
    const [p, rival] = [await player(AWARD_TERMS), await player(AWARD_TERMS)]
    const [home, away] = [await club(p), await club(rival)]
    const play = (days: number, status: 'confirmed' | 'pending', score: [number, number]) =>
      game({
        startsAt: noon(days),
        seats: [{ id: p }, { id: rival, side: 'bib' }],
        score,
        clubs: { home, away, status },
      })
    // Sin confirmar por los dos clubes no cuenta.
    await play(30, 'pending', [5, 0])
    expect((await album(p)).badges).toEqual([])
    for (const d of [25, 20, 15, 10]) await play(d, 'confirmed', [0, 1])
    expect((await album(p)).badges).not.toContain('official')
    expect((await album(p)).badges).not.toContain('colors')
    expect((await album(rival)).badges).toContain('official')
    await play(5, 'confirmed', [2, 1])
    expect((await album(p)).badges).toEqual(expect.arrayContaining(['official', 'colors']))
  })

  it('lo que no cuenta en la Carta no da nada', async () => {
    const p = await player(AWARD_TERMS)
    const base = { startsAt: noon(5), seats: [{ id: p }], score: [1, 0] as [number, number] }
    await game({ ...base, unlinked: true })
    await game({ ...base, matchStatus: 'canceled' })
    await game({ ...base, status: 'canceled_refunded' })
    await game({ ...base, seats: [{ id: await player() }, { id: p, status: 'bench' }] })
    expect(await album(p)).toMatchObject({ frame: null, badges: [], progress: { played: 0 } })
  })

  it('al borrar partidos viejos, el marco, los logros y el total quedan', async () => {
    const p = await player(AWARD_TERMS)
    await past(p, 8)
    const a = await game({ startsAt: noon(9), seats: [{ id: p, figura: true }], score: [1, 0] })
    const b = await game({ startsAt: noon(5), seats: [{ id: p }], score: [1, 0] })
    // Sin haber abierto el Perfil: lo anota la limpieza.
    await bank([a.id])
    const after = await album(p)
    expect(after).toMatchObject({ frame: 'starter', progress: { played: 10 } })
    expect(after.badges).toContain('figura')
    await bank([b.id])
    expect(await album(p)).toMatchObject({ frame: 'starter', progress: { played: 10 } })
    expect((await getMyCard(p))!.played).toBe(0)
  })

  it('la app no puede guardar partidos ni leer la tabla', async () => {
    const p = await player(AWARD_TERMS)
    await rejectsPermission(q(p, drizzleSql`SELECT rival_card_bank(ARRAY[]::uuid[])`))
    await rejectsPermission(q(p, drizzleSql`SELECT rival_card_award(${p}::uuid)`))
    await rejectsPermission(q(p, drizzleSql`SELECT * FROM rival_card_progress(${p}::uuid)`))
    await rejectsPermission(q(p, drizzleSql`SELECT * FROM rival_card_awards`))
  })

  it('el festejo se ve una vez, y vuelve con el marco que sigue', async () => {
    const p = await player(AWARD_TERMS)
    await past(p, 8)
    await game({ startsAt: noon(9), seats: [{ id: p }], score: [0, 1] })
    expect((await album(p)).newFrame).toBe('debut')
    await markCardSeen(p)
    expect((await album(p)).newFrame).toBeNull()
    await game({ startsAt: noon(5), seats: [{ id: p }], score: [0, 1] })
    expect((await album(p)).newFrame).toBe('starter')
  })

  it('en la Carta van hasta 3, ganados, distintos y nunca un marco', async () => {
    const p = await player(AWARD_TERMS)
    await game({ startsAt: noon(5), seats: [{ id: p, figura: true }], score: [1, 0] })
    await syncCardAwards(p)
    await pinBadges(p, ['figura', 'debut'])
    expect((await getMyCard(p))!.album.pinned).toEqual(['figura', 'debut'])
    await rejectsRival('rival_invalid_input', pinBadges(p, ['official']))
    await rejectsRival('rival_invalid_input', pinBadges(p, ['debut', 'debut']))
    await rejectsRival(
      'rival_invalid_input',
      q(p, drizzleSql`SELECT rival_card_pin(ARRAY['frame_debut'])`),
    )
    await rejectsRival(
      'rival_invalid_input',
      q(p, drizzleSql`SELECT rival_card_pin(ARRAY['debut', NULL])`),
    )
    expect((await getMyCard(p))!.album.pinned).toEqual(['figura', 'debut'])
    await pinBadges(p, [])
    expect((await getMyCard(p))!.album.pinned).toEqual([])
  })

  it('la cara es una de las 12, y se puede sacar', async () => {
    const p = await player(AWARD_TERMS)
    await setCardFace(p, 'cap')
    expect((await getMyCard(p))!.album.face).toBe('cap')
    await rejectsRival('rival_invalid_input', q(p, drizzleSql`SELECT rival_card_face('otra')`))
    await setCardFace(p, null)
    expect((await getMyCard(p))!.album.face).toBeNull()
  })

  it('sin sesión no se escribe, y sin carta no hay nada', async () => {
    await rejectsRival('rival_no_session', q(null, drizzleSql`SELECT rival_card_sync()`))
    await rejectsRival('rival_no_session', q(null, drizzleSql`SELECT rival_card_seen()`))
    await rejectsRival('rival_no_session', q(null, drizzleSql`SELECT rival_card_face('cap')`))
    await rejectsRival('rival_no_session', q(null, drizzleSql`SELECT rival_card_pin('{}')`))
    expect(await q(null, drizzleSql`SELECT * FROM rival_card_album()`)).toHaveLength(0)
    const noCard = (await createTestPlayer(adminSql())).id
    await syncCardAwards(noCard)
    await rejectsRival('rival_welcome_required', setCardFace(noCard, 'cap'))
  })
})
