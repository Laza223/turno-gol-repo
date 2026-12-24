/**
 * Wipe legal Ley 25.326 §16 bajo el ROL REAL de producción (`turnogol_worker`),
 * no bajo el superusuario local.
 *
 * Por qué existe este archivo (clase "local enmascara", PR #30 / D5):
 * `getWorkerSql()` cae a `DATABASE_URL` (superusuario) cuando
 * `WORKER_DATABASE_URL` no está seteada — así que TODOS los tests del worker
 * corrían con un rol que puede setear GUCs SUSET y saltarse GRANTs. El wipe
 * estuvo ROTO en prod (`SET LOCAL session_replication_role` → "permission
 * denied to set parameter" bajo turnogol_worker) con la suite entera en verde.
 *
 * Acá el pool worker LOGUEA como `turnogol_worker` de verdad (se le habilita
 * LOGIN temporalmente — en prod el rol ya es LOGIN, ver deploy-playbook §7;
 * loguear en vez de SET ROLE también activa el rolconfig de la migr. 055,
 * mismo comportamiento que prod). El primer test es un tripwire: si el pool
 * vuelve a caer al superusuario, FALLA — no enmascara.
 *
 * El seed sigue corriendo por el pool superusuario (`getSql()`), igual que en
 * data-retention-cleanup.test.ts: lo que se prueba bajo rol real es el WIPE.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeSql, getSql, getWorkerSql } from '@/shared/db/client'
import { setBillingGateway } from '@/modules/billing/billing.gateway'
import { MockGateway } from '@/modules/payments/mp-gateway.mock'
import { insertCourt } from '../helpers/factories'
import { cleanupAll, createTestPlayer, createTestTenant, ensureRoles } from '../helpers/tenant'
import { FULL, ZERO, countChildren, setupTenant } from '../helpers/retention'
import { runDataRetentionCleanup } from '@/shared/jobs/workers/data-retention-cleanup.worker'

const WORKER_TEST_PASSWORD = 'turnogol_worker_it'
const DEFAULT_URL = 'postgres://postgres:postgres@127.0.0.1:54322/postgres'

let prevWorkerUrl: string | undefined
/**
 * Credencial del rol worker ANTES de este archivo, para poder devolverla igual.
 *
 * Si el rol ya podía loguearse, es una máquina de desarrollo donde alguien
 * corrió el `ALTER ROLE ... LOGIN PASSWORD` que pide
 * `docs/tecnico/testing-y-ci.md` (en CI el rol nace NOLOGIN y esto
 * queda en `null`). Dejarlo NOLOGIN —o con la password de prueba— rompe la app
 * local entera: todo lo que pasa por `getWorkerDb()`, o sea el layout admin
 * completo, tira 500 con un "password authentication failed" que miente,
 * porque no es la password sino el LOGIN. Y no alcanza con leer la DSN del
 * entorno: Vitest carga `.env.test`, no `.env.local`, así que acá esa variable
 * normalmente no existe.
 *
 * `pg_authid.rolpassword` guarda el verifier SCRAM, y `ALTER ROLE ... PASSWORD`
 * acepta un verifier ya hasheado — se restaura la credencial exacta sin
 * conocerla ni escribirla en ningún lado.
 */
let prevWorkerVerifier: string | null = null
let workerCouldLoginBefore = false
let gateway: MockGateway

beforeAll(async () => {
  // Los pools son singletons que además sobreviven al reset de módulos entre
  // archivos vía globalThis (client.ts). Adoptarlos y cerrarlos ANTES de tocar
  // el env: si quedara vivo un pool worker superusuario de otro archivo,
  // getWorkerSql() lo reusaría y este archivo probaría contra el rol
  // equivocado (el tripwire de abajo lo cazaría, pero mejor no llegar ahí).
  getSql()
  getWorkerSql()
  await closeSql()

  prevWorkerUrl = process.env.WORKER_DATABASE_URL
  const url = new URL(process.env.DATABASE_URL ?? DEFAULT_URL)
  url.username = 'turnogol_worker'
  url.password = WORKER_TEST_PASSWORD
  process.env.WORKER_DATABASE_URL = url.toString()

  const su = getSql() // recreado desde DATABASE_URL: sigue siendo superusuario
  await ensureRoles(su)
  const [before] = await su<{ can_login: boolean; verifier: string | null }[]>`
    SELECT rolcanlogin AS can_login, rolpassword AS verifier
    FROM pg_authid WHERE rolname = 'turnogol_worker'
  `
  workerCouldLoginBefore = before?.can_login === true
  prevWorkerVerifier = before?.verifier ?? null
  // 038 crea el rol NOLOGIN (la password de prod se setea a mano fuera de las
  // migraciones). Habilitar LOGIN solo mientras dura este archivo.
  await su.unsafe(`ALTER ROLE turnogol_worker LOGIN PASSWORD '${WORKER_TEST_PASSWORD}'`)
  await cleanupAll(su)

  gateway = new MockGateway()
  setBillingGateway(gateway)
}, 30_000)

afterAll(async () => {
  const su = getSql()
  await cleanupAll(su)
  if (workerCouldLoginBefore && prevWorkerVerifier) {
    // Máquina de desarrollo: se devuelve el verifier tal cual estaba, así la
    // app local sigue conectando después de correr la suite.
    await su.unsafe(
      `ALTER ROLE turnogol_worker LOGIN PASSWORD '${prevWorkerVerifier.replaceAll("'", "''")}'`,
    )
  } else {
    await su.unsafe('ALTER ROLE turnogol_worker NOLOGIN')
    await su.unsafe('ALTER ROLE turnogol_worker PASSWORD NULL')
  }
  if (prevWorkerUrl === undefined) {
    delete process.env.WORKER_DATABASE_URL
  } else {
    process.env.WORKER_DATABASE_URL = prevWorkerUrl
  }
  setBillingGateway(null)
  await closeSql()
}, 30_000)

describe('data-retention bajo turnogol_worker (rol real de prod)', () => {
  it('tripwire anti-enmascare: el pool worker corre como turnogol_worker, sin superuser, con BYPASSRLS', async () => {
    const sql = getWorkerSql()
    const [row] = await sql<
      Array<{ current_user: string; rolsuper: boolean; rolbypassrls: boolean }>
    >`
      SELECT current_user,
             r.rolsuper,
             r.rolbypassrls
      FROM pg_roles r
      WHERE r.rolname = current_user
    `
    // Si esto falla, WORKER_DATABASE_URL no se aplicó y el resto del archivo
    // estaría probando contra el superusuario — el bug exacto que dejó el
    // wipe roto en prod sin que ningún test lo viera.
    expect(row.current_user).toBe('turnogol_worker')
    expect(row.rolsuper).toBe(false)
    expect(row.rolbypassrls).toBe(true)
  })

  it('premisa del rediseño: session_replication_role sigue denegado para el rol worker', async () => {
    // Documenta POR QUÉ wipeTenant no puede usar replica role (GUC SUSET,
    // GRANT SET ON PARAMETER inaplicable en Supabase). Si algún día esto
    // deja de fallar, el approach de la migr. 058 puede simplificarse.
    const sql = getWorkerSql()
    await expect(
      sql.begin(async (tx) => {
        await tx.unsafe(`SET LOCAL session_replication_role = 'replica'`)
      }),
    ).rejects.toThrow(/permission denied/)
  })

  it('wipe completo bajo rol real: borra todas las hijas (incluida la FK circular con booking terminal), anonimiza y cancela MP', async () => {
    const { tenantId, playerId } = await setupTenant({
      scheduleDaysAgo: 1,
      status: 'blocked',
      mpSubscriptionId: 'mp-live-worker-role',
    })
    const sql = getSql()

    expect(await countChildren(sql, tenantId)).toEqual(FULL)

    // Bajo turnogol_worker esto ejercita TODO lo que el superusuario
    // enmascaraba: SET CONSTRAINTS (sin privilegios) en vez del GUC SUSET,
    // GRANT DELETE de 057/058 sobre audit_logs/daily_cash_closes, y la FK
    // enforcement real con fk_bookings_payment diferida.
    await runDataRetentionCleanup()

    expect(await countChildren(sql, tenantId)).toEqual(ZERO)

    const [tenant] = await sql<
      Array<{ status: string; name: string; mp_access_token: string | null }>
    >`
      SELECT status, name, mp_access_token FROM tenants WHERE id = ${tenantId}
    `
    expect(tenant.status).toBe('deleted')
    expect(tenant.name).toBe('[deleted]')
    expect(tenant.mp_access_token).toBeNull()

    // Cross-tenant por Ley 25.326: el jugador NO se borra.
    const [playerRow] = await sql<{ id: string }[]>`
      SELECT id FROM players WHERE id = ${playerId}
    `
    expect(playerRow?.id).toBe(playerId)

    // Post-commit best-effort: el preapproval capturado bajo lock se canceló.
    expect(gateway.cancelPreapprovalCalls).toContain('mp-live-worker-role')
  }, 60_000)
  // Migr. 147: la limpieza borra partidos, y los marcos de Tu Carta no se pierden.
  it('antes de borrar partidos los suma a la Carta: a los 12 meses y al borrar un complejo', async () => {
    const sql = getSql()
    const player = await createTestPlayer(sql)
    await sql`INSERT INTO rival_player_cards (player_id, nickname, accepted_at, terms_version)
      VALUES (${player.id}, 'Nico', now(), 'rival-fase1-2026-12-26')`
    const played = async (tenantId: string, ago: string) => {
      const court = await insertCourt(sql, tenantId)
      const [b] = await sql<{ id: string; starts_at: Date }[]>`
        INSERT INTO bookings (tenant_id, court_id, guest_name, type, status, date, time_start,
          time_end, starts_at, ends_at, price_snapshot, deposit_amount, deposit_status)
        SELECT ${tenantId}, ${court}, 'Turno de prueba', 'spontaneous', 'confirmed', t::date,
          '20:00', '21:00', t, t + interval '1 hour', 800000, 0, 'not_required'
        FROM (SELECT date_trunc('day', now() - ${ago}::interval) + interval '15 hours' AS t) x
        RETURNING id, starts_at`
      const [m] = await sql<{ id: string }[]>`
        INSERT INTO rival_matchdays (invite_code, tenant_id, creator_player_id, kind, booking_id,
          booking_linked, starts_at, format, max_starters, starters_count, entry_seq)
        VALUES (rival_md_generate_code(), ${tenantId}, ${player.id}, 'casual', ${b!.id}, true,
          ${b!.starts_at}, 5, 10, 1, 1)
        RETURNING id`
      await sql`INSERT INTO rival_matchday_entries (matchday_id, origin, player_id, role, status, queue_seq)
        VALUES (${m!.id}, 'self', ${player.id}, 'field', 'starter', 1)`
      return m!.id
    }
    const alive = await createTestTenant(sql)
    const wiped = await setupTenant({ scheduleDaysAgo: 1, status: 'blocked' })
    const ids = [
      await played(alive.id, '13 months'),
      await played(alive.id, '2 months'),
      await played(wiped.tenantId, '3 months'),
    ]

    await runDataRetentionCleanup()

    const left = await sql<{ id: string }[]>`
      SELECT id FROM rival_matchdays WHERE id IN ${sql(ids)}`
    expect(left.map((r) => r.id)).toEqual([ids[1]])
    const [card] = await sql<{ past_played: number; kinds: string[] }[]>`
      SELECT past_played, (SELECT array_agg(kind ORDER BY kind) FROM rival_card_awards a
        WHERE a.player_id = c.player_id) AS kinds
      FROM rival_player_cards c WHERE player_id = ${player.id}`
    expect(card).toEqual({ past_played: 2, kinds: ['debut', 'frame_debut'] })
  }, 60_000)
})
