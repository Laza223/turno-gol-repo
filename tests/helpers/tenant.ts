import { randomUUID } from 'node:crypto'
import { faker } from '@faker-js/faker'
import type { Sql, TransactionSql } from 'postgres'
import { withContextRollback } from '@/shared/db/client'
import { adminSql } from './admin-db'

/**
 * Corre `fn` con el ROL DE LA APLICACIÓN (`turnogol_app`) y el contexto de
 * tenant seteado: lo que esta transacción no ve, producción tampoco.
 *
 * Es la contracara de `adminSql()` (ver `./admin-db.ts`): los seeds necesitan
 * privilegios, los ASSERTS necesitan las restricciones. Un `SELECT` de
 * post-condición hecho con `adminSql()`/`getSql()` corre como superusuario y
 * por lo tanto NO prueba que la app pueda leer esa fila — ahí es donde se
 * escondieron los bugs de RLS que llegaron a producción con la suite en verde.
 *
 * Siempre hace ROLLBACK, así que también es seguro para asserts que escriben.
 *
 * Excepciones legítimas que se quedan en `adminSql()` (documentar el motivo en
 * cada caso): lecturas deliberadamente cross-tenant, tablas globales de
 * infraestructura (`processed_webhooks`, pg-boss) y tablas deny-all para el rol
 * de la app (`push_send_log`).
 */
export function asApp<T>(tenantId: string, fn: (tx: TransactionSql) => Promise<T>): Promise<T> {
  // Montado sobre `getSql()` A PROPÓSITO (withContextRollback usa ese pool): es
  // el pool cuyo DSN puede endurecerse más adelante. Hoy ya ejercita
  // `SET LOCAL ROLE` + RLS + GRANTs, que es el 90% de la clase de bugs.
  return withContextRollback({ role: 'turnogol_app', tenantId }, fn)
}

export async function ensureRoles(sql?: Sql): Promise<void> {
  const s = sql ?? adminSql()
  // Create turnogol_app role if absent (008_revokes.sql depends on it).
  await s.unsafe(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'turnogol_app') THEN
        CREATE ROLE turnogol_app NOLOGIN;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        CREATE ROLE authenticated NOLOGIN;
      END IF;
    END $$;
  `)
  // Grant membership so the test superuser (postgres) can SET LOCAL ROLE turnogol_app
  // inside tests that need to exercise RLS policies as the app role.
  //
  // turnogol_worker (migr. 038) va en el mismo saco por PARIDAD LOCAL/CI: en CI
  // `postgres` es superusuario real y asume cualquier rol sin membresía, pero en
  // Supabase local NO lo es (rolsuper=f) y el SET LOCAL ROLE explota con
  // "permission denied to set role". Sin este grant, retention-age-purges.test.ts
  // (§grants del rol worker, migr. 057) pasa en CI y falla localmente. El IF
  // EXISTS cubre el orden: el rol nace en una migración, no acá.
  await s.unsafe(`
    GRANT turnogol_app TO postgres;
    GRANT authenticated TO postgres;
    DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'turnogol_worker') THEN
        GRANT turnogol_worker TO postgres;
      END IF;
    END $$;
  `)
  // Privilegios para que lo que bloquee sea RLS y no el GRANT.
  //
  // `authenticated` sí necesita el otorgamiento masivo: es un rol de Supabase
  // que este helper crea si falta, así que ninguna migración le da nada.
  //
  // `turnogol_app` NO lo lleva, y es el arreglo del hallazgo H-6 de la auditoría
  // de aislamiento del 2026-09-05. Antes esto otorgaba las cuatro operaciones
  // sobre TODAS las tablas y después re-aplicaba a mano la lista acumulada de
  // revocaciones (migr. 008, 037, 048, 049, 059, 065, 072, 084, 085). Ese espejo
  // se mantenía a mano: una revocación nueva que llegara a una migración y no
  // acá dejaba al rol con permisos que producción no le da, y los tests de esa
  // tabla pasaban midiendo otra cosa.
  //
  // Ahora los permisos del rol salen ÚNICAMENTE de las migraciones, que es donde
  // ya estaban definidos. El único requisito es que la base local las tenga
  // aplicadas, cosa que la suite de integración ya exige. Si alguna vez faltaran,
  // el caso 0.2 del arnés del rol real se pone rojo con la diferencia exacta en
  // vez de esconderla.
  await s.unsafe(`
    GRANT USAGE ON SCHEMA public TO authenticated, turnogol_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
  `)
}

export type TestTenant = { id: string; slug: string; name: string }

export async function createTestTenant(
  sql?: Sql,
  overrides: Partial<{ slug: string; name: string; onboardingCompleted: boolean }> = {},
): Promise<TestTenant> {
  const s = sql ?? adminSql()
  const slug = overrides.slug ?? `t-${faker.string.alphanumeric(10).toLowerCase()}`
  const name = overrides.name ?? faker.company.name().slice(0, 50)
  // F-004 (QA prod 2026-08-17): searchPublicTenants/listSitemapTenants ahora
  // exigen `settings.onboarding_completed=true` — el DEFAULT de la columna
  // (migr. 003) no incluye esa key (se agregó después, solo a nivel
  // aplicación en DEFAULT_SETTINGS de tenant.service.ts). Sin este merge, TODO
  // tenant creado acá quedaría invisible en la búsqueda pública — así que el
  // default acá es `true`. `{ onboardingCompleted: false }` es el opt-out para
  // los pocos tests que ejercitan la transición de onboarding en sí (ej.
  // mp-callback-happy-path.test.ts, que necesita arrancar SIN completar).
  const onboardingCompleted = overrides.onboardingCompleted ?? true
  //
  // Dos statements, no un WITH-INSERT-luego-UPDATE fusionado: todas las
  // partes de un WITH corren contra el MISMO snapshot (regla documentada de
  // Postgres), así que el UPDATE de abajo nunca "veía" la fila insertada por
  // el INSERT hermano — devolvía 0 filas siempre, y `rows[0]` quedaba
  // `undefined` para TODO caller de `createTestTenant()`. Confirmado en vivo
  // contra Postgres real (`docker exec ... psql`), no solo por lectura.
  const inserted = await s<{ id: string }[]>`
    INSERT INTO tenants (slug, name, address, city, province, phone, email)
    VALUES (
      ${slug},
      ${name},
      ${faker.location.streetAddress()},
      ${faker.location.city()},
      ${'Buenos Aires'},
      ${faker.phone.number()},
      ${faker.internet.email().toLowerCase()}
    )
    RETURNING id
  `
  const insertedId = inserted[0]!.id
  if (!onboardingCompleted) return { id: insertedId, slug, name }
  const rows = await s<{ id: string; slug: string; name: string }[]>`
    UPDATE tenants
    SET settings = settings || '{"onboarding_completed": true}'::jsonb
    WHERE id = ${insertedId}
    RETURNING id, slug, name
  `
  return rows[0]
}

// Único por construcción: faker solo repetía de a ratos (players_email_key).
function uniqueEmail(provider: string): string {
  return `${faker.internet.username().toLowerCase()}-${randomUUID().slice(0, 8)}@${provider}`
}

export type TestPlayer = { id: string; email: string }

export async function createTestPlayer(
  sql?: Sql,
  overrides: Partial<{ email: string }> = {},
): Promise<TestPlayer> {
  const s = sql ?? adminSql()
  const email = overrides.email ?? uniqueEmail('test.local')
  const rows = await s<{ id: string; email: string }[]>`
    INSERT INTO players (email, first_name, last_name, agreed_to_terms_at, terms_version)
    VALUES (
      ${email},
      ${faker.person.firstName()},
      ${faker.person.lastName()},
      NOW(),
      ${'v1'}
    )
    RETURNING id, email
  `
  return rows[0]
}

export type TestStaff = { id: string; email: string }

export async function createTestStaffUser(
  sql?: Sql,
  overrides: Partial<{ email: string }> = {},
): Promise<TestStaff> {
  const s = sql ?? adminSql()
  const email = overrides.email ?? uniqueEmail('staff.local')
  const rows = await s<{ id: string; email: string }[]>`
    INSERT INTO staff_users (email, first_name, last_name, email_verified_at)
    VALUES (
      ${email},
      ${faker.person.firstName()},
      ${faker.person.lastName()},
      now()
    )
    RETURNING id, email
  `
  return rows[0]
}

export type TestSystemAdmin = { id: string; email: string }

export async function createTestSystemAdmin(
  sql?: Sql,
  overrides: Partial<{ email: string }> = {},
): Promise<TestSystemAdmin> {
  const s = sql ?? adminSql()
  const email =
    overrides.email ?? `sa-${Date.now()}-${faker.string.alphanumeric(6).toLowerCase()}@test.local`
  const rows = await s<{ id: string; email: string }[]>`
    INSERT INTO system_admins (email, first_name, last_name)
    VALUES (
      ${email},
      ${faker.person.firstName()},
      ${faker.person.lastName()}
    )
    RETURNING id, email
  `
  return rows[0]
}

export async function linkStaffToTenant(
  sql: Sql,
  tenantId: string,
  staffUserId: string,
  role: 'admin' | 'manager' = 'admin',
): Promise<string> {
  const rows = await sql<{ id: string }[]>`
    INSERT INTO tenant_staff_members (tenant_id, staff_user_id, role, is_active)
    VALUES (${tenantId}, ${staffUserId}, ${role}, true)
    RETURNING id
  `
  return rows[0].id
}

export async function linkPlayerToTenant(
  sql: Sql,
  tenantId: string,
  playerId: string,
): Promise<string> {
  const rows = await sql<{ id: string }[]>`
    INSERT INTO player_tenant_relationships (tenant_id, player_id)
    VALUES (${tenantId}, ${playerId})
    RETURNING id
  `
  return rows[0].id
}

export async function cleanupAll(sql?: Sql): Promise<void> {
  const s = sql ?? adminSql()
  // Order respects FKs. Staff and players cleared last (referenced by many).
  await s.unsafe(`
    TRUNCATE TABLE
      audit_logs,
      notifications,
      daily_cash_closes,
      cash_flows,
      payments,
      bookings,
      booking_settlements,
      abonados,
      tenant_subscriptions,
      tenant_player_bans,
      player_tenant_relationships,
      tenant_staff_members,
      courts,
      processed_webhooks,
      push_send_log,
      ops_alerts,
      rival_clubs,
      tenants,
      system_admins,
      staff_users,
      players
    RESTART IDENTITY CASCADE;
  `)
}
