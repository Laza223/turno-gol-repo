/**
 * RIVAL Fase 1, Sprint 3, entrega 4 — Mi Club (migr. 139), medido con el ROL REAL de la app.
 * Fundar, fichar, los plazos derivados (14, 90, 7 y 30 días) y las carreras: dos fundaciones con
 * el mismo nombre, altas simultáneas contra el tope de 25 y el mismo número, la quinta que activa
 * el club y la baja de cuenta contra un fichaje.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sql as drizzleSql, type SQL } from 'drizzle-orm'
import { closeSql, getDb, getSql, getWorkerSql, withPlayerContext } from '@/shared/db/client'
import {
  createClub,
  getClubInvite,
  getClubRoster,
  getMyClub,
  isClubNameFree,
  joinClub,
  leaveClub,
  pauseClubInvite,
  removeClubMember,
  renameClub,
  rotateClubInvite,
  setClubNumber,
  setClubRole,
  setClubVisual,
} from '@/modules/rival/club.service'
import { RivalError } from '@/modules/rival/rival.errors'
import { rivalErrorCode } from '@/shared/db/pg-errors'
import { adminSql } from '../helpers/admin-db'
import { cleanupAll, createTestPlayer, createTestTenant } from '../helpers/tenant'

const APP_TEST_PASSWORD = 'turnogol_app_rival_clubs'
const DEFAULT_URL = 'postgres://postgres:postgres@127.0.0.1:54322/postgres'
const TERMS = 'rival-fase1-2026-12-18'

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

/** El código de RIVAL del error, venga del service (`RivalError`) o crudo de la base. */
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
  await q(id, drizzleSql`SELECT rival_card_accept(${`C${++seq}`}, ${TERMS})`)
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
const uniqueName = () => `Club Prueba ${++clubSeq}`

async function found(captain: string, name = uniqueName(), number = 10): Promise<string> {
  return createClub(captain, { name, look: LOOK, homeTenantId: tenantId, number })
}

async function tokenOf(clubId: string): Promise<string> {
  const [r] = await adminSql()<Array<{ invite_token: string }>>`
    SELECT invite_token FROM rival_clubs WHERE id = ${clubId}`
  return r!.invite_token
}

/** Un club con `n` fichados (el capitán incluido). Devuelve el club, el capitán y el resto. */
async function clubWith(n: number) {
  const captain = await player()
  const clubId = await found(captain)
  const token = await tokenOf(clubId)
  const others: string[] = []
  for (let i = 1; i < n; i++) {
    const p = await player()
    await joinClub(p, token, 10 + i)
    others.push(p)
  }
  return { clubId, captain, others, token }
}

async function memberIdOf(clubId: string, playerId: string): Promise<string> {
  const [r] = await adminSql()<Array<{ id: string }>>`
    SELECT id FROM rival_club_members WHERE club_id = ${clubId} AND player_id = ${playerId}
      AND left_at IS NULL`
  return r!.id
}

async function club(clubId: string) {
  const [r] = await adminSql()<
    Array<{ activated_at: Date | null; archived_at: Date | null; name_released_at: Date | null }>
  >`SELECT activated_at, archived_at, name_released_at FROM rival_clubs WHERE id = ${clubId}`
  return r!
}

async function activeCount(clubId: string): Promise<number> {
  const [r] = await adminSql()<Array<{ n: number }>>`
    SELECT count(*)::int AS n FROM rival_club_members WHERE club_id = ${clubId} AND left_at IS NULL`
  return r!.n
}

/** La baja de cuenta, como la hace la anonimización: candado exclusivo y la función. */
async function deleteAccount(playerId: string): Promise<void> {
  await adminSql().begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${'player-removal:' + playerId}, 0))`
    await tx`SELECT rival_md_release_player(${playerId}::uuid)`
  })
}

// ─── Permisos ────────────────────────────────────────────────────────────

describe('Mi Club con el rol real: permisos', () => {
  it('la app no lee ni escribe las tablas: solo por funciones', async () => {
    const p = await player()
    await rejectsPermission(q(p, drizzleSql`SELECT * FROM rival_clubs`))
    await rejectsPermission(q(p, drizzleSql`SELECT * FROM rival_club_members`))
    await rejectsPermission(
      q(p, drizzleSql`UPDATE rival_club_members SET role = 'captain' WHERE true`),
    )
  })

  it('los helpers no se pueden llamar desde la app', async () => {
    const { clubId } = await clubWith(1)
    for (const fn of [
      drizzleSql`SELECT rival_club_settle(${clubId}::uuid)`,
      drizzleSql`SELECT rival_club_fix_roles(${clubId}::uuid)`,
      drizzleSql`SELECT * FROM rival_club_waits(gen_random_uuid())`,
      drizzleSql`SELECT rival_club_lock(${clubId}::uuid, true)`,
      drizzleSql`SELECT rival_md_release_player(gen_random_uuid())`,
      drizzleSql`SELECT rival_name_reset('club', ${clubId}::uuid)`,
    ]) {
      await rejectsPermission(q(await player(), fn))
    }
  })

  it('sin sesión no hay nada', async () => {
    await rejects('rival_no_session', q(null, drizzleSql`SELECT * FROM rival_club_mine()`))
    const { token } = await clubWith(1)
    await rejects(
      'rival_no_session',
      q(null, drizzleSql`SELECT * FROM rival_club_invite_info(${token})`),
    )
  })

  it('sin carta no se funda ni se ficha', async () => {
    const bare = (await createTestPlayer(adminSql())).id
    await rejects('rival_welcome_required', found(bare))
    const { token } = await clubWith(1)
    await rejects('rival_welcome_required', joinClub(bare, token, 30))
  })
})

// ─── Fundar ──────────────────────────────────────────────────────────────

describe('fundar', () => {
  it('nace en formación, con el fundador de capitán', async () => {
    const p = await player()
    const clubId = await found(p, 'Deportivo Potrero', 10)
    const mine = await getMyClub(p)
    expect(mine.club).toMatchObject({
      id: clubId,
      name: 'Deportivo Potrero',
      state: 'forming',
      members: 1,
      myRole: 'captain',
      myNumber: 10,
    })
    expect(mine.club?.invite?.token).toMatch(/^[A-Z2-9]{32}$/)
    expect(mine.club?.homeTenantName).not.toBeNull()
    expect(mine.club?.homeTenantId).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('¿está libre?: avisa lo mismo que decide la fundación, y el club propio no se cuenta', async () => {
    const p = await player()
    const name = uniqueName()
    expect(await isClubNameFree(p, name, null)).toBe(true)
    const clubId = await found(p, name)
    expect(await isClubNameFree(await player(), name.toUpperCase(), null)).toBe(false)
    expect(await isClubNameFree(p, name, clubId)).toBe(true)
    expect(await isClubNameFree(p, '--', null)).toBe(false)
    await rejects(
      'rival_no_session',
      q(null, drizzleSql`SELECT rival_club_name_free(${name}, NULL)`),
    )
  })

  it('el nombre no se repite sin distinguir mayúsculas, tildes, espacios ni puntos', async () => {
    await found(await player(), 'Atlético Barrio')
    await rejects('rival_club_name_taken', found(await player(), 'atletico-barrio.'))
    await rejects('rival_club_name_taken', found(await player(), 'ATLETICO  BARRIO'))
  })

  it('dos fundaciones con el mismo nombre a la vez: una sola gana', async () => {
    const [a, b, c] = await Promise.all([player(), player(), player()])
    const res = await Promise.allSettled([
      found(a, 'Los Mismos'),
      found(b, 'los mismos'),
      found(c, 'Los Mismos!'),
    ])
    expect(res.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    for (const r of res) {
      if (r.status === 'rejected') expect(codeOf(r.reason)).toBe('rival_club_name_taken')
    }
  })

  it('un club por persona, también con dos altas a la vez', async () => {
    const p = await player()
    const res = await Promise.allSettled([found(p), found(p)])
    expect(res.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    const bad = res.find((r) => r.status === 'rejected') as PromiseRejectedResult
    expect(codeOf(bad.reason)).toBe('rival_club_already')
    await rejects('rival_club_already', found(p))
  })

  it('datos fuera de las listas: inválidos', async () => {
    const p = await player()
    await rejects(
      'rival_invalid_input',
      createClub(p, {
        name: uniqueName(),
        look: { ...LOOK, colorA: 'pink' as never },
        homeTenantId: null,
        number: 9,
      }),
    )
    await rejects(
      'rival_invalid_input',
      createClub(p, {
        name: uniqueName(),
        look: { ...LOOK, colorB: 'blue' },
        homeTenantId: null,
        number: 9,
      }),
    )
    await rejects(
      'rival_invalid_input',
      createClub(p, { name: uniqueName(), look: LOOK, homeTenantId: null, number: 100 }),
    )
    await rejects(
      'rival_invalid_input',
      createClub(p, { name: '--', look: LOOK, homeTenantId: null, number: 9 }),
    )
  })
})

// ─── Fichar ──────────────────────────────────────────────────────────────

describe('fichar', () => {
  it('lo que ve el link no trae personas', async () => {
    const { token, clubId } = await clubWith(3)
    const p = await player()
    const info = await getClubInvite(p, token)
    expect(info).toMatchObject({ clubId, members: 3, myStatus: 'ok', state: 'forming' })
    expect(info?.takenNumbers).toEqual([10, 11, 12])
    const [raw] = await q(p, drizzleSql`SELECT * FROM rival_club_invite_info(${token})`)
    expect(Object.keys(raw!)).not.toContain('player_id')
    expect(JSON.stringify(raw)).not.toMatch(/C\d+/) // ningún apodo
  })

  it('la quinta cuenta lo vuelve oficial', async () => {
    const { clubId, token } = await clubWith(4)
    expect((await club(clubId)).activated_at).toBeNull()
    const res = await joinClub(await player(), token, 50)
    expect(res).toEqual({ clubId, activated: true, members: 5 })
    expect((await club(clubId)).activated_at).not.toBeNull()
  })

  it('quinta y sexta a la vez: el club se activa una sola vez', async () => {
    const { clubId, token } = await clubWith(4)
    const [a, b] = await Promise.all([player(), player()])
    const res = await Promise.all([joinClub(a, token, 40), joinClub(b, token, 41)])
    expect(res.filter((r) => r.activated)).toHaveLength(1)
    expect(res.map((r) => r.members).sort()).toEqual([5, 6])
    expect(await activeCount(clubId)).toBe(6)
  })

  it('el mismo número a la vez: uno lo consigue', async () => {
    const { token } = await clubWith(2)
    const [a, b] = await Promise.all([player(), player()])
    const res = await Promise.allSettled([joinClub(a, token, 77), joinClub(b, token, 77)])
    expect(res.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    const bad = res.find((r) => r.status === 'rejected') as PromiseRejectedResult
    expect(codeOf(bad.reason)).toBe('rival_club_number_taken')
  })

  it('tope de 25: tres altas a la vez con 23 adentro, entran dos', async () => {
    const { clubId, token } = await clubWith(23)
    const ps = await Promise.all([player(), player(), player()])
    const res = await Promise.allSettled(ps.map((p, i) => joinClub(p, token, 90 + i)))
    expect(res.filter((r) => r.status === 'fulfilled')).toHaveLength(2)
    const bad = res.find((r) => r.status === 'rejected') as PromiseRejectedResult
    expect(codeOf(bad.reason)).toBe('rival_club_full')
    expect(await activeCount(clubId)).toBe(25)
    expect((await getClubInvite(await player(), token))?.myStatus).toBe('full')
  }, 60_000)

  it('ya en otro club: no ficha, y el link lo dice', async () => {
    const mine = await clubWith(1)
    const other = await clubWith(1)
    await rejects('rival_club_already', joinClub(mine.captain, other.token, 30))
    const info = await getClubInvite(mine.captain, other.token)
    expect(info?.myStatus).toBe('other_club')
    expect(info?.other?.official).toBe(false)
  })

  it('la misma persona en dos links a la vez: entra a uno y el otro dice que ya tiene club', async () => {
    for (let i = 0; i < 5; i++) {
      const [a, b] = await Promise.all([clubWith(1), clubWith(1)])
      const p = await player()
      const res = await Promise.allSettled([joinClub(p, a.token, 30), joinClub(p, b.token, 30)])
      expect(res.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
      const bad = res.find((r) => r.status === 'rejected') as PromiseRejectedResult
      expect(codeOf(bad.reason)).toBe('rival_club_already')
    }
  })

  it('volver a tocar Fichar en el mismo club no es un error', async () => {
    const { token, others, clubId } = await clubWith(2)
    expect(await joinClub(others[0]!, token, 99)).toEqual({ clubId, activated: false, members: 2 })
  })

  it('link rotado y pausado: no anda, y no dice qué club era', async () => {
    const { clubId, captain, token } = await clubWith(1)
    const p = await player()
    await pauseClubInvite(captain, clubId, true)
    expect(await getClubInvite(p, token)).toBeNull()
    await rejects('rival_club_link_invalid', joinClub(p, token, 30))
    await pauseClubInvite(captain, clubId, false)
    const fresh = await rotateClubInvite(captain, clubId)
    expect(fresh).not.toBe(token)
    expect(await getClubInvite(p, token)).toBeNull()
    await rejects('rival_club_link_invalid', joinClub(p, token, 30))
    expect((await joinClub(p, fresh, 30)).members).toBe(2)
  })

  it('solo el capitán ve el link y lo maneja', async () => {
    const { clubId, others } = await clubWith(2)
    expect((await getMyClub(others[0]!)).club?.invite).toBeNull()
    await rejects('rival_forbidden_transition', rotateClubInvite(others[0]!, clubId))
    await rejects('rival_forbidden_transition', pauseClubInvite(others[0]!, clubId, true))
  })
})

// ─── Plazos ──────────────────────────────────────────────────────────────

describe('plazos derivados', () => {
  it('un club en formación que pasó los 14 días: el nombre queda libre y nadie espera 7 días', async () => {
    const { clubId, captain, others, token } = await clubWith(2)
    const name = `Vencido ${++clubSeq}`
    await adminSql()`UPDATE rival_clubs SET name = ${name}, name_key = ${name.toLowerCase().replace(/[^a-z0-9]/g, '')},
      created_at = now() - interval '15 days' WHERE id = ${clubId}`
    // Se deriva al leer: ya no es de nadie.
    expect((await getMyClub(captain)).club).toBeNull()
    expect(await getClubInvite(await player(), token)).toBeNull()
    // El otro puede fichar en otro club en el acto (sin los 7 días).
    const elsewhere = await clubWith(1)
    expect((await joinClub(others[0]!, elsewhere.token, 20)).members).toBe(2)
    // El fundador espera 30 días desde que venció, no desde ahora.
    const mine = await getMyClub(captain)
    expect(mine.foundUntil).not.toBeNull()
    const expectedUntil = Date.now() - 86_400_000 + 30 * 86_400_000
    expect(Math.abs(mine.foundUntil!.getTime() - expectedUntil)).toBeLessThan(120_000)
    await rejects('rival_club_wait', found(captain))
    // Y otro lo puede usar: la fundación asienta el viejo.
    await found(await player(), name)
    const old = await club(clubId)
    expect(old.archived_at).not.toBeNull()
    expect(old.name_released_at).not.toBeNull()
  })

  it('un oficial que se queda sin nadie guarda el nombre 90 días', async () => {
    const { clubId, captain, others } = await clubWith(5)
    const name = `Guardado ${++clubSeq}`
    await renameClub(captain, clubId, name, 'GU')
    for (const p of others) await leaveClub(p, clubId, null)
    await leaveClub(captain, clubId, null)
    expect((await club(clubId)).archived_at).not.toBeNull()
    expect((await club(clubId)).name_released_at).toBeNull()
    await adminSql()`UPDATE rival_clubs SET archived_at = now() - interval '89 days' WHERE id = ${clubId}`
    await rejects('rival_club_name_taken', found(await player(), name))
    await adminSql()`UPDATE rival_clubs SET archived_at = now() - interval '91 days' WHERE id = ${clubId}`
    await found(await player(), name)
  })

  it('irse de un oficial: 7 días para fichar; de uno en formación: nada', async () => {
    const official = await clubWith(5)
    const leaver = official.others[0]!
    await leaveClub(leaver, official.clubId, null)
    const target = await clubWith(1)
    await rejects('rival_club_wait', joinClub(leaver, target.token, 33))
    expect((await getClubInvite(leaver, target.token))?.myStatus).toBe('wait')
    await rejects('rival_club_wait', found(leaver))
    await adminSql()`UPDATE rival_club_members SET left_at = now() - interval '8 days'
      WHERE player_id = ${leaver} AND left_at IS NOT NULL`
    expect((await joinClub(leaver, target.token, 33)).members).toBe(2)

    const forming = await clubWith(2)
    await leaveClub(forming.others[0]!, forming.clubId, null)
    expect((await joinClub(forming.others[0]!, target.token, 34)).members).toBe(3)
  })

  it('sacado de un oficial también espera 7 días', async () => {
    const { clubId, captain, others } = await clubWith(5)
    await removeClubMember(captain, clubId, await memberIdOf(clubId, others[1]!))
    const target = await clubWith(1)
    await rejects('rival_club_wait', joinClub(others[1]!, target.token, 35))
  })

  it('quien fundó y se fue espera 30 días para fundar, pero puede fichar', async () => {
    const { clubId, captain } = await clubWith(1)
    await leaveClub(captain, clubId, null)
    // En formación y sin nadie: archivado y nombre libre en el acto.
    expect((await club(clubId)).name_released_at).not.toBeNull()
    await rejects('rival_club_wait', found(captain))
    const target = await clubWith(1)
    expect((await joinClub(captain, target.token, 36)).members).toBe(2)
  })
})

// ─── Gobernar ────────────────────────────────────────────────────────────

describe('roles y plantel', () => {
  it('subcapitán solo con 6 o más; si baja de 6 vuelve a jugador', async () => {
    const { clubId, captain, others } = await clubWith(5)
    await rejects(
      'rival_club_too_few',
      setClubRole(captain, clubId, await memberIdOf(clubId, others[0]!), 'vice'),
    )
    await joinClub(await player(), (await getMyClub(captain)).club!.invite!.token, 60)
    await setClubRole(captain, clubId, await memberIdOf(clubId, others[0]!), 'vice')
    const roster = await getClubRoster(captain, clubId)
    expect(roster?.filter((m) => m.role === 'vice')).toHaveLength(1)
    await leaveClub(others[3]!, clubId, null)
    expect((await getClubRoster(captain, clubId))?.some((m) => m.role === 'vice')).toBe(false)
  })

  it('un jugador no maneja el club', async () => {
    const { clubId, others } = await clubWith(3)
    const p = others[0]!
    await rejects('rival_forbidden_transition', renameClub(p, clubId, uniqueName(), 'XX'))
    await rejects(
      'rival_forbidden_transition',
      removeClubMember(p, clubId, await memberIdOf(clubId, others[1]!)),
    )
    await rejects(
      'rival_forbidden_transition',
      setClubVisual(
        p,
        clubId,
        { shield: 'round', pattern: 'solid', colorA: 'red', colorB: 'white' },
        null,
      ),
    )
  })

  it('pasar la capitanía: el otro manda y yo quedo de jugador', async () => {
    const { clubId, captain, others } = await clubWith(3)
    await setClubRole(captain, clubId, await memberIdOf(clubId, others[1]!), 'captain')
    const roster = await getClubRoster(captain, clubId)
    expect(roster?.find((m) => m.isMe)?.role).toBe('player')
    expect((await getMyClub(others[1]!)).club?.myRole).toBe('captain')
  })

  it('el capitán que se va elige quién queda; si no elige, el subcapitán', async () => {
    const a = await clubWith(3)
    const heir = await memberIdOf(a.clubId, a.others[1]!)
    await leaveClub(a.captain, a.clubId, heir)
    expect((await getMyClub(a.others[1]!)).club?.myRole).toBe('captain')

    const b = await clubWith(6)
    await setClubRole(b.captain, b.clubId, await memberIdOf(b.clubId, b.others[4]!), 'vice')
    await leaveClub(b.captain, b.clubId, null)
    expect((await getMyClub(b.others[4]!)).club?.myRole).toBe('captain')
  })

  it('el último en irse archiva el club', async () => {
    const { clubId, captain, others } = await clubWith(2)
    await leaveClub(captain, clubId, null)
    expect((await getMyClub(others[0]!)).club?.myRole).toBe('captain')
    await leaveClub(others[0]!, clubId, null)
    expect((await club(clubId)).archived_at).not.toBeNull()
  })

  it('mi número: libre sí, ocupado no', async () => {
    const { clubId, others } = await clubWith(3)
    await rejects('rival_club_number_taken', setClubNumber(others[0]!, clubId, 10))
    await setClubNumber(others[0]!, clubId, 8)
    expect((await getMyClub(others[0]!)).club?.myNumber).toBe(8)
  })

  it('nombre: libre en formación y 48 h de oficial; después, uno cada 6 meses', async () => {
    const { clubId, captain } = await clubWith(5)
    await renameClub(captain, clubId, uniqueName(), 'AA')
    await adminSql()`UPDATE rival_clubs SET activated_at = now() - interval '3 days' WHERE id = ${clubId}`
    await renameClub(captain, clubId, uniqueName(), 'BB')
    await rejects('rival_club_too_soon', renameClub(captain, clubId, uniqueName(), 'CC'))
    expect((await getMyClub(captain)).club?.nameChangeFrom).not.toBeNull()
  })

  it('escudo: libre en formación; de oficial, uno cada 30 días', async () => {
    const { clubId, captain } = await clubWith(5)
    const look = { shield: 'round', pattern: 'stripes', colorA: 'red', colorB: 'white' } as const
    await setClubVisual(captain, clubId, look, null)
    await rejects('rival_club_too_soon', setClubVisual(captain, clubId, look, null))
  })

  it('quien no es del plantel no lee nada del club', async () => {
    const { clubId } = await clubWith(2)
    expect(await getClubRoster(await player(), clubId)).toBeNull()
    const [raw] = await q(
      (await clubWith(1)).captain,
      drizzleSql`SELECT count(*)::int AS n FROM rival_club_roster(${clubId}::uuid)`,
    ).catch((e: unknown) => [{ err: codeOf(e) }])
    expect(raw).toEqual({ err: 'rival_not_found' })
  })

  it('el plantel nunca devuelve player_id', async () => {
    const { clubId, captain } = await clubWith(2)
    const rows = await q(captain, drizzleSql`SELECT * FROM rival_club_roster(${clubId}::uuid)`)
    expect(Object.keys(rows[0]!)).not.toContain('player_id')
  })
})

// ─── Baja de cuenta ──────────────────────────────────────────────────────

describe('baja de cuenta', () => {
  it('el capitán da de baja su cuenta: pasa al subcapitán y se borran sus membresías', async () => {
    const { clubId, captain, others } = await clubWith(6)
    await setClubRole(captain, clubId, await memberIdOf(clubId, others[2]!), 'vice')
    await deleteAccount(captain)
    expect((await getMyClub(others[2]!)).club?.myRole).toBe('captain')
    const [r] = await adminSql()<Array<{ n: number }>>`
      SELECT count(*)::int AS n FROM rival_club_members WHERE player_id = ${captain}`
    expect(r!.n).toBe(0)
  })

  it('el último en darse de baja archiva el club', async () => {
    const { clubId, captain } = await clubWith(1)
    await deleteAccount(captain)
    expect((await club(clubId)).archived_at).not.toBeNull()
  })

  it('baja de cuenta y fichaje a la vez: no se traban', async () => {
    const { clubId, captain, token } = await clubWith(3)
    const p = await player()
    const res = await Promise.allSettled([deleteAccount(captain), joinClub(p, token, 70)])
    expect(res.every((r) => r.status === 'fulfilled')).toBe(true)
    expect(await activeCount(clubId)).toBe(3)
  })
})
