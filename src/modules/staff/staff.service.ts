import { cache } from 'react'
import { and, eq, isNotNull, isNull } from 'drizzle-orm'
import { getWorkerDb } from '@/shared/db/client'
import { staffUsers, tenantStaffMembers } from '@/shared/db/schema'
import type { StaffRole } from './roles'

export interface StaffRosterMember {
  memberId: string
  staffUserId: string
  firstName: string
  lastName: string
  email: string
  role: StaffRole
  isActive: boolean
  createdAt: Date
  lastLoginAt: Date | null
}

/**
 * Contacto de la cuenta staff (email + teléfono), para derivar el contacto
 * público del complejo al crearlo (`createTenantAction` — docs/producto/alta-y-onboarding.md: "NO pedir
 * teléfono/email del complejo", se toman de la cuenta que ya los pidió en
 * `/register`). Se llama JUSTO antes de que el tenant exista — es el paso que
 * lo crea — así que no hay `app.current_tenant_id` seteado todavía.
 *
 * `staff_users` SÍ tiene RLS (migr. 006 `ENABLE` + 036 `FORCE`): la única
 * policy de SELECT (`staff_see_same_tenant_staff`) exige una fila ACTIVA en
 * `tenant_staff_members` para el tenant actual — exactamente lo que todavía
 * no existe acá. Bajo el pool restringido (`getDb`, PR #30) esta query
 * siempre devolvía 0 filas, sin excepción, para TODO alta nueva: el Paso 1
 * del wizard quedaba bloqueado con "Tu cuenta no tiene un teléfono cargado"
 * para cualquier cuenta recién registrada, no un edge case — encontrado
 * recién en e2e porque los tests de integración corren como superusuario
 * (`ensureRoles`) y nunca ejercitan RLS de verdad. Mismo patrón de acceso que
 * `getStaffTenant` en tenant.service.ts: pool bypass-capable (`getWorkerDb`),
 * filtrado explícito por un `staffUserId` ya autenticado (no user-controlled).
 *
 * `phone` puede dar `null` — la columna lo permite (staff invitado, no
 * auto-registrado) aunque el form de `/register` lo exige. Es responsabilidad
 * del caller decidir qué hacer si falta: no inventar un valor acá.
 */
export async function getStaffContact(
  staffUserId: string,
): Promise<{ email: string; phone: string | null } | null> {
  const db = getWorkerDb()
  const rows = await db
    .select({ email: staffUsers.email, phone: staffUsers.phone })
    .from(staffUsers)
    .where(eq(staffUsers.id, staffUserId))
    .limit(1)
  return rows[0] ?? null
}

/**
 * Código de referido con el que se registró esta cuenta, para
 * `createTenantAction` (B2: `resolveSignupReferrer`). Mismo patrón de acceso
 * que `getStaffContact` — se llama en el mismo instante, antes de que exista
 * `app.current_tenant_id`, así que el pool bypass-capable es obligatorio.
 */
export async function getStaffSignupReferral(
  staffUserId: string,
): Promise<{ signupReferralCode: string | null } | null> {
  const db = getWorkerDb()
  const rows = await db
    .select({ signupReferralCode: staffUsers.signupReferralCode })
    .from(staffUsers)
    .where(eq(staffUsers.id, staffUserId))
    .limit(1)
  return rows[0] ?? null
}

/**
 * Rol del miembro ACTIVO en un tenant, leído de la DB (no del JWT: el claim
 * `role` queda viejo si un admin cambia el rol después del login). Se llama
 * SIEMPRE antes de `withTenantContext` (guards.ts, with-tenant.ts,
 * with-role.ts, callbacks de MP) — es lo que decide si corresponde entrar
 * a ese contexto — así que no hay `app.current_tenant_id` seteado todavía y
 * RLS sobre `tenant_staff_members` bajo el pool restringido (`turnogol_app`,
 * PR #30) devolvería 0 filas. Mismo patrón de acceso que getStaffTenant en
 * tenant.service.ts: pool bypass-capable (`getWorkerDb`), filtrado explícito
 * por tenantId + staffUserId ya autenticados (no user-controlled).
 *
 * Cacheado por request (`React.cache`), mismo idiom que `extractAuthUser`: una
 * sola navegación del panel lo pedía hasta 4 veces sobre la MISMA fila (layout
 * de (admin), guard de la página, layout de settings, y de nuevo en
 * with-role.ts para los route handlers), y con la base en otra región cada
 * repetición es una ida y vuelta entera. La ventana del caché es un request, no
 * un proceso: un cambio de rol sigue viéndose en la navegación siguiente, que
 * es exactamente lo que este helper garantiza al no confiar en el claim del JWT.
 */
export const getStaffRole = cache(async function getStaffRole(
  tenantId: string,
  staffUserId: string,
): Promise<StaffRole | null> {
  const db = getWorkerDb()
  const rows = await db
    .select({ role: tenantStaffMembers.role })
    .from(tenantStaffMembers)
    .where(
      and(
        eq(tenantStaffMembers.tenantId, tenantId),
        eq(tenantStaffMembers.staffUserId, staffUserId),
        eq(tenantStaffMembers.isActive, true),
      ),
    )
    .limit(1)
  return rows[0]?.role ?? null
})

/**
 * staff_user_id del primer admin ACTIVO del tenant (orden por antigüedad). Lo usa
 * la impersonación del SuperAdmin como "proxy" para los FKs a staff_users.id
 * (cash_flows.registered_by, bookings.created_by_staff, daily_cash_closes.closed_by,
 * etc.): la identidad real queda en el audit log, pero las filas necesitan un
 * staff_user_id que exista en ese tenant. null si el tenant no tiene admin activo.
 *
 * Llamada SIEMPRE antes de que exista tenant context de staff: desde
 * `resolveImpersonatedStaffContextFor` (dentro de `extractAuthUser`, previo a
 * cualquier `withTenantContext`) y desde el pre-check de la acción de
 * impersonación del super admin (sesión system_admin, sin tenant context de
 * staff). Sin `app.current_tenant_id` seteado, RLS sobre `tenant_staff_members`
 * bajo el pool restringido (`turnogol_app`, PR #30) devolvería 0 filas — mismo
 * patrón de acceso que getStaffTenant/getStaffRole: pool bypass-capable
 * (`getWorkerDb`), filtrado explícito por tenantId ya resuelto (no user-controlled).
 */
export async function getFirstActiveAdminStaffUserId(tenantId: string): Promise<string | null> {
  const db = getWorkerDb()
  const rows = await db
    .select({ staffUserId: tenantStaffMembers.staffUserId })
    .from(tenantStaffMembers)
    .where(
      and(
        eq(tenantStaffMembers.tenantId, tenantId),
        eq(tenantStaffMembers.role, 'admin'),
        eq(tenantStaffMembers.isActive, true),
      ),
    )
    .orderBy(tenantStaffMembers.createdAt)
    .limit(1)
  return rows[0]?.staffUserId ?? null
}

/**
 * Upsert (por email) del registro `staff_users` global. `006_rls_policies.sql`
 * deliberadamente no da a `staff_users` policies de INSERT/UPDATE ("gestión
 * vía service role"), y `036_force_rls_remaining_tables.sql` le agregó FORCE
 * ROW LEVEL SECURITY — así que un write vía el pool de tenant (`turnogol_app`,
 * PR #30) viola RLS incluso dentro de una transacción con
 * `app.current_tenant_id` seteado, porque no hay policy que lo autorice.
 * Mismo patrón que `getOrCreateStaffUser` en auth.service.ts: pool
 * bypass-capable (`getWorkerDb`), sin filtro por tenant porque la tabla es
 * global. El caller (`inviteStaffAction`) ya validó rol admin + duplicado
 * antes de llamar a esto.
 */
export async function upsertStaffUser(
  email: string,
  firstName: string,
  lastName: string,
): Promise<{ id: string; unverified: boolean }> {
  const db = getWorkerDb()
  const lower = email.toLowerCase()
  const [row] = await db
    .insert(staffUsers)
    .values({ email: lower, firstName, lastName, emailVerifiedAt: new Date() })
    .onConflictDoUpdate({
      target: staffUsers.email,
      set: { firstName, lastName },
      // Una cuenta que nunca confirmó su mail no se toca: quien la creó pudo
      // haber escrito un mail ajeno (squatting). El caller rechaza la invitación.
      setWhere: isNotNull(staffUsers.emailVerifiedAt),
    })
    .returning({ id: staffUsers.id })

  if (row) return { id: row.id, unverified: false }
  const [existing] = await db
    .select({ id: staffUsers.id })
    .from(staffUsers)
    .where(and(eq(staffUsers.email, lower), isNull(staffUsers.emailVerifiedAt)))
    .limit(1)
  if (!existing) throw new Error('upsertStaffUser: insert/update returned no row')
  return { id: existing.id, unverified: true }
}

/** ¿Ya hay una cuenta con este mail que nunca lo confirmó? (pool worker, `staff_users` es global). */
export async function isStaffEmailUnverified(email: string): Promise<boolean> {
  const rows = await getWorkerDb()
    .select({ id: staffUsers.id })
    .from(staffUsers)
    .where(and(eq(staffUsers.email, email.toLowerCase()), isNull(staffUsers.emailVerifiedAt)))
    .limit(1)
  return rows.length > 0
}

/**
 * Roster COMPLETO (activos e inactivos) de un tenant, para la vista Equipo
 * (`(admin)/staff/page.tsx`) y el detalle de tenant del panel SuperAdmin
 * (`tenants.service.ts`). `staff_see_same_tenant_staff`
 * (006_rls_policies.sql) solo expone en `staff_users` las filas con una
 * `tenant_staff_members` ACTIVA para el tenant en curso — bajo el pool de
 * tenant (`turnogol_app`, RLS aplica) un INNER JOIN pierde por completo a
 * los miembros desactivados en vez de mostrarlos con badge "Inactivo" (el
 * admin ve a la persona esfumarse del listado). Mismo patrón que
 * getStaffRole: pool bypass-capable (`getWorkerDb`), filtrado explícito por
 * tenantId ya autenticado/validado (nunca de input del cliente) — el
 * caller es responsable de correr su guard de autorización ANTES de llamar
 * a esto.
 */
export async function listStaffRoster(tenantId: string): Promise<StaffRosterMember[]> {
  const db = getWorkerDb()
  return db
    .select({
      memberId: tenantStaffMembers.id,
      staffUserId: staffUsers.id,
      firstName: staffUsers.firstName,
      lastName: staffUsers.lastName,
      email: staffUsers.email,
      role: tenantStaffMembers.role,
      isActive: tenantStaffMembers.isActive,
      createdAt: tenantStaffMembers.createdAt,
      lastLoginAt: staffUsers.lastLoginAt,
    })
    .from(tenantStaffMembers)
    .innerJoin(staffUsers, eq(tenantStaffMembers.staffUserId, staffUsers.id))
    .where(eq(tenantStaffMembers.tenantId, tenantId))
    .orderBy(tenantStaffMembers.createdAt)
}

/**
 * El miembro (activo O inactivo) de este tenant con ese mail, o `null`.
 * La usa `resendInviteAction`: el único punto de entrada de esa acción en la
 * UI (`StaffActions.tsx`) es justamente el miembro YA desactivado (el ítem
 * "Reenviar invitación" solo se renderiza cuando `!member.isActive`), así
 * que acotar la búsqueda a `is_active = true` la dejaba siempre en 0 filas.
 * Además, igual que en `listStaffRoster`, la RLS de `staff_users` esconde
 * las filas inactivas bajo el pool de tenant — mismo bypass (`getWorkerDb`),
 * filtrado explícito por tenantId ya autenticado.
 */
export async function findTenantStaffMember(
  tenantId: string,
  email: string,
): Promise<{ staffUserId: string; role: string } | null> {
  const db = getWorkerDb()
  const rows = await db
    .select({ staffUserId: tenantStaffMembers.staffUserId, role: tenantStaffMembers.role })
    .from(tenantStaffMembers)
    .innerJoin(staffUsers, eq(tenantStaffMembers.staffUserId, staffUsers.id))
    .where(and(eq(tenantStaffMembers.tenantId, tenantId), eq(staffUsers.email, email)))
    .limit(1)
  return rows[0] ?? null
}
