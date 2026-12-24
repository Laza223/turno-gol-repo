/**
 * RIVAL Fase 1, Sprint 1 — capa de base de datos (migr. 130), medida con el ROL
 * REAL de la app (`turnogol_app`, sin BYPASSRLS) por `withPlayerContext`.
 *
 * Las cinco tablas nuevas son deny-all para la app: todo pasa por las funciones
 * SECURITY DEFINER `rival_md_*`. Por eso la única barrera es lo que esas
 * funciones validan, y por eso se mide con el rol real: como superusuario un
 * SELECT directo a las tablas daría verde sin probar nada.
 *
 * Mismo arnés que `rival-db-app-role.test.ts` (LOGIN del rol mientras dura el
 * archivo, siembra por el pool admin, pool ancho para que las carreras choquen
 * en el lock de Postgres y no en la cola del pool). Cada rechazo lleva su
 * control: la misma operación hecha por quien SÍ puede.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sql as drizzleSql, type SQL } from 'drizzle-orm'
import { closeSql, getDb, getSql, getWorkerSql, withPlayerContext } from '@/shared/db/client'
import { rivalErrorCode } from '@/shared/db/pg-errors'
import { adminSql } from '../helpers/admin-db'
import {
  cleanupAll,
  createTestPlayer,
  createTestStaffUser,
  createTestTenant,
} from '../helpers/tenant'
import { insertBan, insertBooking, insertCourt } from '../helpers/factories'

const APP_TEST_PASSWORD = 'turnogol_app_rival_md'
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

/** Corre una sentencia como `playerId` (null = sin ningún contexto). */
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

/** Jugador con carta aceptada (lo normal para anotarse). */
async function player(withCard = true): Promise<string> {
  const id = (await createTestPlayer(adminSql())).id
  if (withCard) await acceptCard(id, `J${id.slice(0, 6)}`)
  return id
}

function acceptCard(p: string, nickname: string, version = TERMS): Promise<Row[]> {
  return q(p, drizzleSql`SELECT rival_card_accept(${nickname}, ${version})`)
}

type CreateOpts = {
  kind?: 'casual' | 'fijo'
  fijoId?: string | null
  bookingId?: string | null
  hours?: number
  /** Hora exacta (gana sobre `hours`): dos altas que tienen que chocar usan la misma. */
  startsAt?: Date
  format?: number
  maxStarters?: number
  role?: 'field' | 'goalkeeper' | 'none'
  tenant?: string
}

async function create(
  actor: string,
  o: CreateOpts = {},
): Promise<{ id: string; code: string; created: boolean }> {
  const format = o.format ?? 5
  const startsAt = o.startsAt ?? slot(o.hours ?? 48)
  const rows = await q(
    actor,
    drizzleSql`SELECT * FROM rival_md_create(
      ${o.tenant ?? tenantId}::uuid, ${o.kind ?? 'casual'}, ${o.fijoId ?? null}::uuid,
      ${o.bookingId ?? null}::uuid,
      ${startsAt.toISOString()}::timestamptz, ${format}::int,
      ${o.maxStarters ?? format * 2}::int, ${o.role ?? 'field'})`,
  )
  const r = rows[0]!
  return { id: String(r.matchday_id), code: String(r.invite_code), created: r.created === true }
}

async function join(actor: string, code: string, role: 'field' | 'goalkeeper' = 'field') {
  const rows = await q(actor, drizzleSql`SELECT * FROM rival_md_join(${code}, ${role})`)
  return rows[0] as { entry_id: string; status: string; joined: boolean }
}

async function leave(actor: string, code: string): Promise<Row[]> {
  return q(actor, drizzleSql`SELECT * FROM rival_md_leave(${code})`)
}

async function addGuest(
  actor: string,
  code: string,
  name: string,
  role: 'field' | 'goalkeeper' = 'field',
) {
  const rows = await q(
    actor,
    drizzleSql`SELECT * FROM rival_md_add_guest(${code}, ${name}, 'friend', ${role})`,
  )
  return rows[0] as { entry_id: string; status: string }
}

async function pub(actor: string | null, code: string): Promise<Row> {
  const rows = await q(actor, drizzleSql`SELECT * FROM rival_md_public(${code})`)
  return rows[0]!
}

/** Lo que hay en la base, leído como superusuario (para afirmar invariantes). */
async function entries(matchdayId: string) {
  return adminSql()<
    Array<{ id: string; status: string; role: string; queue_seq: number; player_id: string | null }>
  >`SELECT id, status, role, queue_seq, player_id FROM rival_matchday_entries
    WHERE matchday_id = ${matchdayId} ORDER BY queue_seq`
}

async function counters(matchdayId: string) {
  const r = await adminSql()<
    Array<{ starters_count: number; goalkeepers_count: number; max_starters: number }>
  >`SELECT starters_count, goalkeepers_count, max_starters FROM rival_matchdays WHERE id = ${matchdayId}`
  return r[0]!
}

/** Llena un partido hasta `n` titulares (contando al creador). */
async function fill(code: string, n: number): Promise<string[]> {
  const ps: string[] = []
  for (let i = 0; i < n; i++) {
    const p = await player()
    await join(p, code)
    ps.push(p)
  }
  return ps
}

async function myBooking(owner: string, date: string, status = 'confirmed'): Promise<string> {
  return insertBooking(adminSql(), { tenantId, courtId, playerId: owner, date, status })
}

/** Dentro de `hours` horas, redondeado al minuto (como un turno real). */
function slot(hours: number): Date {
  const d = new Date(Date.now() + hours * 3_600_000)
  d.setUTCSeconds(0, 0)
  return d
}

function futureDate(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)
}

// ─── 1. Acceso ───────────────────────────────────────────────────────────

describe('1. la app no toca las tablas: solo las funciones', () => {
  const tables = [
    'rival_player_cards',
    'rival_card_awards',
    'rival_fijos',
    'rival_fijo_members',
    'rival_matchdays',
    'rival_matchday_entries',
  ]

  it.for(tables)(
    '%s: SELECT e INSERT directos dan error de permiso, con y sin contexto',
    async (t) => {
      const p = await player()
      for (const actor of [p, null]) {
        await rejectsPermission(
          q(actor, drizzleSql`SELECT 1 FROM ${drizzleSql.identifier(t)} LIMIT 1`),
        )
        await rejectsPermission(
          q(actor, drizzleSql`DELETE FROM ${drizzleSql.identifier(t)} WHERE false`),
        )
      }
    },
  )

  it('los helpers internos y la baja de cuenta no son ejecutables por la app', async () => {
    const p = await player()
    await rejectsPermission(q(p, drizzleSql`SELECT * FROM rival_md_settle(gen_random_uuid())`))
    await rejectsPermission(q(p, drizzleSql`SELECT rival_md_recount(gen_random_uuid())`))
    await rejectsPermission(q(p, drizzleSql`SELECT rival_md_release_player(${p}::uuid)`))
    // Control: la lectura pública sí es ejecutable.
    await expect(q(p, drizzleSql`SELECT * FROM rival_md_public('XXXXXXXXXXXX')`)).resolves.toEqual(
      [],
    )
  })

  it('toda escritura exige sesión de jugador', async () => {
    await rejectsRival(
      'rival_no_session',
      q(null, drizzleSql`SELECT rival_card_accept('Pepe', ${TERMS})`),
    )
    await rejectsRival(
      'rival_no_session',
      q(null, drizzleSql`SELECT * FROM rival_md_join('XXXXXXXXXXXX', 'field')`),
    )
    await rejectsRival(
      'rival_no_session',
      q(null, drizzleSql`SELECT * FROM rival_md_roster('XXXXXXXXXXXX')`),
    )
  })
})

// ─── 2. Altas simultáneas ────────────────────────────────────────────────

describe('2. un solo partido por reserva y por fecha de Fijo', () => {
  it('6 altas a la vez sobre la misma reserva → un partido', async () => {
    const owner = await player()
    const bookingId = await myBooking(owner, futureDate(5))
    const results = await Promise.all(Array.from({ length: 6 }, () => create(owner, { bookingId })))
    expect(new Set(results.map((r) => r.id)).size).toBe(1)
    expect(results.filter((r) => r.created)).toHaveLength(1)
    // Hora y formato salen de la reserva, no de lo que mandó el cliente.
    const [row] = await adminSql()<Array<{ booking_linked: boolean; format: number }>>`
      SELECT booking_linked, format FROM rival_matchdays WHERE id = ${results[0]!.id}`
    expect(row).toEqual({ booking_linked: true, format: 5 })
  })

  it('dos miembros arman la misma fecha del Fijo a la vez → un partido', async () => {
    const a = await player()
    const b = await player()
    const first = await create(a, { kind: 'fijo', hours: 30 })
    await join(b, first.code)
    const [{ fijo_id: fijoId }] = (await adminSql()`
      SELECT fijo_id FROM rival_matchdays WHERE id = ${first.id}`) as unknown as Array<{
      fijo_id: string
    }>
    const next = slot(30 + 168)
    const both = await Promise.all([
      create(a, { kind: 'fijo', fijoId, startsAt: next }),
      create(b, { kind: 'fijo', fijoId, startsAt: next }),
    ])
    expect(both[0]!.id).toBe(both[1]!.id)
    expect(both.filter((r) => r.created)).toHaveLength(1)
  })

  it('la reserva tiene que ser propia y confirmada', async () => {
    const owner = await player()
    const other = await player()
    const bookingId = await myBooking(owner, futureDate(6))
    await rejectsRival('rival_booking_mismatch', create(other, { bookingId }))
    const pending = await myBooking(owner, futureDate(7), 'pending_payment')
    await rejectsRival('rival_booking_mismatch', create(owner, { bookingId: pending }))
    // Control: el dueño con la confirmada.
    expect((await create(owner, { bookingId })).created).toBe(true)
  })

  it('un complejo inexistente da rival_tenant_unavailable, no un error crudo', async () => {
    const a = await player()
    await rejectsRival(
      'rival_tenant_unavailable',
      create(a, { tenant: '00000000-0000-4000-8000-000000000000' }),
    )
  })

  it('tope de 3 partidos abiertos por creador', async () => {
    const a = await player()
    for (const h of [20, 21, 22]) await create(a, { hours: h })
    await rejectsRival('rival_limit_active', create(a, { hours: 23 }))
  })

  it('cupo fuera de rango y partido en el pasado se rechazan', async () => {
    const a = await player()
    await rejectsRival('rival_invalid_input', create(a, { format: 5, maxStarters: 15 }))
    await rejectsRival('rival_invalid_input', create(a, { format: 5, maxStarters: 9 }))
    await rejectsRival('rival_expired', create(a, { hours: -1 }))
  })
})

// ─── 3. Cupo y banco ─────────────────────────────────────────────────────

describe('3. cupo duro y banco ordenado', () => {
  it('8 "Voy" sobre el último lugar → 1 titular y 7 al banco, orden único', async () => {
    const org = await player()
    const m = await create(org, { format: 4 }) // cupo 8, el creador adentro
    await fill(m.code, 6) // 7/8
    const racers = await Promise.all(Array.from({ length: 8 }, () => player()))
    const results = await Promise.all(racers.map((p) => join(p, m.code)))
    expect(results.filter((r) => r.status === 'starter')).toHaveLength(1)
    expect(results.filter((r) => r.status === 'bench')).toHaveLength(7)

    const rows = await entries(m.id)
    expect(rows.filter((r) => r.status === 'starter')).toHaveLength(8)
    const seqs = rows.map((r) => r.queue_seq)
    expect(new Set(seqs).size).toBe(seqs.length)
    expect(await counters(m.id)).toMatchObject({ starters_count: 8, max_starters: 8 })
  })

  it('anotarse dos veces es idempotente', async () => {
    const org = await player()
    const m = await create(org)
    const p = await player()
    const [a, b] = await Promise.all([join(p, m.code), join(p, m.code)])
    expect([a.joined, b.joined].sort()).toEqual([false, true])
    expect((await entries(m.id)).filter((r) => r.player_id === p)).toHaveLength(1)
  })
})

// ─── 4. Ascenso ──────────────────────────────────────────────────────────

describe('4. el banco sube hasta llenar', () => {
  it('se baja un titular con 2 invitados titulares y banco de 4 → suben 3', async () => {
    const org = await player()
    const m = await create(org, { format: 4 }) // cupo 8
    const host = await player()
    await join(host, m.code)
    await addGuest(host, m.code, 'Primo')
    await addGuest(host, m.code, 'Cuñado')
    await fill(m.code, 4) // org + anfitrión + 2 invitados + 4 = 8/8
    const bench = await Promise.all([1, 2, 3, 4].map(() => player()))
    for (const p of bench) expect((await join(p, m.code)).status).toBe('bench')

    const promoted = await leave(host, m.code)
    expect(promoted.map((r) => r.player_id)).toEqual(bench.slice(0, 3))
    const rows = await entries(m.id)
    expect(rows.filter((r) => r.status === 'starter')).toHaveLength(8)
    expect(rows.filter((r) => r.status === 'bench').map((r) => r.player_id)).toEqual([bench[3]])
    expect(await counters(m.id)).toMatchObject({ starters_count: 8 })
  })

  it('el ascenso saltea al baneado del complejo', async () => {
    const org = await player()
    const m = await create(org, { format: 4 })
    const leaver = await player()
    await join(leaver, m.code)
    await fill(m.code, 6)
    const banned = await player()
    const next = await player()
    await join(banned, m.code)
    await join(next, m.code)
    // Ban manual del complejo (banned_by = un staff): el que frena RIVAL.
    const staff = await createTestStaffUser(adminSql())
    await insertBan(adminSql(), { tenantId, playerId: banned, bannedBy: staff.id })

    const promoted = await leave(leaver, m.code)
    expect(promoted.map((r) => r.player_id)).toEqual([next])
  })

  it('un arquero que sube con los dos arcos ocupados entra como jugador', async () => {
    const org = await player()
    const m = await create(org, { format: 4 })
    const leaver = await player()
    await join(leaver, m.code)
    const gk1 = await player()
    const gk2 = await player()
    await join(gk1, m.code, 'goalkeeper')
    await join(gk2, m.code, 'goalkeeper')
    await fill(m.code, 4) // 8/8
    const gk3 = await player()
    expect((await join(gk3, m.code, 'goalkeeper')).status).toBe('bench')

    await leave(leaver, m.code)
    const row = (await entries(m.id)).find((r) => r.player_id === gk3)!
    expect(row).toMatchObject({ status: 'starter', role: 'field' })
    expect(await counters(m.id)).toMatchObject({ goalkeepers_count: 2, starters_count: 8 })
  })
})

// ─── 5. Carreras mezcladas ───────────────────────────────────────────────

describe('5. sin deadlocks', () => {
  it('bajas y altas simultáneas dejan los contadores iguales al plantel', async () => {
    const org = await player()
    const m = await create(org, { format: 4 })
    const inside = await fill(m.code, 7) // 8/8
    const newcomers = await Promise.all([1, 2, 3, 4, 5].map(() => player()))
    await Promise.all([
      ...inside.slice(0, 4).map((p) => leave(p, m.code)),
      ...newcomers.map((p) => join(p, m.code)),
    ])
    const rows = await entries(m.id)
    const starters = rows.filter((r) => r.status === 'starter').length
    expect(starters).toBe(8)
    expect(await counters(m.id)).toMatchObject({ starters_count: starters })
  })

  it('un "Voy" contra la baja de esa cuenta: los dos terminan', async () => {
    const org = await player()
    const m = await create(org)
    const p = await player()
    const release = adminSql().begin(async (tx) => {
      // El rol del worker real: en CI `getWorkerSql()` cae al rol web (WORKER_DATABASE_URL no está),
      // y la función solo tiene EXECUTE para `turnogol_worker`. Así se prueba también ese grant.
      await tx`SET LOCAL ROLE turnogol_worker`
      await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`player-removal:${p}`}, 0))`
      await tx`SELECT rival_md_release_player(${p}::uuid)`
    })
    const outcome = await Promise.allSettled([join(p, m.code), release])
    expect(outcome[1]!.status).toBe('fulfilled')
    // Si el Voy entró antes, la baja lo sacó; si entró después, falló por no tener carta.
    if (outcome[0]!.status === 'rejected') {
      expect(rivalErrorCode(outcome[0]!.reason)).toBe('rival_welcome_required')
    }
    expect((await entries(m.id)).filter((r) => r.player_id === p)).toHaveLength(0)
  })
})

// ─── 6. Arqueros ─────────────────────────────────────────────────────────

describe('6. máximo dos arqueros titulares', () => {
  it('4 arqueros a la vez → 2 adentro y 2 rival_gk_full', async () => {
    const org = await player()
    const m = await create(org)
    const gks = await Promise.all([1, 2, 3, 4].map(() => player()))
    const results = await Promise.allSettled(gks.map((p) => join(p, m.code, 'goalkeeper')))
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(2)
    const codes = results
      .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
      .map((r) => rivalErrorCode(r.reason))
    expect(codes).toEqual(['rival_gk_full', 'rival_gk_full'])
    expect(await counters(m.id)).toMatchObject({ goalkeepers_count: 2 })
    // Control: como jugador entra.
    expect((await join(gks[3]!, m.code)).status).toBe('starter')
  })
})

// ─── 7. Invitados ────────────────────────────────────────────────────────

describe('7. invitados: anotar, reclamar y revertir', () => {
  it('solo anota quien ya está, y hasta 3', async () => {
    const org = await player()
    const m = await create(org)
    const outsider = await player()
    await rejectsRival('rival_guest_host_required', addGuest(outsider, m.code, 'Tito'))
    for (const n of ['Uno', 'Dos', 'Tres']) await addGuest(org, m.code, n)
    await rejectsRival('rival_guest_limit', addGuest(org, m.code, 'Cuatro'))
  })

  it('dos reclamos del mismo invitado → uno gana, el otro rival_guest_taken', async () => {
    const org = await player()
    const m = await create(org)
    const guest = await addGuest(org, m.code, 'Rulo')
    const [x, y] = await Promise.all([player(), player()])
    const results = await Promise.allSettled(
      [x, y].map((p) =>
        q(p, drizzleSql`SELECT * FROM rival_md_claim_guest(${m.code}, ${guest.entry_id}::uuid)`),
      ),
    )
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    const rejected = results.find((r): r is PromiseRejectedResult => r.status === 'rejected')!
    expect(rivalErrorCode(rejected.reason)).toBe('rival_guest_taken')
    // Misma fila: conserva el orden de llegada.
    const row = (await entries(m.id)).find((r) => r.id === guest.entry_id)!
    expect(row.player_id).not.toBeNull()
    expect(row.queue_seq).toBe(2)
  })

  it('revierte el anfitrión o quien gestiona; nadie más', async () => {
    const org = await player()
    const m = await create(org)
    const host = await player()
    await join(host, m.code)
    const guest = await addGuest(host, m.code, 'Negro')
    const claimer = await player()
    await q(
      claimer,
      drizzleSql`SELECT * FROM rival_md_claim_guest(${m.code}, ${guest.entry_id}::uuid)`,
    )
    const stranger = await player()
    await join(stranger, m.code)
    await rejectsRival(
      'rival_forbidden_transition',
      q(
        stranger,
        drizzleSql`SELECT * FROM rival_md_revert_claim(${m.code}, ${guest.entry_id}::uuid)`,
      ),
    )
    await q(
      host,
      drizzleSql`SELECT * FROM rival_md_revert_claim(${m.code}, ${guest.entry_id}::uuid)`,
    )
    const row = (await entries(m.id)).find((r) => r.id === guest.entry_id)!
    expect(row.player_id).toBeNull()
  })

  it('si el anfitrión se baja, sus invitados sin reclamar se bajan con él', async () => {
    const org = await player()
    const m = await create(org)
    const host = await player()
    await join(host, m.code)
    await addGuest(host, m.code, 'A')
    await addGuest(host, m.code, 'B')
    await leave(host, m.code)
    expect(await entries(m.id)).toHaveLength(1) // solo el organizador
  })
})

// ─── 8. El turno vinculado cambia del lado del complejo ──────────────────

describe('8. reserva cancelada, movida o borrada', () => {
  it('cancelada: nadie se anota, pero bajarse y cancelar andan', async () => {
    const owner = await player()
    const bookingId = await myBooking(owner, futureDate(8))
    const m = await create(owner, { bookingId })
    const inside = await player()
    await join(inside, m.code)
    await adminSql()`UPDATE bookings SET status = 'canceled_refunded' WHERE id = ${bookingId}`

    expect((await pub(null, m.code)).booking_state).toBe('lost')
    await rejectsRival('rival_booking_lost', join(await player(), m.code))
    await leave(inside, m.code)
    await q(owner, drizzleSql`SELECT rival_md_cancel(${m.code})`)
    expect((await pub(null, m.code)).status).toBe('canceled')
  })

  it('movida: La cancha muestra la hora nueva', async () => {
    const owner = await player()
    const bookingId = await myBooking(owner, futureDate(9))
    const m = await create(owner, { bookingId })
    await adminSql()`UPDATE bookings SET starts_at = starts_at + interval '2 hours',
      ends_at = ends_at + interval '2 hours' WHERE id = ${bookingId}`
    const [b] =
      (await adminSql()`SELECT starts_at FROM bookings WHERE id = ${bookingId}`) as unknown as Array<{
        starts_at: Date
      }>
    const view = await pub(null, m.code)
    expect(view.booking_state).toBe('verified')
    expect(new Date(String(view.starts_at)).getTime()).toBe(b!.starts_at.getTime())
  })

  it('borrada: el partido queda como turno cancelado, sin romper el borrado', async () => {
    const owner = await player()
    const bookingId = await myBooking(owner, futureDate(10))
    const m = await create(owner, { bookingId })
    await adminSql()`DELETE FROM bookings WHERE id = ${bookingId}`
    expect((await pub(null, m.code)).booking_state).toBe('lost')
  })
})

// ─── 9. Convivencia con v1 ───────────────────────────────────────────────

describe('9. una reserva, un solo partido (v1 o nuevo)', () => {
  it('con un partido v1 abierto sobre la reserva → rival_booking_has_match', async () => {
    const owner = await player()
    const bookingId = await myBooking(owner, futureDate(11))
    await adminSql()`
      INSERT INTO rival_matches (tenant_id, organizer_player_id, booking_id, starts_at, format, capacity, level)
      SELECT ${tenantId}, ${owner}, id, starts_at, 5, 10, 'parejo' FROM bookings WHERE id = ${bookingId}`
    await rejectsRival('rival_booking_has_match', create(owner, { bookingId }))
    const viaBooking = await q(
      owner,
      drizzleSql`SELECT * FROM rival_md_for_booking(${bookingId}::uuid)`,
    )
    expect(viaBooking[0]).toMatchObject({ source: 'v1' })
    // Otro jugador no ve nada de una reserva ajena.
    const stranger = await player()
    expect(
      await q(stranger, drizzleSql`SELECT * FROM rival_md_for_booking(${bookingId}::uuid)`),
    ).toEqual([])
  })
})

// ─── 10. Fijos ───────────────────────────────────────────────────────────

describe('10. Fijos', () => {
  it('un no-miembro no arma en un Fijo ajeno; anotarse lo hace miembro', async () => {
    const a = await player()
    const m = await create(a, { kind: 'fijo', hours: 50 })
    const [{ fijo_id: fijoId }] = (await adminSql()`
      SELECT fijo_id FROM rival_matchdays WHERE id = ${m.id}`) as unknown as Array<{
      fijo_id: string
    }>
    const b = await player()
    await rejectsRival('rival_fijo_forbidden', create(b, { kind: 'fijo', fijoId, hours: 218 }))
    await join(b, m.code)
    const mine = await q(b, drizzleSql`SELECT * FROM rival_fijos_mine()`)
    expect(mine.map((r) => r.fijo_id)).toEqual([fijoId])
    expect((await create(b, { kind: 'fijo', fijoId, hours: 218 })).created).toBe(true)
  })

  it('volver a armar el mismo día y hora reusa el Fijo propio', async () => {
    const a = await player()
    const at = slot(60)
    const m1 = await create(a, { kind: 'fijo', startsAt: at })
    await q(a, drizzleSql`SELECT rival_md_cancel(${m1.code})`)
    const m2 = await create(a, { kind: 'fijo', startsAt: at })
    const fijos =
      await adminSql()`SELECT DISTINCT fijo_id FROM rival_matchdays WHERE id IN (${m1.id}, ${m2.id})`
    expect(fijos).toHaveLength(1)
  })
})

// ─── 11. Sin sesión, cero personas ───────────────────────────────────────

describe('11. lo público no trae personas', () => {
  it('rival_md_public sin sesión: cupo sí, nombres no', async () => {
    const org = await player()
    const m = await create(org)
    await addGuest(org, m.code, 'Secreto')
    const view = await pub(null, m.code)
    expect(view.starters_count).toBe(2)
    expect(JSON.stringify(view)).not.toContain('Secreto')
    expect(JSON.stringify(view)).not.toContain(org)
    expect(view.my_status).toBeNull()
    expect(view.can_manage).toBe(false)
  })

  it('con sesión, el plantel trae apodos y nunca el id de la persona', async () => {
    const org = await player()
    const m = await create(org)
    await addGuest(org, m.code, 'Pocho')
    const viewer = await player()
    const roster = await q(viewer, drizzleSql`SELECT * FROM rival_md_roster(${m.code})`)
    expect(roster.map((r) => r.display_name)).toContain('Pocho')
    expect(JSON.stringify(roster)).not.toContain(org)
    expect(roster.find((r) => r.display_name === 'Pocho')).toMatchObject({ can_claim: true })
  })
})

// ─── 12. Carta y aceptación ──────────────────────────────────────────────

describe('12. carta', () => {
  it('sin carta no se arma ni se anota', async () => {
    const org = await player()
    const m = await create(org)
    const fresh = await player(false)
    await rejectsRival('rival_welcome_required', join(fresh, m.code))
    await rejectsRival('rival_welcome_required', create(fresh))
    await acceptCard(fresh, 'Nuevo')
    expect((await join(fresh, m.code)).joined).toBe(true)
  })

  it('una cuenta dada de baja con la carta viva no se anota', async () => {
    const org = await player()
    const m = await create(org)
    const gone = await player()
    await adminSql()`UPDATE players SET status = 'anonymized' WHERE id = ${gone}`
    await rejectsRival('rival_banned', join(gone, m.code))
  })

  it('la aceptación no se reescribe con la misma versión; sí con una nueva', async () => {
    const p = await player(false)
    await acceptCard(p, 'Uno')
    const read = async () =>
      (
        (await adminSql()`SELECT accepted_at, nickname FROM rival_player_cards WHERE player_id = ${p}`) as unknown as Array<{
          accepted_at: Date
          nickname: string
        }>
      )[0]!
    const first = await read()
    await new Promise((r) => setTimeout(r, 20))
    await acceptCard(p, 'Dos')
    const second = await read()
    expect(second.nickname).toBe('Dos')
    expect(second.accepted_at.getTime()).toBe(first.accepted_at.getTime())
    await acceptCard(p, 'Dos', 'rival-fase1-otra')
    expect((await read()).accepted_at.getTime()).toBeGreaterThan(first.accepted_at.getTime())
  })

  it('apodo vacío o largo lo frena la base', async () => {
    const p = await player(false)
    const e = await caught(acceptCard(p, '   '))
    expect(pgCode(e)).toBe('23514')
    expect(pgCode(await caught(acceptCard(p, 'x'.repeat(19))))).toBe('23514')
  })
})

// ─── 13. Baja de cuenta ──────────────────────────────────────────────────

describe('13. baja de cuenta (worker)', () => {
  it('cancela sus partidos, lo baja con sus invitados, sube el banco y borra la carta', async () => {
    const leaving = await player()
    const own = await create(leaving)
    const org = await player()
    const m = await create(org, { format: 4 })
    await join(leaving, m.code)
    await addGuest(leaving, m.code, 'Amigo')
    await fill(m.code, 5) // 8/8
    const waiting = await player()
    await join(waiting, m.code)

    await adminSql().begin(async (tx) => {
      // El rol del worker real: en CI `getWorkerSql()` cae al rol web (WORKER_DATABASE_URL no está),
      // y la función solo tiene EXECUTE para `turnogol_worker`. Así se prueba también ese grant.
      await tx`SET LOCAL ROLE turnogol_worker`
      await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`player-removal:${leaving}`}, 0))`
      await tx`SELECT rival_md_release_player(${leaving}::uuid)`
    })

    expect((await pub(null, own.code)).status).toBe('canceled')
    const rows = await entries(m.id)
    expect(rows.some((r) => r.player_id === leaving)).toBe(false)
    expect(rows.find((r) => r.player_id === waiting)?.status).toBe('starter')
    expect(await counters(m.id)).toMatchObject({ starters_count: 7 })
    const card = await adminSql()`SELECT 1 FROM rival_player_cards WHERE player_id = ${leaving}`
    expect(card).toHaveLength(0)
  })
})

// ─── La lista pegada de WhatsApp (migr. 148) ─────────────────────────────

describe('la lista pegada', () => {
  const arr = (values: string[]) =>
    drizzleSql`ARRAY[${drizzleSql.join(
      values.map((v) => drizzleSql`${v}`),
      drizzleSql`, `,
    )}]::text[]`

  const addList = (actor: string | null, code: string, names: string[], roles?: string[]) =>
    q(
      actor,
      drizzleSql`SELECT rival_md_add_list(${code}, ${arr(names)},
        ${arr(roles ?? names.map(() => 'field'))}) AS n`,
    )

  const roster = (actor: string, code: string) =>
    q(actor, drizzleSql`SELECT * FROM rival_md_roster(${code})`)

  const NINE = ['Fede', 'Juanma', 'Tomi', 'Leo', 'Rama', 'Gonza', 'Facu', 'Mati', 'Lucho']

  it('llena la cancha en orden, con arqueros, y el próximo "Voy" va al banco', async () => {
    const owner = await player()
    const m = await create(owner)
    await addList(
      owner,
      m.code,
      NINE,
      NINE.map((_, i) => (i === 0 || i === 4 ? 'goalkeeper' : 'field')),
    )
    expect(await counters(m.id)).toMatchObject({ starters_count: 10, goalkeepers_count: 2 })
    expect((await entries(m.id)).map((e) => e.queue_seq)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    const names = (await roster(owner, m.code)).filter((r) => r.origin === 'guest')
    expect(names.map((r) => r.display_name)).toEqual(NINE)
    expect((await join(await player(), m.code)).status).toBe('bench')
  })

  it('todo o nada: si uno no entra, no entra nadie', async () => {
    const owner = await player()
    const m = await create(owner)
    await rejectsRival('rival_list_full', addList(owner, m.code, [...NINE, 'Diez']))
    await rejectsRival(
      'rival_gk_full',
      addList(owner, m.code, ['A', 'B', 'C'], ['goalkeeper', 'goalkeeper', 'goalkeeper']),
    )
    await rejectsRival('rival_invalid_input', addList(owner, m.code, ['A', ' ']))
    await rejectsRival('rival_invalid_input', addList(owner, m.code, ['A', 'B'], ['field']))
    await rejectsRival('rival_invalid_input', addList(owner, m.code, ['A'], ['dt']))
    expect(await entries(m.id)).toHaveLength(1)
  })

  it('solo quien maneja el partido, juegue o no', async () => {
    const owner = await player()
    const m = await create(owner, { role: 'none' })
    const other = await player()
    await join(other, m.code)
    await rejectsRival('rival_forbidden_transition', addList(other, m.code, ['Fede']))
    await rejectsRival('rival_no_session', addList(null, m.code, ['Fede']))
    await addList(owner, m.code, NINE)
    expect((await counters(m.id)).starters_count).toBe(10)
  })

  it('un partido cancelado o en un complejo que lo bloqueó: no', async () => {
    const owner = await player()
    const canceled = await create(owner)
    await q(owner, drizzleSql`SELECT rival_md_cancel(${canceled.code})`)
    await rejectsRival('rival_canceled', addList(owner, canceled.code, ['Fede']))
    const m = await create(owner)
    const staff = await createTestStaffUser(adminSql())
    await insertBan(adminSql(), { tenantId, playerId: owner, bannedBy: staff.id })
    await rejectsRival('rival_banned', addList(owner, m.code, ['Fede']))
  })

  it('no cuenta para el tope de 3 y no se va con quien la pegó; sus +1 sí', async () => {
    const owner = await player()
    const m = await create(owner)
    await addList(owner, m.code, NINE.slice(0, 4))
    for (const g of ['Uno', 'Dos', 'Tres']) await addGuest(owner, m.code, g)
    await rejectsRival('rival_guest_limit', addGuest(owner, m.code, 'Cuatro'))
    const mine = (await roster(owner, m.code)).filter((r) => r.is_my_guest)
    expect(mine.map((r) => r.display_name)).toEqual(['Uno', 'Dos', 'Tres'])

    await leave(owner, m.code)
    const left = await roster(owner, m.code)
    expect(left.map((r) => r.display_name)).toEqual(NINE.slice(0, 4))
    // Sigue manejando el partido: los puede sacar.
    expect(left.every((r) => r.can_remove)).toBe(true)
    expect((await counters(m.id)).starters_count).toBe(4)
  })

  it('reclamar y deshacer: vuelve a la lista aunque quien la pegó no juegue', async () => {
    const owner = await player()
    const m = await create(owner, { role: 'none' })
    await addList(owner, m.code, ['Fede', 'Tomi'])
    const fede = (await entries(m.id))[0]!.id
    const claimer = await player()
    await q(claimer, drizzleSql`SELECT * FROM rival_md_claim_guest(${m.code}, ${fede}::uuid)`)
    expect((await entries(m.id))[0]!.player_id).toBe(claimer)
    await q(owner, drizzleSql`SELECT * FROM rival_md_revert_claim(${m.code}, ${fede}::uuid)`)
    expect((await entries(m.id)).map((e) => [e.id === fede, e.player_id])).toEqual([
      [true, null],
      [false, null],
    ])
    // Control: un +1 común, sin su anfitrión en el partido, libera el lugar como siempre.
    const host = await player()
    await join(host, m.code)
    const plus = (await addGuest(host, m.code, 'Rama')).entry_id
    const other = await player()
    await q(other, drizzleSql`SELECT * FROM rival_md_claim_guest(${m.code}, ${plus}::uuid)`)
    await leave(host, m.code)
    await q(owner, drizzleSql`SELECT * FROM rival_md_revert_claim(${m.code}, ${plus}::uuid)`)
    expect((await entries(m.id)).some((e) => e.id === plus)).toBe(false)
  })

  it('sacado del Fijo: la lista queda en la fecha y sus +1 se van', async () => {
    const admin = await player()
    const first = await create(admin, { kind: 'fijo', hours: 48 })
    const helper = await player()
    await join(helper, first.code)
    const [f] = await adminSql()<{ fijo_id: string; member_id: string }[]>`
      SELECT fm.fijo_id, fm.member_id FROM rival_fijo_members fm
      JOIN rival_matchdays m ON m.fijo_id = fm.fijo_id
      WHERE m.id = ${first.id} AND fm.player_id = ${helper}`
    const next = await create(helper, { kind: 'fijo', fijoId: f!.fijo_id, hours: 48 + 24 * 7 })
    await addList(helper, next.code, ['Fede', 'Tomi'])
    await addGuest(helper, next.code, 'Uno')
    await q(
      admin,
      drizzleSql`SELECT * FROM rival_fijo_remove(${f!.fijo_id}::uuid, ${f!.member_id}::uuid)`,
    )
    expect((await roster(admin, next.code)).map((r) => r.display_name)).toEqual(['Fede', 'Tomi'])
    await rejectsRival('rival_forbidden_transition', addList(helper, next.code, ['Leo']))
  })

  it('dos listas a la vez no pasan el cupo', async () => {
    const owner = await player()
    const m = await create(owner)
    const res = await Promise.allSettled([
      addList(owner, m.code, NINE),
      addList(owner, m.code, NINE),
    ])
    expect(res.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    const failed = res.find((r) => r.status === 'rejected') as PromiseRejectedResult
    expect(rivalErrorCode(failed.reason)).toBe('rival_list_full')
    expect((await counters(m.id)).starters_count).toBe(10)
  })
})

describe('rotar el arco (migr. 149)', () => {
  const rotate = (actor: string | null, code: string, on = true) =>
    q(actor, drizzleSql`SELECT rival_md_set_rotating(${code}, ${on})`)
  const rotating = async (actor: string | null, codes: string[]) =>
    (
      await q(
        actor,
        drizzleSql`SELECT rival_md_rotating(ARRAY[${drizzleSql.join(
          codes.map((c) => drizzleSql`${c}`),
          drizzleSql`, `,
        )}]::text[]) AS code`,
      )
    ).map((r) => r.code)

  it('quien pide el arco entra de jugador: "Voy", invitado y lista', async () => {
    const owner = await player()
    const m = await create(owner)
    await rotate(owner, m.code)
    const other = await player()
    await join(other, m.code, 'goalkeeper')
    await addGuest(other, m.code, 'Rahul', 'goalkeeper')
    await q(
      owner,
      drizzleSql`SELECT rival_md_add_list(${m.code}, ARRAY['Fede']::text[], ARRAY['goalkeeper']::text[])`,
    )
    expect((await entries(m.id)).map((e) => e.role)).toEqual(['field', 'field', 'field', 'field'])
    expect(await counters(m.id)).toMatchObject({ starters_count: 4, goalkeepers_count: 0 })
  })

  it('lo elige solo quien maneja, y no con un arquero ya anotado', async () => {
    const owner = await player()
    const m = await create(owner)
    await rejectsRival('rival_forbidden_transition', rotate(await player(), m.code))
    await rejectsRival('rival_no_session', rotate(null, m.code))
    await join(await player(), m.code, 'goalkeeper')
    await rejectsRival('rival_invalid_input', rotate(owner, m.code))
    // "Con arqueros" se puede dejar elegido siempre.
    await rotate(owner, m.code, false)
    expect(await rotating(owner, [m.code])).toEqual([])
  })

  it('se lee por el link, también sin sesión, y solo de los partidos pedidos', async () => {
    const owner = await player()
    const [a, b, c] = [await create(owner), await create(owner), await create(owner)]
    await rotate(owner, a.code)
    await rotate(owner, c.code)
    expect(await rotating(null, [a.code, b.code])).toEqual([a.code])
  })

  it('no se publica un aviso de arquero para un partido que rota', async () => {
    const owner = await player()
    const m = await create(owner)
    await rotate(owner, m.code)
    const insert = (goalkeeper: boolean) => adminSql()`
      INSERT INTO rival_searches (matchday_id, players_wanted, goalkeeper, rival, published_by)
      VALUES (${m.id}::uuid, 1, ${goalkeeper}, false, ${owner}::uuid)`
    await expect(insert(true)).rejects.toThrow('rival_invalid_input')
    await insert(false)
  })
})
