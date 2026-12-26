/**
 * RIVAL Fase 1, entrega 2 — capa TS (service + Server Actions) sobre la base de la migración 130,
 * medida con el ROL REAL de la app (`turnogol_app`, sin BYPASSRLS). Mismo arnés que
 * `rival-matchdays-app-role.test.ts`: LOGIN del rol mientras dura el archivo, siembra por el pool
 * admin y el pool worker apuntando al superusuario (como el BYPASSRLS de producción).
 *
 * Lo que mide acá y no en la base:
 * - lo que decide TS: complejo visible, quién arma (lista de emails / miembro de Fijo), que la
 *   fecha de un Fijo caiga en su día y hora;
 * - el mail al que sube del banco: se encola DESPUÉS del commit y el worker revalida;
 * - el chequeo inverso del alta de v1 (reserva con partido nuevo abierto);
 * - las actions de punta a punta: lista vacía = todo apagado, miembro de Fijo fuera de la lista.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  bossSend: vi.fn(),
  user: { current: null as null | { type: 'player'; id: string; playerId: string; email: string } },
  redirect: vi.fn((url: string) => {
    throw Object.assign(new Error('NEXT_REDIRECT'), { url })
  }),
}))
vi.mock('@/shared/jobs/boss', () => ({
  getBoss: async () => ({ send: (...a: unknown[]) => h.bossSend(...a) }),
}))
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn(), captureMessage: vi.fn() }))
vi.mock('@/modules/auth/auth.middleware', () => ({
  extractAuthUser: async () => h.user.current,
}))
vi.mock('@/shared/feature-flags', () => ({ isFeatureEnabled: async () => true }))
vi.mock('@/shared/rate-limit', () => ({ enforce: async () => ({ ok: true }) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect: h.redirect, notFound: vi.fn() }))
vi.mock('@/app/(player)/rival/p/[code]/rival-intent.server', () => ({
  clearRivalIntentCookie: vi.fn(async () => {}),
  readRivalIntent: vi.fn(async () => null),
}))

import { sql as drizzleSql } from 'drizzle-orm'
import { closeSql, getSql, getWorkerSql, withPlayerContext } from '@/shared/db/client'
import { QUEUE_RIVAL_MAIL } from '@/shared/jobs/definitions'
import { RivalError } from '@/modules/rival/rival.errors'
import { anonymizePlayer } from '@/modules/players/player.anonymization'
import { processRivalMailJob } from '@/modules/rival/rival-mail.service'
import { acceptRivalWelcome, createMatch, getPublicMatch } from '@/modules/rival/rival.service'
import { createRivalMatchSchema } from '@/modules/rival/rival.schema'
import {
  acceptRivalCard,
  addGuest,
  cancelMatchday,
  claimGuest,
  createMatchday,
  getArmarOptions,
  getBookingBridge,
  getMatchdayPublic,
  getMatchdayRoster,
  joinMatchday,
  leaveMatchday,
  listMyFijos,
  removeGuest,
  revertGuestClaim,
} from '@/modules/rival/matchday.service'
import { getHome } from '@/modules/rival/hoy.service'
import { RIVAL_CARD_TERMS_VERSION } from '@/modules/rival/rival-terms'
import type { CreateMatchdayInput } from '@/modules/rival/matchday.schema'
import {
  acceptCardAndClaimAction,
  acceptCardAndJoinAction,
  addGuestAction,
  cancelMatchdayAction,
  claimGuestAction,
  createMatchdayAction,
  joinMatchdayAction,
  leaveMatchdayAction,
  removeGuestAction,
} from '@/app/(player)/rival/matchday-actions'
import { adminSql } from '../helpers/admin-db'
import { cleanupAll, createTestPlayer, createTestTenant } from '../helpers/tenant'
import { insertBooking, insertCourt } from '../helpers/factories'

const APP_TEST_PASSWORD = 'turnogol_app_rival_md_ts'
const DEFAULT_URL = 'postgres://postgres:postgres@127.0.0.1:54322/postgres'
const HOUR = 3_600_000
const ALLOWED = 'arma@rival.test'

let prevAppUrl: string | undefined
let prevAdminUrl: string | undefined
let prevWorkerUrl: string | undefined
let prevAppVerifier: string | null = null
let appCouldLoginBefore = false

let tenantId: string
let courtId: string

beforeAll(async () => {
  getSql()
  getWorkerSql()
  await closeSql()
  const original = process.env.DATABASE_URL ?? DEFAULT_URL
  prevAdminUrl = process.env.TEST_ADMIN_DATABASE_URL
  process.env.TEST_ADMIN_DATABASE_URL = original
  // El pool worker es BYPASSRLS en producción: acá, el superusuario del DSN original.
  prevWorkerUrl = process.env.WORKER_DATABASE_URL
  process.env.WORKER_DATABASE_URL = prevWorkerUrl ?? original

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
  const restore = (k: string, v: string | undefined) => {
    if (v === undefined) delete process.env[k]
    else process.env[k] = v
  }
  restore('DATABASE_URL', prevAppUrl)
  restore('TEST_ADMIN_DATABASE_URL', prevAdminUrl)
  restore('WORKER_DATABASE_URL', prevWorkerUrl)
}, 60_000)

beforeEach(() => {
  vi.stubEnv('RIVAL_V2_ALLOWLIST', ALLOWED)
  h.bossSend.mockReset()
  h.bossSend.mockResolvedValue('job-id')
  h.user.current = null
})

// ─── Helpers ─────────────────────────────────────────────────────────────

/** Con una letra en el medio: seis dígitos seguidos son un teléfono para el filtro del apodo. */
const nickOf = (id: string) => `J${id.slice(0, 4)}x${id.slice(4, 8)}`

async function player(withCard = true): Promise<{ id: string; email: string }> {
  const p = await createTestPlayer(adminSql())
  if (withCard) await acceptRivalCard(p.id, nickOf(p.id))
  return p
}

/** Dentro de `hours` horas, en punto (ART = UTC-3 fijo, así que también en punto en ART). */
function slot(hours: number): Date {
  return new Date(Math.ceil((Date.now() + hours * HOUR) / HOUR) * HOUR)
}

function casual(o: Partial<CreateMatchdayInput> = {}): CreateMatchdayInput {
  return {
    kind: 'casual',
    fijoId: null,
    bookingId: null,
    tenantId,
    startsAt: slot(48),
    format: 5,
    maxStarters: 10,
    creatorRole: 'field',
    gridLink: null,
    otherSlot: false,
    list: [],
    ...o,
  }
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
  expect(e, `error recibido: ${String((e as Error).message).slice(0, 200)}`).toBeInstanceOf(
    RivalError,
  )
  expect((e as RivalError).code).toBe(code)
}

function artDate(d: Date): string {
  return new Date(d.getTime() - 3 * HOUR).toISOString().slice(0, 10)
}

let bookingSeq = 0

/** Reserva propia confirmada pasado mañana; cada una en otra hora (la cancha no se superpone). */
async function booking(owner: string): Promise<{ id: string; startsAt: Date }> {
  const date = artDate(new Date(Date.now() + 2 * 24 * HOUR))
  const hour = String(8 + bookingSeq++).padStart(2, '0')
  const id = await insertBooking(adminSql(), {
    tenantId,
    courtId,
    playerId: owner,
    date,
    timeStart: `${hour}:00`,
    timeEnd: `${String(Number(hour) + 1).padStart(2, '0')}:00`,
    status: 'confirmed',
  })
  return { id, startsAt: new Date(`${date}T${hour}:00:00-03:00`) }
}

/** Mediodía ART más próximo: fuera de la ventana silenciosa y antes de los partidos del test. */
function noonArt(): Date {
  const shifted = new Date(Date.now() - 3 * HOUR)
  let noon = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate(), 15)
  if (noon <= Date.now() + 60_000) noon += 24 * HOUR
  return new Date(noon)
}

async function promotedNotifs(recipient: string) {
  return adminSql()<Array<{ template_name: string; content: Record<string, unknown> }>>`
    SELECT template_name, content FROM notifications
    WHERE recipient_id = ${recipient}::uuid AND trigger_event = 'rival_md_promoted'
  `
}

function sentJobs(): Array<{ type: string; matchdayId: string; entryId: string }> {
  return h.bossSend.mock.calls
    .filter((c) => c[0] === QUEUE_RIVAL_MAIL)
    .map((c) => c[1] as { type: string; matchdayId: string; entryId: string })
}

function asPlayer(p: { id: string; email: string }): void {
  h.user.current = { type: 'player', id: p.id, playerId: p.id, email: p.email }
}

function form(fields: Record<string, string>): FormData {
  const fd = new FormData()
  for (const [k, v] of Object.entries(fields)) fd.set(k, v)
  return fd
}

/** Path del `redirect()` de una action (el mock lo tira como excepción, como Next). */
async function redirectedTo(p: Promise<unknown>): Promise<string> {
  const e = (await caught(p)) as { url?: string }
  expect(e.url, String(e)).toBeTruthy()
  return String(e.url)
}

// ─── 1. Armar ────────────────────────────────────────────────────────────

describe('1. armar', () => {
  it('sin reserva: crea, sienta al creador y otro alta de la misma persona crea otro partido', async () => {
    const a = await player()
    const m = await createMatchday(a.id, true, casual())
    expect(m.created).toBe(true)
    expect(m.code).toMatch(/^[A-Z2-9]{12}$/)
    const pub = await getMatchdayPublic(m.code, a.id)
    expect(pub).toMatchObject({
      startersCount: 1,
      maxStarters: 10,
      bookingState: 'unlinked',
      myStatus: 'starter',
      canManage: true,
    })
  })

  it('rotar el arco: se guarda con el partido y el Fijo lo recuerda para la próxima fecha', async () => {
    const a = await player()
    const fijoOf = async () => (await getArmarOptions(a.id, true, null)).fijos[0]!
    const first = await createMatchday(a.id, true, casual({ kind: 'fijo', rotatingGoal: true }))
    expect(await getMatchdayPublic(first.code, a.id)).toMatchObject({ rotatingGoal: true })
    expect(await getMatchdayPublic(first.code, null)).toMatchObject({ rotatingGoal: true })
    const fijo = await fijoOf()
    expect(fijo.rotatesGoal).toBe(true)
    const home = await getHome(a.id)
    expect(home.matches.find((m) => m.code === first.code)?.rotatingGoal).toBe(true)

    const next = casual({
      kind: 'fijo',
      fijoId: fijo.id,
      startsAt: new Date(slot(48).getTime() + 7 * 24 * HOUR),
      rotatingGoal: false,
    })
    const second = await createMatchday(a.id, true, next)
    expect(await getMatchdayPublic(second.code, a.id)).toMatchObject({ rotatingGoal: false })
    expect((await fijoOf()).rotatesGoal).toBe(false)

    // La misma fecha otra vez: queda como la armaron, y se avisa solo si eligió otra cosa.
    const same = await createMatchday(a.id, true, next)
    expect(same).toEqual({ code: second.code, created: false, keptAsIs: false })
    const other = await createMatchday(a.id, true, { ...next, rotatingGoal: true })
    expect(other).toEqual({ code: second.code, created: false, keptAsIs: true })
    expect(await getMatchdayPublic(second.code, a.id)).toMatchObject({ rotatingGoal: false })
  })

  it('la lista entra con el partido; en uno que ya existía no se suma de nuevo; si no entra, no se arma', async () => {
    const a = await player()
    const list = [
      { name: 'Fede', goalkeeper: true },
      { name: 'Tomi', goalkeeper: false },
    ]
    const input = casual({ kind: 'fijo', list })
    const first = await createMatchday(a.id, true, input)
    expect(first).toMatchObject({ created: true, keptAsIs: false })
    expect((await getMatchdayRoster(a.id, first.code)).map((r) => r.displayName)).toContain('Fede')
    const again = await createMatchday(a.id, true, input)
    expect(again).toMatchObject({ code: first.code, created: false, keptAsIs: true })
    expect(await getMatchdayRoster(a.id, first.code)).toHaveLength(3)

    const b = await player()
    const tooMany = Array.from({ length: 10 }, () => ({ name: 'Leo', goalkeeper: false }))
    await rejectsRival('rival_list_full', createMatchday(b.id, true, casual({ list: tooMany })))
    const [n] = await adminSql()<{ n: number }[]>`
      SELECT count(*)::int AS n FROM rival_matchdays WHERE creator_player_id = ${b.id}`
    expect(n!.n).toBe(0)
  })

  it('con reserva: formato y hora salen de la reserva, y la misma reserva devuelve el mismo partido', async () => {
    const a = await player()
    const b = await booking(a.id)
    const input = casual({ bookingId: b.id, tenantId: null, startsAt: null, format: null })
    const first = await createMatchday(a.id, true, input)
    const again = await createMatchday(a.id, true, input)
    expect(again).toEqual({ code: first.code, created: false, keptAsIs: false })
    const pub = await getMatchdayPublic(first.code, null)
    expect(pub).toMatchObject({ bookingState: 'verified', format: 5 })
    expect(pub?.startsAt.getTime()).toBe(b.startsAt.getTime())
  })

  it('una reserva ajena o un cupo fuera de rango no arman', async () => {
    const a = await player()
    const other = await player()
    const b = await booking(other.id)
    await rejectsRival(
      'rival_booking_mismatch',
      createMatchday(a.id, true, casual({ bookingId: b.id, tenantId: null, startsAt: null })),
    )
    await rejectsRival(
      'rival_invalid_input',
      createMatchday(a.id, true, casual({ maxStarters: 15 })),
    )
    await rejectsRival(
      'rival_invalid_input',
      createMatchday(a.id, true, casual({ maxStarters: 9 })),
    )
  })

  it('un complejo que no es visible al público da rival_tenant_unavailable', async () => {
    const a = await player()
    const hidden = (await createTestTenant(adminSql(), { onboardingCompleted: false })).id
    await rejectsRival(
      'rival_tenant_unavailable',
      createMatchday(a.id, true, casual({ tenantId: hidden })),
    )
  })

  it('sin apodo: rival_welcome_required (la vista pide el apodo)', async () => {
    const a = await player(false)
    await rejectsRival('rival_welcome_required', createMatchday(a.id, true, casual()))
  })
})

// ─── 2. Fijos y la lista ─────────────────────────────────────────────────

describe('2. quién arma: la lista y los miembros de un Fijo', () => {
  it('el miembro fuera de la lista arma fechas de su Fijo; nada suelto ni ajeno ni fuera de hora', async () => {
    const admin = await player()
    const first = slot(48)
    const m = await createMatchday(admin.id, true, casual({ kind: 'fijo', startsAt: first }))
    const member = await player()
    await joinMatchday(member.id, m.code, 'field')
    const [fijo] = await listMyFijos(member.id)
    expect(fijo).toBeTruthy()

    const nextWeek = new Date(first.getTime() + 7 * 24 * HOUR)
    const own = await createMatchday(
      member.id,
      false,
      casual({ kind: 'fijo', fijoId: fijo!.id, startsAt: nextWeek }),
    )
    expect(own.created).toBe(true)

    // "Armar en otro horario": solo con la marca, solo del grupo y dentro de la ventana.
    const later = new Date(first.getTime() + 24 * HOUR)
    const input = casual({ kind: 'fijo', fijoId: fijo!.id, startsAt: later })
    await rejectsRival('rival_invalid_input', createMatchday(member.id, false, input))
    expect((await createMatchday(member.id, false, { ...input, otherSlot: true })).created).toBe(
      true,
    )
    await rejectsRival(
      'rival_invalid_input',
      createMatchday(member.id, false, { ...input, startsAt: slot(24 * 12), otherSlot: true }),
    )
    await rejectsRival(
      'rival_fijo_forbidden',
      createMatchday((await player()).id, false, { ...input, otherSlot: true }),
    )
    // Para elegir la hora recibe el horario del complejo de su Fijo, y solo ese.
    expect((await getArmarOptions(member.id, false, null)).tenants.map((t) => t.id)).toEqual([
      tenantId,
    ])
    expect((await listMyFijos(member.id))[0]).toMatchObject({
      weekday: fijo!.weekday,
      localTime: fijo!.localTime,
    })

    await rejectsRival('rival_fijo_forbidden', createMatchday(member.id, false, casual()))
    await rejectsRival(
      'rival_fijo_forbidden',
      createMatchday(member.id, false, casual({ kind: 'fijo', fijoId: null })),
    )
    const otherAdmin = await player()
    const otherMd = await createMatchday(
      otherAdmin.id,
      true,
      casual({ kind: 'fijo', startsAt: slot(72) }),
    )
    expect(otherMd.created).toBe(true)
    const [otherFijo] = await listMyFijos(otherAdmin.id)
    await rejectsRival(
      'rival_fijo_forbidden',
      createMatchday(
        member.id,
        false,
        casual({ kind: 'fijo', fijoId: otherFijo!.id, startsAt: slot(72) }),
      ),
    )
    // Su Fijo, pero en otro horario: no es "una fecha de ese Fijo".
    await rejectsRival(
      'rival_invalid_input',
      createMatchday(
        member.id,
        false,
        casual({ kind: 'fijo', fijoId: fijo!.id, startsAt: new Date(nextWeek.getTime() + HOUR) }),
      ),
    )
  })

  it('getArmarOptions trae mis Fijos, la reserva propia y los complejos solo para quien está en la lista', async () => {
    const a = await player()
    const b = await booking(a.id)
    const withList = await getArmarOptions(a.id, true, b.id)
    expect(withList.booking).toMatchObject({ id: b.id, tenantId, format: 5 })
    expect(withList.tenants.some((t) => t.id === tenantId)).toBe(true)
    const outside = await getArmarOptions(a.id, false, null)
    expect(outside.tenants).toEqual([])
    expect(outside.booking).toBeNull()
    const other = await player()
    expect((await getArmarOptions(other.id, true, b.id)).booking).toBeNull()
    // El complejo de mi última reserva viene puesto; sin historial, lo elige la persona.
    expect(withList.lastTenantId).toBe(tenantId)
    expect((await getArmarOptions(other.id, true, null)).lastTenantId).toBeNull()
  })
})

// ─── 3. Voy, banco, Me bajo y el mail ────────────────────────────────────

describe('3. el circuito', () => {
  it('Voy completa el cupo, el que sigue va al banco; Me bajo sube al banco y encola el mail', async () => {
    const org = await player()
    const m = await createMatchday(org.id, true, casual({ format: 4, maxStarters: 8 }))
    const ps = [] as { id: string; email: string }[]
    for (let i = 0; i < 6; i++) {
      const p = await player()
      ps.push(p)
      expect((await joinMatchday(p.id, m.code, 'field')).completedQuota).toBe(false)
    }
    const last = await player()
    expect(await joinMatchday(last.id, m.code, 'field')).toEqual({
      status: 'starter',
      completedQuota: true,
      // Primer Voy sin perfil: se abre el cuestionario.
      askProfile: true,
    })
    const bench = await player()
    expect(await joinMatchday(bench.id, m.code, 'field')).toEqual({
      status: 'bench',
      completedQuota: false,
      askProfile: true,
    })
    // Repetir el Voy no cambia nada (ni reflectores de nuevo).
    expect((await joinMatchday(last.id, m.code, 'field')).completedQuota).toBe(false)

    const roster = await getMatchdayRoster(bench.id, m.code)
    expect(roster.find((r) => r.isMe)).toMatchObject({ status: 'bench', benchPosition: 1 })
    expect(JSON.stringify(roster)).not.toContain(org.id)

    const res = await leaveMatchday(ps[0]!.id, m.code)
    expect(res.promoted).toEqual([nickOf(bench.id)])
    expect(res).toMatchObject({ startersCount: 8, maxStarters: 8 })
    const jobs = sentJobs()
    expect(jobs).toHaveLength(1)
    expect(jobs[0]).toMatchObject({ type: 'md_promoted', matchdayId: expect.any(String) })

    // El worker revalida y deja UNA notificación (dedupe por entrada).
    await processRivalMailJob(jobs[0] as never, noonArt())
    await processRivalMailJob(jobs[0] as never, noonArt())
    const notifs = await promotedNotifs(bench.id)
    expect(notifs).toHaveLength(1)
    expect(notifs[0]!.template_name).toBe('rival_md_promoted')
    expect(String(notifs[0]!.content.url)).toContain(`/rival/p/${m.code}`)
  })

  it('el mail no sale si el que subió ya se bajó, si el partido se canceló o si ya empezó', async () => {
    const org = await player()
    const m = await createMatchday(org.id, true, casual({ format: 4, maxStarters: 8 }))
    for (let i = 0; i < 7; i++) await joinMatchday((await player()).id, m.code, 'field')
    const b1 = await player()
    await joinMatchday(b1.id, m.code, 'field')
    // org + 7 = 8 titulares y b1 en el banco: se baja el creador y sube b1.
    await leaveMatchday(org.id, m.code)
    const [job] = sentJobs()
    expect(job).toBeTruthy()
    // a) se bajó antes de que despierte el worker
    await leaveMatchday(b1.id, m.code)
    await processRivalMailJob(job as never, noonArt())
    expect(await promotedNotifs(b1.id)).toHaveLength(0)

    // b) cancelado
    const org2 = await player()
    const m2 = await createMatchday(org2.id, true, casual({ format: 4, maxStarters: 8 }))
    const starters: string[] = []
    for (let i = 0; i < 7; i++) {
      const p = await player()
      starters.push(p.id)
      await joinMatchday(p.id, m2.code, 'field')
    }
    const b2 = await player()
    await joinMatchday(b2.id, m2.code, 'field')
    h.bossSend.mockClear()
    await leaveMatchday(starters[0]!, m2.code)
    const [job2] = sentJobs()
    await cancelMatchday(org2.id, m2.code)
    await processRivalMailJob(job2 as never, noonArt())
    expect(await promotedNotifs(b2.id)).toHaveLength(0)

    // c) ya empezó: el reloj del worker después de la hora del partido
    const org3 = await player()
    const m3 = await createMatchday(org3.id, true, casual({ format: 4, maxStarters: 8 }))
    const s3: string[] = []
    for (let i = 0; i < 7; i++) {
      const p = await player()
      s3.push(p.id)
      await joinMatchday(p.id, m3.code, 'field')
    }
    const b3 = await player()
    await joinMatchday(b3.id, m3.code, 'field')
    h.bossSend.mockClear()
    await leaveMatchday(s3[0]!, m3.code)
    const [job3] = sentJobs()
    const afterStart = new Date(slot(48).getTime() + 24 * HOUR)
    afterStart.setUTCHours(15, 0, 0, 0)
    await processRivalMailJob(job3 as never, afterStart)
    expect(await promotedNotifs(b3.id)).toHaveLength(0)
  })

  it('cancelar: solo el creador; después nadie se anota', async () => {
    const org = await player()
    const other = await player()
    const m = await createMatchday(org.id, true, casual())
    await rejectsRival('rival_forbidden_transition', cancelMatchday(other.id, m.code))
    await cancelMatchday(org.id, m.code)
    await rejectsRival('rival_canceled', joinMatchday(other.id, m.code, 'field'))
    expect((await getMatchdayPublic(m.code, null))?.status).toBe('canceled')
  })

  it('sin sesión no salen personas; un código de 10 o un complejo oculto no muestran nada', async () => {
    const org = await player()
    const m = await createMatchday(org.id, true, casual())
    const anon = await getMatchdayPublic(m.code, null)
    expect(anon).toMatchObject({ myStatus: null, canManage: false, startersCount: 1 })
    expect(JSON.stringify(anon)).not.toContain(org.id)
    expect(await getMatchdayPublic('ABCDEFGHJK', null)).toBeNull()
    await adminSql()`UPDATE tenants SET marketplace_visible = false WHERE id = ${tenantId}`
    try {
      expect(await getMatchdayPublic(m.code, null)).toBeNull()
      await rejectsRival('rival_not_found', joinMatchday((await player()).id, m.code, 'field'))
    } finally {
      await adminSql()`UPDATE tenants SET marketplace_visible = true WHERE id = ${tenantId}`
    }
  })
})

// ─── 4. Convivencia con v1 ───────────────────────────────────────────────

describe('4. una reserva, un solo partido', () => {
  it('el alta de v1 rechaza una reserva con partido nuevo abierto, y la acepta si se canceló', async () => {
    const a = await player()
    await acceptRivalWelcome(a.id, { firstName: 'Nico', position: 'midfielder', zone: 'Luján' })
    const b = await booking(a.id)
    const md = await createMatchday(
      a.id,
      true,
      casual({ bookingId: b.id, tenantId: null, startsAt: null, format: null }),
    )
    const draft = createRivalMatchSchema.parse({
      tenantId,
      startsAt: b.startsAt.toISOString(),
      format: 5,
      level: 'parejo',
      bookingId: b.id,
    })
    await rejectsRival('rival_booking_has_match', createMatch(a.id, draft))
    await cancelMatchday(a.id, md.code)
    const v1 = await createMatch(a.id, draft)
    expect((await getPublicMatch(v1.inviteCode, a.id))?.id).toBe(v1.id)
  })

  it('con la lista vacía el partido nuevo no frena el alta de v1 (quedó "no disponible")', async () => {
    const a = await player()
    await acceptRivalWelcome(a.id, { firstName: 'Nico', position: 'midfielder', zone: 'Luján' })
    const b = await booking(a.id)
    await createMatchday(
      a.id,
      true,
      casual({ bookingId: b.id, tenantId: null, startsAt: null, format: null }),
    )
    const draft = createRivalMatchSchema.parse({
      tenantId,
      startsAt: b.startsAt.toISOString(),
      format: 5,
      level: 'parejo',
      bookingId: b.id,
    })
    // Control positivo: con la lista cargada, el mismo alta se rechaza.
    await rejectsRival('rival_booking_has_match', createMatch(a.id, draft))
    vi.stubEnv('RIVAL_V2_ALLOWLIST', '')
    const v1 = await createMatch(a.id, draft)
    expect((await getPublicMatch(v1.inviteCode, a.id))?.id).toBe(v1.id)
  })
})

// ─── 5. Server Actions de punta a punta ──────────────────────────────────

describe('5. actions', () => {
  it('lista vacía: todas rechazan con "no disponible", aun para quien estaba en la lista', async () => {
    vi.stubEnv('RIVAL_V2_ALLOWLIST', '')
    const a = await player()
    asPlayer({ id: a.id, email: ALLOWED })
    const res = await createMatchdayAction(
      { success: true },
      form({
        kind: 'casual',
        creatorRole: 'field',
        tenantId,
        date: artDate(slot(48)),
        time: '20:00',
        format: '5',
        maxStarters: '10',
      }),
    )
    expect(res).toMatchObject({ success: false, error: 'RIVAL todavía no está disponible.' })
    expect(await joinMatchdayAction('ABCDEFGHJKMN', 'field')).toMatchObject({ success: false })
    expect(await leaveMatchdayAction('ABCDEFGHJKMN')).toMatchObject({ success: false })
    expect(await cancelMatchdayAction('ABCDEFGHJKMN')).toMatchObject({ success: false })
  })

  it('quien está en la lista arma suelto y cae en La cancha con la hoja de creado', async () => {
    const a = await player()
    asPlayer({ id: a.id, email: ALLOWED.toUpperCase() })
    const url = await redirectedTo(
      createMatchdayAction(
        { success: true },
        form({
          kind: 'casual',
          creatorRole: 'none',
          tenantId,
          date: artDate(slot(48)),
          time: '20:00',
          format: '5',
          maxStarters: '12',
        }),
      ),
    )
    expect(url).toMatch(/^\/rival\/p\/[A-Z2-9]{12}\?creado=1$/)
  })

  it('fuera de la lista: un partido suelto da rival_fijo_forbidden', async () => {
    const a = await player()
    asPlayer({ id: a.id, email: 'otro@rival.test' })
    const res = await createMatchdayAction(
      { success: true },
      form({
        kind: 'casual',
        creatorRole: 'field',
        tenantId,
        date: artDate(slot(48)),
        time: '20:00',
        format: '5',
        maxStarters: '10',
      }),
    )
    expect(res).toMatchObject({ success: false, error: expect.stringMatching(/Fijo/) })
  })

  it('sin sesión: no_session; sin apodo: welcome_required y la hoja de apodo anota en un toque', async () => {
    const org = await player()
    const m = await createMatchday(org.id, true, casual())
    expect(await joinMatchdayAction(m.code, 'goalkeeper')).toMatchObject({
      success: false,
      code: 'no_session',
    })
    const fresh = await player(false)
    asPlayer(fresh)
    expect(await joinMatchdayAction(m.code, 'goalkeeper')).toMatchObject({
      success: false,
      code: 'welcome_required',
    })
    expect(await acceptCardAndJoinAction(m.code, 'goalkeeper', '  ')).toMatchObject({
      success: false,
      field: 'nickname',
    })
    expect(await acceptCardAndJoinAction(m.code, 'goalkeeper', 'Pato')).toMatchObject({
      success: true,
      status: 'starter',
    })
    const roster = await getMatchdayRoster(fresh.id, m.code)
    expect(roster.find((r) => r.isMe)).toMatchObject({ displayName: 'Pato', role: 'goalkeeper' })
    const card = await adminSql()<{ terms_version: string }[]>`
      SELECT terms_version FROM rival_player_cards WHERE player_id = ${fresh.id}
    `
    expect(card[0]?.terms_version).toBe(RIVAL_CARD_TERMS_VERSION)
  })

  it('arquero con los dos arcos ocupados: gk_full', async () => {
    const org = await player()
    const m = await createMatchday(org.id, true, casual({ creatorRole: 'goalkeeper' }))
    await joinMatchday((await player()).id, m.code, 'goalkeeper')
    const p = await player()
    asPlayer(p)
    expect(await joinMatchdayAction(m.code, 'goalkeeper')).toMatchObject({
      success: false,
      code: 'gk_full',
    })
  })
})

// ─── 6. La app no toca las tablas ────────────────────────────────────────

describe('6. acceso', () => {
  it('con contexto de jugador, un SELECT directo a las tablas nuevas da permiso denegado', async () => {
    const a = await player()
    const e = await caught(
      withPlayerContext(a.id, (tx) => tx.execute(drizzleSql`SELECT 1 FROM rival_player_cards`)),
    )
    const code =
      (e as { cause?: { code?: string }; code?: string }).cause?.code ??
      (e as { code?: string }).code
    expect(code).toBe('42501')
  })
})

// ─── 7. Baja de cuenta ───────────────────────────────────────────────────

describe('7. baja de cuenta', () => {
  it('anonymizePlayer libera su lugar, sube el banco, cancela sus partidos y borra el apodo', async () => {
    const leaving = await player()
    const own = await createMatchday(leaving.id, true, casual())
    const org = await player()
    const m = await createMatchday(org.id, true, casual({ format: 4, maxStarters: 8 }))
    await joinMatchday(leaving.id, m.code, 'field')
    for (let i = 0; i < 6; i++) await joinMatchday((await player()).id, m.code, 'field')
    const waiting = await player()
    expect((await joinMatchday(waiting.id, m.code, 'field')).status).toBe('bench')

    await anonymizePlayer(leaving.id)

    expect((await getMatchdayPublic(own.code, null))?.status).toBe('canceled')
    const roster = await getMatchdayRoster(waiting.id, m.code)
    expect(roster.find((r) => r.isMe)?.status).toBe('starter')
    expect(roster).toHaveLength(8)
    const card = await adminSql()`SELECT 1 FROM rival_player_cards WHERE player_id = ${leaving.id}`
    expect(card).toHaveLength(0)
  })
})

// ─── 8. Invitados ────────────────────────────────────────────────────────

const guest = (
  name: string,
  o: Partial<{
    relation: 'friend' | 'family' | 'teammate' | 'guest'
    role: 'field' | 'goalkeeper'
  }> = {},
) => ({
  name,
  relation: o.relation ?? 'friend',
  role: o.role ?? 'field',
})

async function guestEntry(viewer: string, code: string, name: string) {
  const e = (await getMatchdayRoster(viewer, code)).find(
    (r) => r.origin === 'guest' && r.displayName === name,
  )
  expect(e, `invitado ${name}`).toBeTruthy()
  return e!
}

describe('8. invitados', () => {
  it('solo quien está anotado, hasta 3; se ve "Familiar de <apodo>" y con la cancha llena va al banco', async () => {
    const org = await player()
    const m = await createMatchday(org.id, true, casual({ format: 4, maxStarters: 8 }))
    const outsider = await player()
    await rejectsRival('rival_guest_host_required', addGuest(outsider.id, m.code, guest('Rahul')))

    const host = await player()
    await joinMatchday(host.id, m.code, 'field')
    expect(await addGuest(host.id, m.code, guest('Rahul', { relation: 'family' }))).toEqual({
      status: 'starter',
    })
    await addGuest(host.id, m.code, guest('Beto'))
    await addGuest(host.id, m.code, guest('Cacho'))
    await rejectsRival('rival_guest_limit', addGuest(host.id, m.code, guest('Dani')))

    const rahul = await guestEntry(host.id, m.code, 'Rahul')
    expect(rahul).toMatchObject({
      guestRelation: 'family',
      hostName: nickOf(host.id),
      isMyGuest: true,
      canRemove: true,
      canRevert: false,
      canClaim: false,
    })
    // Quien gestiona también puede sacarlo; un tercero anotado no.
    expect((await guestEntry(org.id, m.code, 'Rahul')).canRemove).toBe(true)
    const third = await player()
    await joinMatchday(third.id, m.code, 'field')
    expect((await guestEntry(third.id, m.code, 'Rahul')).canRemove).toBe(false)

    // 7 en cancha (org, host, 3 invitados, third + 1): el siguiente invitado de otro va al banco.
    await joinMatchday((await player()).id, m.code, 'field')
    const late = await player()
    await joinMatchday(late.id, m.code, 'field')
    expect((await getMatchdayPublic(m.code, null))?.startersCount).toBe(8)
    expect(await addGuest(late.id, m.code, guest('Eze'))).toEqual({ status: 'bench' })
  })

  it('un nombre inválido o un vínculo fuera del enum no entran (action y base)', async () => {
    const org = await player()
    const m = await createMatchday(org.id, true, casual())
    asPlayer(org)
    expect(
      await addGuestAction(m.code, { name: '   ', relation: 'friend', role: 'field' }),
    ).toMatchObject({ success: false, field: 'name' })
    expect(
      await addGuestAction(m.code, { name: 'X'.repeat(19), relation: 'friend', role: 'field' }),
    ).toMatchObject({ success: false, field: 'name' })
    expect(
      await addGuestAction(m.code, { name: 'Rahul', relation: 'novio', role: 'field' }),
    ).toMatchObject({ success: false, field: 'relation' })
    await rejectsRival(
      'rival_invalid_input',
      addGuest(org.id, m.code, { name: 'Rahul', relation: 'novio' as never, role: 'field' }),
    )
    expect(
      await addGuestAction(m.code, { name: ' Rahul ', relation: 'friend', role: 'field' }),
    ).toMatchObject({ success: true, status: 'starter' })
    expect((await guestEntry(org.id, m.code, 'Rahul')).displayName).toBe('Rahul')
  })

  it('sacar a un invitado: el anfitrión o quien gestiona; sube el banco y encola el mail', async () => {
    const org = await player()
    const m = await createMatchday(org.id, true, casual({ format: 4, maxStarters: 8 }))
    const host = await player()
    await joinMatchday(host.id, m.code, 'field')
    await addGuest(host.id, m.code, guest('Rahul'))
    for (let i = 0; i < 5; i++) await joinMatchday((await player()).id, m.code, 'field')
    const waiting = await player()
    expect((await joinMatchday(waiting.id, m.code, 'field')).status).toBe('bench')

    const rahul = await guestEntry(host.id, m.code, 'Rahul')
    const stranger = await player()
    await rejectsRival(
      'rival_forbidden_transition',
      removeGuest(stranger.id, m.code, rahul.entryId),
    )
    h.bossSend.mockClear()
    expect(await removeGuest(org.id, m.code, rahul.entryId)).toEqual({
      promoted: [nickOf(waiting.id)],
    })
    expect(sentJobs()).toHaveLength(1)
    expect((await getMatchdayRoster(waiting.id, m.code)).find((r) => r.isMe)?.status).toBe(
      'starter',
    )
    await rejectsRival('rival_not_found', removeGuest(host.id, m.code, rahul.entryId))
  })

  it('reclamar: se queda con la misma ficha; uno anotado o un segundo reclamo no pueden', async () => {
    const org = await player()
    const m = await createMatchday(org.id, true, casual({ format: 4, maxStarters: 8 }))
    const host = await player()
    await joinMatchday(host.id, m.code, 'field')
    await addGuest(host.id, m.code, guest('Rahul', { role: 'goalkeeper' }))
    const before = await guestEntry(host.id, m.code, 'Rahul')

    // Quien ya está anotado no ve "reclamar" ni puede hacerlo.
    expect(before.canClaim).toBe(false)
    await rejectsRival('rival_already_in', claimGuest(host.id, m.code, before.entryId))

    const rahulAccount = await player()
    const seen = await guestEntry(rahulAccount.id, m.code, 'Rahul')
    expect(seen.canClaim).toBe(true)
    expect(await claimGuest(rahulAccount.id, m.code, seen.entryId)).toEqual({ status: 'starter' })

    const after = (await getMatchdayRoster(rahulAccount.id, m.code)).find((r) => r.isMe)!
    expect(after).toMatchObject({
      entryId: before.entryId,
      origin: 'guest',
      role: 'goalkeeper',
      claimed: true,
      displayName: nickOf(rahulAccount.id),
    })
    expect((await getMatchdayPublic(m.code, null))?.startersCount).toBe(3)

    const other = await player()
    await rejectsRival('rival_guest_taken', claimGuest(other.id, m.code, before.entryId))
    // El anfitrión ya no puede sacarlo (reclamado), pero sí revertirlo.
    const fromHost = await guestEntry(host.id, m.code, after.displayName)
    expect(fromHost).toMatchObject({ canRemove: false, canRevert: true })
  })

  it('reclamar en un Fijo lo suma como miembro', async () => {
    const admin = await player()
    const m = await createMatchday(admin.id, true, casual({ kind: 'fijo', startsAt: slot(96) }))
    await addGuest(admin.id, m.code, guest('Rahul'))
    const rahulAccount = await player()
    expect(await listMyFijos(rahulAccount.id)).toHaveLength(0)
    const e = await guestEntry(rahulAccount.id, m.code, 'Rahul')
    await claimGuest(rahulAccount.id, m.code, e.entryId)
    expect(await listMyFijos(rahulAccount.id)).toHaveLength(1)
  })

  it('revertir: con el anfitrión adentro vuelve a invitado; sin él, el lugar se libera y sube el banco', async () => {
    const org = await player()
    const m = await createMatchday(org.id, true, casual({ format: 4, maxStarters: 8 }))
    const host = await player()
    await joinMatchday(host.id, m.code, 'field')
    await addGuest(host.id, m.code, guest('Rahul'))
    await addGuest(host.id, m.code, guest('Beto'))
    const wrong = await player()
    const rahul = await guestEntry(wrong.id, m.code, 'Rahul')
    await claimGuest(wrong.id, m.code, rahul.entryId)

    await rejectsRival(
      'rival_forbidden_transition',
      revertGuestClaim(wrong.id, m.code, rahul.entryId),
    )
    expect(await revertGuestClaim(host.id, m.code, rahul.entryId)).toEqual({ promoted: [] })
    const back = await guestEntry(host.id, m.code, 'Rahul')
    expect(back).toMatchObject({ entryId: rahul.entryId, claimed: false, canRemove: true })
    expect((await getMatchdayRoster(wrong.id, m.code)).some((r) => r.isMe)).toBe(false)

    // Beto lo reclama, el anfitrión se baja (sus invitados sin reclamar se van con él) y el banco
    // espera. Quien gestiona revierte a Beto: sin anfitrión, el lugar se libera.
    const beto = await player()
    const betoEntry = await guestEntry(beto.id, m.code, 'Beto')
    await claimGuest(beto.id, m.code, betoEntry.entryId)
    for (let i = 0; i < 4; i++) await joinMatchday((await player()).id, m.code, 'field')
    const waiting = await player()
    expect((await joinMatchday(waiting.id, m.code, 'field')).status).toBe('bench')
    const leave = await leaveMatchday(host.id, m.code)
    // Se van el anfitrión y Rahul (sin reclamar): quedan dos lugares y el único del banco sube.
    expect(leave.promoted).toEqual([nickOf(waiting.id)])
    const late = await player()
    expect((await joinMatchday(late.id, m.code, 'field')).status).toBe('starter')
    const waiting2 = await player()
    expect((await joinMatchday(waiting2.id, m.code, 'field')).status).toBe('bench')
    h.bossSend.mockClear()
    expect(await revertGuestClaim(org.id, m.code, betoEntry.entryId)).toEqual({
      promoted: [nickOf(waiting2.id)],
    })
    expect(sentJobs()).toHaveLength(1)
    expect(
      (await getMatchdayRoster(org.id, m.code)).some((r) => r.entryId === betoEntry.entryId),
    ).toBe(false)
  })

  it('actions: sin sesión no_session; reclamar sin apodo pide la carta y la hoja reclama en un toque', async () => {
    const org = await player()
    const m = await createMatchday(org.id, true, casual())
    await addGuest(org.id, m.code, guest('Rahul'))
    const e = await guestEntry(org.id, m.code, 'Rahul')
    expect(await claimGuestAction(m.code, e.entryId)).toMatchObject({
      success: false,
      code: 'no_session',
    })
    expect(await removeGuestAction(m.code, 'no-es-uuid')).toMatchObject({ success: false })

    const fresh = await player(false)
    asPlayer(fresh)
    expect(await claimGuestAction(m.code, e.entryId)).toMatchObject({
      success: false,
      code: 'welcome_required',
    })
    expect(await acceptCardAndClaimAction(m.code, e.entryId, 'Rahul')).toMatchObject({
      success: true,
      status: 'starter',
    })
    const other = await player()
    asPlayer(other)
    expect(await claimGuestAction(m.code, e.entryId)).toMatchObject({
      success: false,
      code: 'taken',
    })
  })

  it('con la lista vacía las actions de invitados rechazan', async () => {
    const org = await player()
    const m = await createMatchday(org.id, true, casual())
    vi.stubEnv('RIVAL_V2_ALLOWLIST', '')
    asPlayer(org)
    expect(
      await addGuestAction(m.code, { name: 'Rahul', relation: 'friend', role: 'field' }),
    ).toMatchObject({ success: false })
    const roster = await adminSql()<{ n: number }[]>`
      SELECT count(*)::int AS n FROM rival_matchday_entries e
      JOIN rival_matchdays d ON d.id = e.matchday_id
      WHERE d.invite_code = ${m.code} AND e.origin = 'guest'
    `
    expect(roster[0]?.n).toBe(0)
  })
})

// ─── 9. Puente en la reserva confirmada ─────────────────────────────────

describe('9. puente de la reserva confirmada', () => {
  const ref = (b: { id: string; startsAt: Date }) => ({ id: b.id, tenantId, startsAt: b.startsAt })

  it('sin partido: "none" para quien está en la lista; null para quien no y no tiene Fijo', async () => {
    const a = await player()
    const b = await booking(a.id)
    expect(await getBookingBridge(a.id, true, ref(b))).toEqual({ kind: 'none' })
    expect(await getBookingBridge(a.id, false, ref(b))).toBeNull()
  })

  it('miembro de un Fijo fuera de la lista: "none" solo si el turno cae en el día y hora del Fijo', async () => {
    const admin = await player()
    const member = await player()
    const b = await booking(member.id)
    // Un Fijo en el día y la hora del turno del miembro.
    const m = await createMatchday(admin.id, true, casual({ kind: 'fijo', startsAt: b.startsAt }))
    await joinMatchday(member.id, m.code, 'field')
    expect(await getBookingBridge(member.id, false, ref(b))).toEqual({ kind: 'none' })
    // Otro turno, a otra hora: no es fecha del Fijo.
    const other = await booking(member.id)
    expect(await getBookingBridge(member.id, false, ref(other))).toBeNull()
  })

  it('con partido nuevo: el cupo real; si se cancela, vuelve a "none"', async () => {
    const a = await player()
    const b = await booking(a.id)
    const md = await createMatchday(
      a.id,
      true,
      casual({ bookingId: b.id, tenantId: null, startsAt: null, format: null }),
    )
    await joinMatchday((await player()).id, md.code, 'field')
    const bridge = await getBookingBridge(a.id, true, ref(b))
    expect(bridge?.kind).toBe('matchday')
    if (bridge?.kind !== 'matchday') throw new Error('esperaba matchday')
    expect(bridge.match).toMatchObject({ code: md.code, startersCount: 2, maxStarters: 10 })
    await cancelMatchday(a.id, md.code)
    expect(await getBookingBridge(a.id, true, ref(b))).toEqual({ kind: 'none' })
  })

  it('con partido de v1: el código de ese', async () => {
    const a = await player()
    await acceptRivalWelcome(a.id, { firstName: 'Nico', position: 'midfielder', zone: 'Luján' })
    const b = await booking(a.id)
    const v1 = await createMatch(
      a.id,
      createRivalMatchSchema.parse({
        tenantId,
        startsAt: b.startsAt.toISOString(),
        format: 5,
        level: 'parejo',
        bookingId: b.id,
      }),
    )
    expect(await getBookingBridge(a.id, true, ref(b))).toEqual({
      kind: 'v1',
      code: v1.inviteCode,
    })
    // Quien no puede armar (fuera de la lista y sin Fijo) ve la pantalla de siempre.
    expect(await getBookingBridge(a.id, false, ref(b))).toBeNull()
  })

  it('la reserva de otro no muestra su partido; un complejo oculto tampoco', async () => {
    const a = await player()
    const b = await booking(a.id)
    await createMatchday(
      a.id,
      true,
      casual({ bookingId: b.id, tenantId: null, startsAt: null, format: null }),
    )
    // La reserva de otro: aunque esté en la lista, no ve el partido ajeno (la base no lo devuelve).
    const stranger = await player()
    expect(await getBookingBridge(stranger.id, true, ref(b))).toEqual({ kind: 'none' })
    await adminSql()`UPDATE tenants SET marketplace_visible = false WHERE id = ${tenantId}`
    try {
      expect(await getBookingBridge(a.id, true, ref(b))).toBeNull()
      // Sin partido tampoco ofrece armar: crearlo daría rival_tenant_unavailable.
      expect(await getBookingBridge(a.id, true, ref(await booking(a.id)))).toBeNull()
    } finally {
      await adminSql()`UPDATE tenants SET marketplace_visible = true WHERE id = ${tenantId}`
    }
  })
})
