/**
 * RIVAL Fase 1, Sprint 3, entrega 5 — partido de club y resultado oficial (migr. 140), medido con
 * el ROL REAL de la app. Más los dos arreglos de Mis Fijos del 2026-12-19 (sacar a alguien lo saca
 * de las fechas que no empezaron; quien armó una fecha la maneja solo mientras sea miembro).
 *
 * Carreras con dos conexiones: dos clubes que aceptan a la vez, dos confirmaciones a la vez, salir
 * del club mientras se anota y la baja del capitán contra aceptar y contra confirmar. Prueba de
 * mutación al final: abrir un permiso a mano tiene que poner rojo el caso de permisos.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sql as drizzleSql, type SQL } from 'drizzle-orm'
import { closeSql, getDb, getSql, getWorkerSql, withPlayerContext } from '@/shared/db/client'
import {
  acceptClubMatch,
  cancelClubMatch,
  confirmClubResult,
  createClubMatch,
  getClubHistory,
  getClubHome,
  getClubMatchOffer,
  getClubMatchRoster,
  getClubMatchView,
  joinClubMatch,
  proposeClubResult,
} from '@/modules/rival/club-match.service'
import { createClub, joinClub, leaveClub, removeClubMember } from '@/modules/rival/club.service'
import { RivalError } from '@/modules/rival/rival.errors'
import { rivalErrorCode } from '@/shared/db/pg-errors'
import { adminSql } from '../helpers/admin-db'
import { insertCourt } from '../helpers/factories'
import { cleanupAll, createTestPlayer, createTestTenant } from '../helpers/tenant'

const APP_TEST_PASSWORD = 'turnogol_app_rival_club_matches'
const DEFAULT_URL = 'postgres://postgres:postgres@127.0.0.1:54322/postgres'
const TERMS = 'rival-fase1-2026-12-20'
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
  await q(id, drizzleSql`SELECT rival_card_accept(${`K${++seq}`}, ${TERMS})`)
  return id
}

const LOOK = {
  initials: 'DP',
  shield: 'swiss',
  pattern: 'sash',
  colorA: 'blue',
  colorB: 'yellow',
} as const

let clubSeq = 0

/** Un club con `n` fichados (capitán incluido): oficial desde 5. */
async function clubWith(n: number) {
  const captain = await player()
  const clubId = await createClub(captain, {
    name: `Club Partido ${++clubSeq}`,
    look: LOOK,
    homeTenantId: tenantId,
    number: 10,
  })
  const [t] = await adminSql()<Array<{ invite_token: string }>>`
    SELECT invite_token FROM rival_clubs WHERE id = ${clubId}`
  const others: string[] = []
  for (let i = 1; i < n; i++) {
    const p = await player()
    await joinClub(p, t!.invite_token, 10 + i)
    others.push(p)
  }
  return { clubId, captain, others }
}

function slot(hours: number): Date {
  const d = new Date(Date.now() + hours * HOUR)
  d.setUTCMinutes(0, 0, 0)
  return d
}

async function arm(captain: string, startsAt = slot(48)): Promise<{ code: string; id: string }> {
  const { code } = await createClubMatch(captain, {
    tenantId,
    bookingId: null,
    startsAt,
    format: 5,
    creatorRole: 'field',
  })
  const [m] = await adminSql()<Array<{ id: string }>>`
    SELECT id FROM rival_matchdays WHERE invite_code = ${code}`
  return { code, id: m!.id }
}

async function tokenOf(matchdayId: string): Promise<string> {
  const [r] = await adminSql()<Array<{ rival_token: string }>>`
    SELECT rival_token FROM rival_club_matches WHERE matchday_id = ${matchdayId}`
  return r!.rival_token
}

/** Un turno de la grilla `hoursFromNow` horas (en punto), sin cuenta, en una cancha propia. */
async function gridBooking(hoursFromNow: number): Promise<string> {
  const startsAt = slot(hoursFromNow)
  const su = adminSql()
  const courtId = await insertCourt(su, tenantId)
  await su`UPDATE courts SET format = 5, capacity = 10 WHERE id = ${courtId}`
  const [b] = await adminSql()<{ id: string }[]>`
    INSERT INTO bookings (
      tenant_id, court_id, guest_name, type, status, date, time_start, time_end,
      starts_at, ends_at, price_snapshot, deposit_amount, deposit_status
    ) VALUES (
      ${tenantId}, ${courtId}, 'Nico Pérez', 'spontaneous'::booking_type,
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

/** El partido ya se jugó `hoursAgo` horas atrás, con su turno de la grilla vinculado. */
async function playedWithBooking(matchdayId: string, hoursAgo = 2): Promise<string> {
  const bookingId = await gridBooking(-hoursAgo)
  await adminSql()`
    UPDATE rival_matchdays
    SET booking_id = ${bookingId}, booking_linked = true, booking_link_source = 'grid',
        starts_at = (SELECT starts_at FROM bookings WHERE id = ${bookingId})
    WHERE id = ${matchdayId}`
  return bookingId
}

/**
 * Local y visitante con 5 cada uno, el partido aceptado y 3 anotados por club (el mínimo de F5),
 * ya jugado con turno. Devuelve todo lo necesario para el resultado.
 */
async function readyMatch(o: { signed?: number; linked?: boolean } = {}) {
  const signed = o.signed ?? 3
  const home = await clubWith(5)
  const away = await clubWith(5)
  const m = await arm(home.captain)
  await acceptClubMatch(away.captain, m.code, await tokenOf(m.id))
  for (const p of home.others.slice(0, signed - 1)) await joinClubMatch(p, m.code, 'field')
  for (const p of [away.captain, ...away.others].slice(0, signed)) {
    await joinClubMatch(p, m.code, 'field')
  }
  if (o.linked !== false) await playedWithBooking(m.id)
  else
    await adminSql()`UPDATE rival_matchdays SET starts_at = now() - interval '2 hours'
    WHERE id = ${m.id}`
  return { home, away, m }
}

async function entryOf(matchdayId: string, playerId: string): Promise<string> {
  const [r] = await adminSql()<Array<{ id: string }>>`
    SELECT id FROM rival_matchday_entries WHERE matchday_id = ${matchdayId}
      AND player_id = ${playerId}`
  return r!.id
}

async function result(matchdayId: string) {
  const [r] = await adminSql()<
    Array<{ status: string; round: number; home_score: number; away_score: number }>
  >`SELECT status, round, home_score, away_score FROM rival_club_results
    WHERE matchday_id = ${matchdayId}`
  return r ?? null
}

async function signedCount(matchdayId: string): Promise<number> {
  const [r] = await adminSql()<Array<{ n: number }>>`
    SELECT count(*)::int AS n FROM rival_matchday_entries WHERE matchday_id = ${matchdayId}`
  return r!.n
}

/** La baja de cuenta, como la hace la anonimización: candado exclusivo y la función. */
async function deleteAccount(playerId: string): Promise<void> {
  await adminSql().begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${'player-removal:' + playerId}, 0))`
    await tx`SELECT rival_md_release_player(${playerId}::uuid)`
  })
}

const score = (home: number, away: number) => ({ home, away, goals: [], figuraEntryId: null })

// ─── Permisos ────────────────────────────────────────────────────────────

const NEW_TABLES = ['rival_club_matches', 'rival_club_results'] as const

describe('Partido de club con el rol real: permisos', () => {
  it('la app no lee ni escribe las tablas nuevas', async () => {
    const p = await player()
    for (const t of NEW_TABLES) {
      await rejectsPermission(q(p, drizzleSql.raw(`SELECT * FROM ${t}`)))
      await rejectsPermission(q(p, drizzleSql.raw(`DELETE FROM ${t}`)))
    }
  })

  it('los helpers no se pueden llamar desde la app', async () => {
    const p = await player()
    for (const fn of [
      drizzleSql`SELECT rival_club_match_role(gen_random_uuid(), gen_random_uuid())`,
      drizzleSql`SELECT rival_md_can_run(gen_random_uuid(), gen_random_uuid())`,
      drizzleSql`SELECT rival_club_can_play(gen_random_uuid())`,
      drizzleSql`SELECT rival_club_result_visible(gen_random_uuid(), gen_random_uuid())`,
      drizzleSql`SELECT rival_club_unsign(gen_random_uuid(), gen_random_uuid())`,
      drizzleSql`SELECT * FROM rival_club_result_lock('ABCDEFGHJKLM')`,
      drizzleSql`SELECT rival_md_result_from(gen_random_uuid())`,
    ]) {
      await rejectsPermission(q(p, fn))
    }
  })

  it('desde cuándo se carga: la app lo lee con sesión; sin sesión, nada (migr. 143)', async () => {
    const p = await player()
    const [r] = await q(p, drizzleSql`SELECT rival_md_result_opens_at('ABCDEFGHJKLM') AS t`)
    expect(r?.t).toBeNull()
    const [anon] = await q(null, drizzleSql`SELECT rival_md_result_opens_at('ABCDEFGHJKLM') AS t`)
    expect(anon?.t).toBeNull()
  })
})

// ─── Armar y aceptar ─────────────────────────────────────────────────────

describe('Partido de club: armar y aceptar', () => {
  it('lo arma solo el capitán o el subcapitán de un club oficial con 5', async () => {
    const forming = await clubWith(4)
    await rejects('rival_club_match_ineligible', arm(forming.captain))
    const official = await clubWith(5)
    await rejects('rival_club_match_ineligible', arm(official.others[0]!))
    const loner = await player()
    await rejects('rival_club_match_ineligible', arm(loner))
    const m = await arm(official.captain)
    const view = await getClubMatchView(official.captain, m.code)
    expect(view?.mySide).toBe('home')
    expect(view?.cap).toBe(7)
    expect(view?.minPlayers).toBe(3)
    expect(view?.rivalToken).toMatch(/^[A-Z2-9]{32}$/)
    // Un jugador del club no ve el link del desafío.
    expect((await getClubMatchView(official.others[0]!, m.code))?.rivalToken).toBeNull()
  })

  it('desde una reserva propia: el complejo sale del turno (Armar no lo manda)', async () => {
    const club = await clubWith(5)
    const bookingId = await gridBooking(50)
    await adminSql()`UPDATE bookings SET player_id = ${club.captain}, guest_name = NULL
      WHERE id = ${bookingId}`
    const input = {
      tenantId: '',
      bookingId,
      startsAt: null,
      format: null,
      creatorRole: 'field' as const,
    }
    // Una reserva ajena no sirve.
    await rejects('rival_booking_mismatch', createClubMatch(club.others[0]!, input))
    const { code } = await createClubMatch(club.captain, input)
    const view = await getClubMatchView(club.captain, code)
    expect(view?.mySide).toBe('home')
    const [m] = await adminSql()<Array<{ tenant_id: string; booking_id: string }>>`
      SELECT tenant_id, booking_id FROM rival_matchdays WHERE invite_code = ${code}`
    expect(m).toEqual({ tenant_id: tenantId, booking_id: bookingId })
  })

  it('acepta el capitán de otro club oficial; el propio, uno en formación o un jugador, no', async () => {
    const home = await clubWith(5)
    const m = await arm(home.captain)
    const token = await tokenOf(m.id)
    expect((await getClubMatchOffer(home.captain, m.code, token))?.status).toBe('own')
    await rejects('rival_club_match_ineligible', acceptClubMatch(home.captain, m.code, token))
    const forming = await clubWith(4)
    expect((await getClubMatchOffer(forming.captain, m.code, token))?.status).toBe('not_ready')
    await rejects('rival_club_match_ineligible', acceptClubMatch(forming.captain, m.code, token))
    const away = await clubWith(5)
    expect((await getClubMatchOffer(away.others[0]!, m.code, token))?.status).toBe('not_captain')
    await rejects('rival_club_match_ineligible', acceptClubMatch(away.others[0]!, m.code, token))
    // Con un token equivocado, como si no existiera.
    await rejects('rival_not_found', acceptClubMatch(away.captain, m.code, 'A'.repeat(32)))
    await acceptClubMatch(away.captain, m.code, token)
    const third = await clubWith(5)
    expect((await getClubMatchOffer(third.captain, m.code, token))?.status).toBe('taken')
    await rejects('rival_club_match_taken', acceptClubMatch(third.captain, m.code, token))
  })

  it('carrera: dos clubes aceptan a la vez y gana uno solo', async () => {
    const home = await clubWith(5)
    const m = await arm(home.captain)
    const token = await tokenOf(m.id)
    const a = await clubWith(5)
    const b = await clubWith(5)
    const out = await Promise.allSettled([
      acceptClubMatch(a.captain, m.code, token),
      acceptClubMatch(b.captain, m.code, token),
    ])
    expect(out.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    const failed = out.find((r) => r.status === 'rejected') as PromiseRejectedResult
    expect(codeOf(failed.reason)).toBe('rival_club_match_taken')
  })

  it('se anota cualquiera de los dos clubes, con tope por club y un arquero por club', async () => {
    const home = await clubWith(9)
    const away = await clubWith(5)
    const m = await arm(home.captain)
    const outsider = await player()
    await rejects('rival_club_match_ineligible', joinClubMatch(outsider, m.code, 'field'))
    // Sin rival todavía, el visitante no se puede anotar.
    await rejects('rival_club_match_ineligible', joinClubMatch(away.captain, m.code, 'field'))
    await acceptClubMatch(away.captain, m.code, await tokenOf(m.id))
    await joinClubMatch(home.others[0]!, m.code, 'goalkeeper')
    await rejects('rival_gk_full', joinClubMatch(home.others[1]!, m.code, 'goalkeeper'))
    for (const p of home.others.slice(1, 6)) await joinClubMatch(p, m.code, 'field')
    // 7 del local (capitán + arquero + 5): lleno.
    await rejects('rival_club_match_full', joinClubMatch(home.others[6]!, m.code, 'field'))
    // El visitante tiene su propio cupo y su propio arco.
    await joinClubMatch(away.captain, m.code, 'goalkeeper')
    const view = await getClubMatchView(home.captain, m.code)
    expect(view?.home.signed).toBe(7)
    expect(view?.away?.signed).toBe(1)
    // El rol del club solo lo ve alguien del mismo club.
    const roster = await getClubMatchRoster(away.captain, m.code)
    expect(roster.filter((r) => r.side === 'home').every((r) => r.clubRole === null)).toBe(true)
    expect(roster.find((r) => r.isMe)?.clubRole).toBe('captain')
  })

  it('carrera: salir del club mientras se anota no deja un lugar de alguien que ya no es del club', async () => {
    const home = await clubWith(5)
    const m = await arm(home.captain)
    const p = home.others[0]!
    await Promise.allSettled([joinClubMatch(p, m.code, 'field'), leaveClub(p, home.clubId, null)])
    const [r] = await adminSql()<Array<{ n: number }>>`
      SELECT count(*)::int AS n FROM rival_matchday_entries
      WHERE matchday_id = ${m.id} AND player_id = ${p}`
    expect(r!.n).toBe(0)
  })

  it('salir o ser sacado del club lo baja de los partidos de club que no empezaron', async () => {
    const home = await clubWith(6)
    const m = await arm(home.captain)
    await joinClubMatch(home.others[0]!, m.code, 'field')
    await joinClubMatch(home.others[1]!, m.code, 'field')
    expect(await signedCount(m.id)).toBe(3)
    await leaveClub(home.others[0]!, home.clubId, null)
    const [member] = await adminSql()<Array<{ id: string }>>`
      SELECT id FROM rival_club_members WHERE club_id = ${home.clubId}
        AND player_id = ${home.others[1]!} AND left_at IS NULL`
    await removeClubMember(home.captain, home.clubId, member!.id)
    expect(await signedCount(m.id)).toBe(1)
  })
})

// ─── Funciones viejas contra un partido de club ──────────────────────────

describe('Partido de club: las funciones viejas no entran', () => {
  it('escrituras: Voy, invitado, equipos y resultado', async () => {
    // Antes de la hora: el "Voy" viejo, el invitado y los equipos.
    const home = await clubWith(5)
    const away = await clubWith(5)
    const m = await arm(home.captain)
    await acceptClubMatch(away.captain, m.code, await tokenOf(m.id))
    // Uno del club que todavía no se anotó (el capitán ya está: su "Voy" no escribe nada).
    const member = home.others[3]!
    await rejects(
      'rival_club_only',
      q(member, drizzleSql`SELECT * FROM rival_md_join(${m.code}, 'field')`),
    )
    await rejects(
      'rival_club_only',
      q(
        home.captain,
        drizzleSql`SELECT * FROM rival_md_add_guest(${m.code}, 'Invi', 'friend', 'field')`,
      ),
    )
    for (const actor of [home.captain, away.captain]) {
      const e = await caught(q(actor, drizzleSql`SELECT * FROM rival_md_team_inputs(${m.code})`))
      expect(codeOf(e)).not.toBeNull()
    }
    const e2 = await caught(
      q(
        member,
        drizzleSql`SELECT * FROM rival_md_save_result(${m.code}, 1, 0, false, ARRAY[]::uuid[],
          ARRAY[]::uuid[], ARRAY[]::uuid[], ARRAY[]::uuid[], ARRAY[]::int[], 0, 0, NULL::uuid)`,
      ),
    )
    expect(codeOf(e2)).not.toBeNull()
    // El trigger cierra la tabla aunque una función nueva se olvide del chequeo.
    await expect(
      adminSql()`INSERT INTO rival_matchday_results (matchday_id, white_score, bib_score, split,
        saved_by) VALUES (${m.id}, 1, 0, false, ${member})`,
    ).rejects.toThrow(/rival_club_only/)
    await expect(
      adminSql()`UPDATE rival_matchday_entries SET team = 'white' WHERE matchday_id = ${m.id}`,
    ).rejects.toThrow(/rival_club_only/)
    expect(await result(m.id)).toBeNull()
  })

  it('lecturas: el plantel viejo y la división oculta no salen; la vista pública no deja gestionar', async () => {
    const { home, away, m } = await readyMatch()
    await rejects(
      'rival_club_only',
      q(home.captain, drizzleSql`SELECT * FROM rival_md_roster(${m.code})`),
    )
    for (const actor of [home.captain, away.captain]) {
      const pub = await q(actor, drizzleSql`SELECT * FROM rival_md_public(${m.code})`)
      expect(pub[0]?.can_manage).toBe(false)
    }
  })

  it('un partido de club no entra en ningún Fijo', async () => {
    const { m } = await readyMatch()
    const [r] = await adminSql()<Array<{ fijo_id: string | null; kind: string }>>`
      SELECT fijo_id, kind FROM rival_matchdays WHERE id = ${m.id}`
    expect(r).toEqual({ fijo_id: null, kind: 'club' })
  })

  it('cancelar: solo el capitán o el subcapitán del local, antes de la hora', async () => {
    const home = await clubWith(5)
    const away = await clubWith(5)
    const m = await arm(home.captain)
    await acceptClubMatch(away.captain, m.code, await tokenOf(m.id))
    await rejects('rival_forbidden_transition', cancelClubMatch(away.captain, m.code))
    await rejects('rival_forbidden_transition', cancelClubMatch(home.others[0]!, m.code))
    await cancelClubMatch(home.captain, m.code)
    const [r] = await adminSql()<Array<{ status: string }>>`
      SELECT status FROM rival_matchdays WHERE id = ${m.id}`
    expect(r!.status).toBe('canceled')
  })
})

// ─── Resultado oficial ───────────────────────────────────────────────────

describe('Partido de club: resultado oficial', () => {
  it('flujo feliz: el local carga, el visitante confirma con sus goles y queda oficial', async () => {
    const { home, away, m } = await readyMatch()
    const homeScorer = await entryOf(m.id, home.others[0]!)
    const awayScorer = await entryOf(m.id, away.others[0]!)
    expect(
      await proposeClubResult(home.captain, m.code, {
        home: 2,
        away: 1,
        goals: [{ entryId: homeScorer, count: 2 }],
        figuraEntryId: awayScorer,
      }),
    ).toBe('saved')
    // Goles de otro club: no los carga el local.
    await rejects(
      'rival_club_result_waiting',
      proposeClubResult(home.captain, m.code, {
        home: 2,
        away: 1,
        goals: [{ entryId: awayScorer, count: 1 }],
        figuraEntryId: null,
      }),
    )
    const v = await getClubMatchView(away.captain, m.code)
    expect(v?.canConfirm).toBe(true)
    expect(v?.result?.proposedBy).toBe('home')
    expect(
      await confirmClubResult(away.captain, m.code, {
        home: 2,
        away: 1,
        goals: [{ entryId: awayScorer, count: 1 }],
      }),
    ).toBe('confirmed')
    const done = await getClubMatchView(home.captain, m.code)
    expect(done?.official).toBe(true)
    const roster = await getClubMatchRoster(home.captain, m.code)
    expect(roster.find((p) => p.entryId === homeScorer)?.goals).toBe(2)
    expect(roster.find((p) => p.entryId === awayScorer)?.goals).toBe(1)
    // Confirmado no se cambia.
    await rejects('rival_result_closed', proposeClubResult(away.captain, m.code, score(0, 0)))
    // Historial de los dos clubes.
    const hh = await getClubHistory(home.captain, home.clubId)
    expect(hh.map((h) => [h.myScore, h.rivalScore])).toEqual([[2, 1]])
    const ah = await getClubHistory(away.others[1]!, away.clubId)
    expect(ah.map((h) => [h.myScore, h.rivalScore])).toEqual([[1, 2]])
    // Quien no es del club no lee su historial.
    await rejects('rival_not_found', getClubHistory(away.captain, home.clubId))
  })

  it('la propuesta (marcador, goles y Figura) solo la leen los capitanes hasta que es oficial', async () => {
    const { home, away, m } = await readyMatch()
    const scorer = await entryOf(m.id, home.others[0]!)
    const member = home.others[0]!
    const outsider = await player()
    const seen = async (who: string) => {
      const v = await getClubMatchView(who, m.code)
      const roster = await getClubMatchRoster(who, m.code)
      return {
        score: v?.result ? [v.result.home, v.result.away] : null,
        figura: v?.result?.figuraEntryId ?? null,
        goals: roster.find((p) => p.entryId === scorer)?.goals ?? null,
      }
    }
    const hidden = { score: [null, null], figura: null, goals: 0 }
    const shown = { score: [2, 0], figura: scorer, goals: 2 }

    await proposeClubResult(home.captain, m.code, {
      home: 2,
      away: 0,
      goals: [{ entryId: scorer, count: 2 }],
      figuraEntryId: scorer,
    })
    // Pendiente: los capitanes de los dos clubes sí; un jugador del club y un tercero, no.
    expect(await seen(home.captain)).toEqual(shown)
    expect(await seen(away.captain)).toEqual(shown)
    expect(await seen(member)).toEqual(hidden)
    expect(await seen(outsider)).toEqual(hidden)
    expect((await getClubMatchView(member, m.code))?.result?.status).toBe('pending')

    // Sin acuerdo: nadie ve nada de la propuesta, tampoco los capitanes.
    await proposeClubResult(away.captain, m.code, score(1, 1))
    await proposeClubResult(home.captain, m.code, {
      home: 2,
      away: 0,
      goals: [{ entryId: scorer, count: 2 }],
      figuraEntryId: scorer,
    })
    expect((await result(m.id))?.status).toBe('no_agreement')
    for (const who of [home.captain, away.captain, member, outsider]) {
      expect(await seen(who)).toEqual(hidden)
    }

    // Oficial: todos los que tienen el link y una cuenta.
    await proposeClubResult(away.captain, m.code, {
      home: 2,
      away: 0,
      goals: [],
      figuraEntryId: scorer,
    })
    await confirmClubResult(home.captain, m.code, {
      home: 2,
      away: 0,
      goals: [{ entryId: scorer, count: 2 }],
    })
    for (const who of [home.captain, away.captain, member, outsider]) {
      expect(await seen(who)).toEqual(shown)
    }
  })

  it('el club que cargó no confirma, aunque cambien los roles', async () => {
    const { home, m } = await readyMatch()
    await proposeClubResult(home.captain, m.code, score(1, 0))
    await rejects('rival_club_result_waiting', confirmClubResult(home.captain, m.code, score(1, 0)))
    // El capitán nombra subcapitán a otro: tampoco puede confirmar.
    const [member] = await adminSql()<Array<{ id: string }>>`
      SELECT id FROM rival_club_members WHERE club_id = ${home.clubId}
        AND player_id = ${home.others[3]!} AND left_at IS NULL`
    await adminSql()`UPDATE rival_club_members SET role = 'vice' WHERE id = ${member!.id}`
    await rejects(
      'rival_club_result_waiting',
      confirmClubResult(home.others[3]!, m.code, score(1, 0)),
    )
    // Un jugador sin rol no carga ni confirma.
    await rejects(
      'rival_forbidden_transition',
      proposeClubResult(home.others[0]!, m.code, score(1, 0)),
    )
  })

  it('un marcador viejo no se confirma: devuelve stale', async () => {
    const { home, away, m } = await readyMatch()
    await proposeClubResult(home.captain, m.code, score(3, 1))
    expect(await confirmClubResult(away.captain, m.code, score(2, 1))).toBe('stale')
    expect((await result(m.id))?.status).toBe('pending')
  })

  it('carrera: dos confirmaciones a la vez dejan un solo resultado oficial', async () => {
    const { home, away, m } = await readyMatch()
    const [vice] = await adminSql()<Array<{ id: string }>>`
      SELECT id FROM rival_club_members WHERE club_id = ${away.clubId}
        AND player_id = ${away.others[1]!} AND left_at IS NULL`
    await adminSql()`UPDATE rival_club_members SET role = 'vice' WHERE id = ${vice!.id}`
    await proposeClubResult(home.captain, m.code, score(2, 2))
    const out = await Promise.all([
      confirmClubResult(away.captain, m.code, score(2, 2)),
      confirmClubResult(away.others[1]!, m.code, score(2, 2)),
    ])
    expect(out).toEqual(['confirmed', 'confirmed'])
    expect((await result(m.id))?.status).toBe('confirmed')
  })

  it('corregir: a la segunda corrección sin coincidir queda sin acuerdo, y se puede volver a cargar', async () => {
    const { home, away, m } = await readyMatch()
    await proposeClubResult(home.captain, m.code, score(2, 0))
    await rejects('rival_club_result_same', proposeClubResult(away.captain, m.code, score(2, 0)))
    expect(await proposeClubResult(away.captain, m.code, score(1, 1))).toBe('saved')
    expect((await result(m.id))?.round).toBe(2)
    await rejects('rival_club_result_waiting', proposeClubResult(away.captain, m.code, score(0, 0)))
    expect(await proposeClubResult(home.captain, m.code, score(2, 1))).toBe('no_agreement')
    const r = await result(m.id)
    expect(r?.status).toBe('no_agreement')
    expect((await getClubMatchView(home.captain, m.code))?.official).toBe(false)
    // Se ponen de acuerdo dentro de los 7 días.
    expect(await proposeClubResult(away.captain, m.code, score(2, 1))).toBe('saved')
    expect(await confirmClubResult(home.captain, m.code, score(2, 1))).toBe('confirmed')
  })

  it('sin turno vinculado, con menos de 3 cuentas o pasados 7 días no hay resultado', async () => {
    const unlinked = await readyMatch({ linked: false })
    await rejects(
      'rival_club_result_unlinked',
      proposeClubResult(unlinked.home.captain, unlinked.m.code, score(1, 0)),
    )
    const few = await readyMatch({ signed: 2 })
    await rejects(
      'rival_club_result_players',
      proposeClubResult(few.home.captain, few.m.code, score(1, 0)),
    )
    expect((await getClubMatchView(few.home.captain, few.m.code))?.canPropose).toBe(false)
    const old = await readyMatch()
    await adminSql()`UPDATE bookings SET starts_at = starts_at - interval '8 days',
      ends_at = ends_at - interval '8 days', date = date - 8
      WHERE id = (SELECT booking_id FROM rival_matchdays WHERE id = ${old.m.id})`
    await rejects(
      'rival_result_closed',
      proposeClubResult(old.home.captain, old.m.code, score(1, 0)),
    )
  })

  it('turno perdido antes de confirmar: no se confirma y no queda oficial', async () => {
    const { home, away, m } = await readyMatch()
    await proposeClubResult(home.captain, m.code, score(1, 0))
    await adminSql()`UPDATE bookings SET status = 'canceled_no_refund'
      WHERE id = (SELECT booking_id FROM rival_matchdays WHERE id = ${m.id})`
    const e = await caught(confirmClubResult(away.captain, m.code, score(1, 0)))
    expect(codeOf(e)).toMatch(/rival_booking_lost|rival_club_result_unlinked/)
    expect((await result(m.id))?.status).toBe('pending')
    expect((await getClubMatchView(home.captain, m.code))?.official).toBe(false)
  })

  it('se carga y se confirma recién al terminar el turno, no al empezar (migr. 143)', async () => {
    const { home, away, m } = await readyMatch()
    const setEnd = (when: string) => adminSql()`
      UPDATE bookings SET ends_at = now() + ${when}::interval
      WHERE id = (SELECT booking_id FROM rival_matchdays WHERE id = ${m.id})`
    // Empezó hace 2 h y es un evento que termina en 1 h: en juego.
    await setEnd('1 hour')
    await rejects('rival_result_early', proposeClubResult(home.captain, m.code, score(1, 0)))
    const playing = await getClubMatchView(home.captain, m.code)
    expect(playing?.canPropose).toBe(false)
    expect(playing!.resultFrom!.getTime()).toBeGreaterThan(Date.now())
    // Migr. 151: mientras se juega sigue en Hoy, sin nada para cargar.
    expect((await getClubHome(home.captain)).find((r) => r.code === m.code)?.kind).toBe('playing')
    expect(await result(m.id)).toBeNull()

    await setEnd('-1 minute')
    expect((await getClubMatchView(home.captain, m.code))?.canPropose).toBe(true)
    expect((await getClubHome(home.captain)).find((r) => r.code === m.code)?.kind).toBe('load')
    await proposeClubResult(home.captain, m.code, score(2, 1))

    // Confirmar tiene la misma regla: si el turno vuelve a "en juego", rebota.
    await setEnd('1 hour')
    await rejects('rival_result_early', confirmClubResult(away.captain, m.code, score(2, 1)))
    expect((await result(m.id))?.status).toBe('pending')
    await setEnd('-1 minute')
    await confirmClubResult(away.captain, m.code, score(2, 1))
    expect((await result(m.id))?.status).toBe('confirmed')
  })

  it('Hoy marca "Turno cancelado" en un partido de club que viene (migr. 143)', async () => {
    const home = await clubWith(5)
    const m = await arm(home.captain)
    const bookingId = await gridBooking(48)
    await adminSql()`
      UPDATE rival_matchdays
      SET booking_id = ${bookingId}, booking_linked = true, booking_link_source = 'grid'
      WHERE id = ${m.id}`
    const row = async () => (await getClubHome(home.captain)).find((r) => r.code === m.code)
    expect(await row()).toMatchObject({ kind: 'match', bookingState: 'verified' })
    await adminSql()`UPDATE bookings SET status = 'canceled_no_refund' WHERE id = ${bookingId}`
    expect(await row()).toMatchObject({ kind: 'match', bookingState: 'lost' })
    // Sin turno vinculado sigue como siempre.
    const loose = await arm(home.captain, slot(72))
    expect((await getClubHome(home.captain)).find((r) => r.code === loose.code)).toMatchObject({
      kind: 'match',
      bookingState: 'unlinked',
    })
  })

  it('Hoy avisa al capitán que cargue y al otro que confirme', async () => {
    const { home, away, m } = await readyMatch()
    expect((await getClubHome(home.captain)).find((r) => r.code === m.code)?.kind).toBe('load')
    expect((await getClubHome(home.others[0]!)).find((r) => r.code === m.code)).toBeUndefined()
    await proposeClubResult(home.captain, m.code, score(1, 0))
    expect((await getClubHome(home.captain)).find((r) => r.code === m.code)).toBeUndefined()
    expect((await getClubHome(away.captain)).find((r) => r.code === m.code)?.kind).toBe('confirm')
  })
})

// ─── Baja de cuenta ──────────────────────────────────────────────────────

describe('Partido de club: baja de cuenta', () => {
  it('quien armó un partido futuro borra la cuenta: pasa al capitán vigente', async () => {
    const home = await clubWith(6)
    const [vice] = await adminSql()<Array<{ id: string }>>`
      SELECT id FROM rival_club_members WHERE club_id = ${home.clubId}
        AND player_id = ${home.others[0]!} AND left_at IS NULL`
    await adminSql()`UPDATE rival_club_members SET role = 'vice' WHERE id = ${vice!.id}`
    const m = await arm(home.others[0]!)
    await deleteAccount(home.others[0]!)
    const [r] = await adminSql()<Array<{ status: string; creator_player_id: string | null }>>`
      SELECT status, creator_player_id FROM rival_matchdays WHERE id = ${m.id}`
    expect(r).toEqual({ status: 'open', creator_player_id: home.captain })
  })

  it('carrera: la baja del capitán contra aceptar no deja un partido roto', async () => {
    const home = await clubWith(5)
    const m = await arm(home.captain)
    const away = await clubWith(5)
    const token = await tokenOf(m.id)
    await Promise.allSettled([
      acceptClubMatch(away.captain, m.code, token),
      deleteAccount(away.captain),
    ])
    const [r] = await adminSql()<Array<{ away_club_id: string | null; accepted_at: Date | null }>>`
      SELECT away_club_id, accepted_at FROM rival_club_matches WHERE matchday_id = ${m.id}`
    expect(r!.away_club_id === null).toBe(r!.accepted_at === null)
    const [cap] = await adminSql()<Array<{ n: number }>>`
      SELECT count(*)::int AS n FROM rival_club_members
      WHERE club_id = ${away.clubId} AND left_at IS NULL AND role = 'captain'`
    expect(cap!.n).toBe(1)
  })

  it('carrera: la baja del capitán visitante contra su confirmación', async () => {
    const { home, away, m } = await readyMatch({ signed: 4 })
    await proposeClubResult(home.captain, m.code, score(1, 1))
    const out = await Promise.allSettled([
      confirmClubResult(away.captain, m.code, score(1, 1)),
      deleteAccount(away.captain),
    ])
    const r = await result(m.id)
    if (out[0]!.status === 'fulfilled') expect(r?.status).toBe('confirmed')
    else expect(r?.status).toBe('pending')
  })
})

// ─── Mis Fijos: sacar a alguien (2026-12-19) ─────────────────────────────

async function fijoDate(creator: string): Promise<{ id: string; code: string; fijoId: string }> {
  const rows = await q(
    creator,
    drizzleSql`SELECT * FROM rival_md_create(${tenantId}::uuid, 'fijo', NULL::uuid, NULL::uuid,
      ${slot(72).toISOString()}::timestamptz, 4::int, 8::int, 'field')`,
  )
  const id = String(rows[0]!.matchday_id)
  const [m] = await adminSql()<Array<{ fijo_id: string }>>`
    SELECT fijo_id FROM rival_matchdays WHERE id = ${id}`
  return { id, code: String(rows[0]!.invite_code), fijoId: m!.fijo_id }
}

async function fijoMember(fijoId: string, playerId: string): Promise<string> {
  const [r] = await adminSql()<Array<{ id: string }>>`
    SELECT member_id AS id FROM rival_fijo_members WHERE fijo_id = ${fijoId} AND player_id = ${playerId}`
  return r!.id
}

describe('Mis Fijos: sacar a alguien del grupo', () => {
  it('sale de las fechas que no empezaron, con sus invitados, y sube el banco', async () => {
    const creator = await player()
    const d = await fijoDate(creator)
    const players: string[] = []
    for (let i = 0; i < 8; i++) {
      const p = await player()
      await q(p, drizzleSql`SELECT * FROM rival_md_join(${d.code}, 'field')`)
      players.push(p)
    }
    const target = players[0]!
    const benched = players[7]!
    const [before] = await adminSql()<Array<{ status: string }>>`
      SELECT status FROM rival_matchday_entries WHERE matchday_id = ${d.id} AND player_id = ${benched}`
    expect(before!.status).toBe('bench')
    const rows = await q(
      creator,
      drizzleSql`SELECT * FROM rival_fijo_remove(${d.fijoId}::uuid, ${await fijoMember(d.fijoId, target)}::uuid)`,
    )
    expect(rows.map((r) => r.player_id)).toContain(benched)
    const [gone] = await adminSql()<Array<{ n: number }>>`
      SELECT count(*)::int AS n FROM rival_matchday_entries
      WHERE matchday_id = ${d.id} AND player_id = ${target}`
    expect(gone!.n).toBe(0)
    const [after] = await adminSql()<Array<{ status: string }>>`
      SELECT status FROM rival_matchday_entries WHERE matchday_id = ${d.id} AND player_id = ${benched}`
    expect(after!.status).toBe('starter')
  })

  it('quien armó la fecha y lo sacan ya no la cancela; quien se va solo sigue anotado', async () => {
    const creator = await player()
    const d = await fijoDate(creator)
    const admin2 = await player()
    await q(admin2, drizzleSql`SELECT * FROM rival_md_join(${d.code}, 'field')`)
    await q(
      creator,
      drizzleSql`SELECT rival_fijo_set_role(${d.fijoId}::uuid, ${await fijoMember(d.fijoId, admin2)}::uuid, 'admin')`,
    )
    const leaver = await player()
    await q(leaver, drizzleSql`SELECT * FROM rival_md_join(${d.code}, 'field')`)
    await q(leaver, drizzleSql`SELECT rival_fijo_leave(${d.fijoId}::uuid)`)
    const [still] = await adminSql()<Array<{ n: number }>>`
      SELECT count(*)::int AS n FROM rival_matchday_entries
      WHERE matchday_id = ${d.id} AND player_id = ${leaver}`
    expect(still!.n).toBe(1)

    await q(
      admin2,
      drizzleSql`SELECT * FROM rival_fijo_remove(${d.fijoId}::uuid, ${await fijoMember(d.fijoId, creator)}::uuid)`,
    )
    await rejects(
      'rival_forbidden_transition',
      q(creator, drizzleSql`SELECT rival_md_cancel(${d.code})`),
    )
    const pub = await q(creator, drizzleSql`SELECT * FROM rival_md_public(${d.code})`)
    expect(pub[0]?.can_manage).toBe(false)
  })
})

// ─── Prueba de mutación ──────────────────────────────────────────────────

describe('Partido de club: prueba de mutación del caso de permisos', () => {
  it('si alguien abre la tabla a la app, el chequeo de permisos lo ve', async () => {
    const p = await player()
    const su = adminSql()
    await su.unsafe('GRANT SELECT ON rival_club_matches TO turnogol_app')
    try {
      const e = await caught(rejectsPermission(q(p, drizzleSql`SELECT * FROM rival_club_matches`)))
      expect(e).toBeInstanceOf(Error)
    } finally {
      await su.unsafe('REVOKE SELECT ON rival_club_matches FROM turnogol_app')
    }
    await rejectsPermission(q(p, drizzleSql`SELECT * FROM rival_club_matches`))
  })
})
