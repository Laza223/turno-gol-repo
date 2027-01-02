import { cache } from 'react'
import { and, eq, like, ne, or, sql } from 'drizzle-orm'
import { getDb, getSql, getWorkerDb, withTenantContext, type DbTx } from '@/shared/db/client'
import { plans, tenants, tenantStaffMembers, tenantSubscriptions } from '@/shared/db/schema'
import { insertAuditLog } from '@/shared/db/audit'
import { enqueueTenantOwnerNotification } from '@/modules/notifications/notification.service'
import { ensureReferralCode } from '@/modules/referrals/referral.service'
import { captureMessage } from '@/lib/sentry'
import { DEFAULT_CANCELLATION_HOURS_BEFORE, TRIAL_DAYS } from '@/shared/constants'
import { generateSlug, RESERVED_SLUGS } from './tenant.utils'
import type {
  CreateTenantInput,
  OpeningHours,
  TenantRow,
  TenantSettings,
  UpdateTenantInput,
  UpdateTenantSettingsInput,
} from './tenant.types'

export { generateSlug } from './tenant.utils'

export async function generateUniqueSlug(name: string): Promise<string> {
  const db = getDb()
  let base = generateSlug(name)
  // Un slug igual a un segmento estático del App Router queda shadowed (Next
  // resuelve estático antes que (public)/[slug]): se sufija antes de buscar colisiones.
  if (RESERVED_SLUGS.has(base)) base = `${base}-futbol`
  const existing = await db
    .select({ slug: tenants.slug })
    .from(tenants)
    .where(or(eq(tenants.slug, base), like(tenants.slug, `${base}-%`)))
  const slugSet = new Set(existing.map((r) => r.slug))
  for (const reserved of RESERVED_SLUGS) slugSet.add(reserved)
  if (!slugSet.has(base)) return base
  for (let i = 2; i < 1000; i++) {
    const candidate = `${base}-${i}`
    if (!slugSet.has(candidate)) return candidate
  }
  return `${base}-${Date.now()}`
}

export const DEFAULT_SETTINGS: TenantSettings = {
  // Un complejo recién creado todavía no conectó MercadoPago, así que no puede cobrar
  // seña: arranca en "Sin seña". El admin la habilita en Settings → Reservas una vez
  // que conecta MP. (Fix: antes defaulteaba a true y mostraba "Requerir seña" tildado
  // sin forma de cobrarla.)
  requires_deposit: false,
  deposit_percentage: 30,
  cancellation_policy: {
    hours_before: DEFAULT_CANCELLATION_HOURS_BEFORE,
    penalty_type: 'deposit',
    penalty_amount: null,
  },
  accepts_cash: true,
  accepts_transfer: true,
  accepts_mercadopago: true,
  allow_online_booking: true,
  booking_advance_days: 6,
  onboarding_step: 1,
  onboarding_completed: false,
}

/**
 * Borde de conversión de las coordenadas, lado ESCRITURA.
 *
 * La columna es `numeric(10,7)` y drizzle la habla como string (sin `mode`),
 * mientras que el dominio (`TenantRow`, `UpdateTenantInput`) habla números.
 * `toFixed(7)` en vez de `String(n)` por dos motivos: lo guardado queda
 * idéntico a lo enviado (ida y vuelta estable con la escala de la columna) y
 * se elimina la clase de bug de la notación exponencial (`String(1e-7)` da
 * `'1e-7'`).
 */
export function coordinateToColumn(value: number | null): string | null {
  return value === null ? null : value.toFixed(7)
}

/** Idem, lado LECTURA. `Number(null)` es 0, así que el null se preserva antes. */
function coordinateFromColumn(value: string | null): number | null {
  return value === null ? null : Number(value)
}

/**
 * Fila de precio vigente. Desde la migr. 091 `plans` tiene UNA sola activa
 * (`slug = 'turnogol'`), así que ya no se elige plan: se resuelve. Sin esta
 * fila, subscribe() no encuentra suscripción y tira SubscriptionNotFoundError
 * para todo tenant nuevo.
 */
export async function resolveActivePlanId(db: Pick<DbTx, 'select'>): Promise<string> {
  const [activePlan] = await db
    .select({ id: plans.id })
    .from(plans)
    .where(eq(plans.isActive, true))
    .orderBy(plans.sortOrder)
    .limit(1)
  if (!activePlan) {
    throw new Error('No hay ningún plan activo — no se puede crear el trial')
  }
  return activePlan.id
}

export type TrialScaffolding = {
  tenantId: string
  tenantName: string
  staffUserId: string
  planId: string
  trialEndsAt: Date
  billedCourts: number
  /** El rastro del alta, en la misma transacción. */
  audit?: {
    actorId: string
    actorType: 'staff' | 'system'
    action: string
    metadata?: Record<string, unknown>
  }
  /** Solo si el alta fijó los días explícitamente (ver `TrialWelcomeData`). */
  trialDays?: number
}

/**
 * Lo que arranca la prueba de un complejo que ya existe: membresía del dueño,
 * suscripción en prueba, auditoría y mail de bienvenida. Va adentro de la
 * transacción del caller: el alta común (`createTenantWithTrial`) y la entrega de
 * un borrador (`claimHandoff`) comparten esto para no tener dos arranques.
 */
export async function insertTrialScaffolding(tx: DbTx, input: TrialScaffolding): Promise<void> {
  await tx.insert(tenantStaffMembers).values({
    tenantId: input.tenantId,
    staffUserId: input.staffUserId,
    role: 'admin',
    isActive: true,
  })
  await tx.insert(tenantSubscriptions).values({
    tenantId: input.tenantId,
    planId: input.planId,
    billedCourts: input.billedCourts,
    currentPeriodStart: new Date(),
    currentPeriodEnd: input.trialEndsAt,
  })

  if (input.audit) {
    await insertAuditLog(tx, {
      tenantId: input.tenantId,
      actorId: input.audit.actorId,
      actorType: input.audit.actorType,
      action: input.audit.action,
      resourceType: 'tenant',
      resourceId: input.tenantId,
      metadata: input.audit.metadata,
    })
  }

  // Bienvenida. Va DESPUÉS del insert de tenant_staff_members a propósito:
  // `enqueueTenantOwnerNotification` resuelve los destinatarios leyendo esa
  // tabla, así que invertir el orden manda el mail a nadie, en silencio.
  //
  // Sin try/catch adentro de la transacción — es una clase de bug ya barrida
  // en este repo (ver caja/actions.ts:107): tragarse el error dejaría el alta
  // commiteada a medias. Acá encolar es un INSERT más; si falla, falló la DB
  // y el alta entera tiene que abortar igual.
  //
  // No hace falta `dispatchEmail` post-commit: el worker send-email barre las
  // notificaciones en `queued` cada minuto.
  //
  // El nombre sale de `staff_users` (tabla global, sin RLS): ya está en la base
  // y así no hay dos fuentes que puedan discrepar.
  const ownerRows = (await tx.execute(
    sql`SELECT first_name FROM staff_users WHERE id = ${input.staffUserId} LIMIT 1`,
  )) as unknown as Array<{ first_name: string | null }>

  await enqueueTenantOwnerNotification(
    {
      tenantId: input.tenantId,
      templateName: 'trial_welcome',
      triggerEvent: 'tenant.created',
      content: {
        ownerName: ownerRows[0]?.first_name ?? '',
        tenantName: input.tenantName,
        // Solo cuando el alta fijó los días explícitamente. El self-signup NO los
        // manda: su trial de `TRIAL_DAYS` se extiende después desde soporte y el mail ya
        // salió — ver el comentario de `TrialWelcomeData`.
        ...(input.trialDays !== undefined ? { trialDays: input.trialDays } : {}),
      },
    },
    tx,
    { onlyRole: 'admin' },
  )
}

export async function createTenantWithTrial(
  input: CreateTenantInput,
): Promise<{ id: string; slug: string }> {
  const db = getDb()
  const slug = await generateUniqueSlug(input.name)
  // El default (`TRIAL_DAYS`) es el del self-signup y el del alta asistida, y no se toca.
  // Si algún día llega `input.trialDays`, el MISMO número alimenta
  // `trial_ends_at`, `current_period_end` y el copy del mail de bienvenida: son
  // tres lugares que un cliente puede comparar entre sí.
  const trialDays = input.trialDays ?? TRIAL_DAYS
  const trialEndsAt = new Date(Date.now() + trialDays * 24 * 60 * 60 * 1000)

  // Se resuelve ANTES de insertar el tenant: `db` no es una transacción, así
  // que tirar después dejaba un complejo huérfano, sin suscripción.
  const planId = await resolveActivePlanId(db)

  const [tenant] = await db
    .insert(tenants)
    .values({
      ...(input.id ? { id: input.id } : {}),
      slug,
      name: input.name,
      address: input.address,
      city: input.city,
      province: input.province,
      phone: input.phone,
      email: input.email,
      latitude: coordinateToColumn(input.latitude ?? null),
      longitude: coordinateToColumn(input.longitude ?? null),
      locationIsApproximate:
        input.latitude == null ? false : (input.locationIsApproximate ?? false),
      status: 'trialing',
      trialEndsAt,
      settings: DEFAULT_SETTINGS as unknown as Record<string, unknown>,
      // Programa de referidos (B2), ya resuelto por el caller.
      referredByTenantId: input.referredByTenantId ?? null,
    })
    .returning({ id: tenants.id, slug: tenants.slug })

  // tenant.id was just generated — there's no pre-existing tenant context to
  // inherit, so RLS on tenant_staff_members / tenant_subscriptions
  // (tenant_id = app.current_tenant_id) needs it set explicitly to this
  // brand-new id before the INSERTs.
  await withTenantContext(tenant.id, (tx) =>
    insertTrialScaffolding(tx, {
      tenantId: tenant.id,
      tenantName: input.name,
      staffUserId: input.staffUserId,
      planId,
      trialEndsAt,
      // Nace facturando por 1 cancha (el piso del modelo). El paso 3 del
      // wizard lo sube a las que el complejo realmente cargó.
      billedCourts: 1,
      // Alta asistida: el audit va en esta transacción para que no exista un
      // complejo creado desde el super-admin sin su rastro.
      audit: input.assistedBy
        ? {
            actorId: input.assistedBy.systemAdminId,
            actorType: 'system',
            action: 'support.tenant.created',
            metadata: input.assistedBy.metadata,
          }
        : undefined,
      trialDays: input.trialDays,
    }),
  )

  // Programa de referidos permanente (docs/producto/vendedores-y-referidos.md):
  // todo complejo nace con su código. Best-effort A PROPÓSITO y fuera de la
  // transacción: el alta ya está commiteada y no debe fallar por el código;
  // si esto falla queda el botón "Generar mi link" de /settings/invitar.
  try {
    await ensureReferralCode(tenant.id)
  } catch (err) {
    captureMessage('createTenantWithTrial: no se pudo generar el código de referido', {
      level: 'warning',
      extra: { tenantId: tenant.id, error: err instanceof Error ? err.message : String(err) },
    })
  }

  return tenant
}

const TENANT_ROW_COLUMNS = {
  id: tenants.id,
  slug: tenants.slug,
  name: tenants.name,
  description: tenants.description,
  logoUrl: tenants.logoUrl,
  coverUrl: tenants.coverUrl,
  address: tenants.address,
  city: tenants.city,
  province: tenants.province,
  phone: tenants.phone,
  whatsapp: tenants.whatsapp,
  email: tenants.email,
  status: tenants.status,
  trialEndsAt: tenants.trialEndsAt,
  settings: tenants.settings,
  openingHours: tenants.openingHours,
  closedDates: tenants.closedDates,
  closesNextDay: tenants.closesNextDay,
  mpConnectedAt: tenants.mpConnectedAt,
  mpNickname: tenants.mpNickname,
  mpDisconnectedAt: tenants.mpDisconnectedAt,
  latitude: tenants.latitude,
  longitude: tenants.longitude,
  locationIsApproximate: tenants.locationIsApproximate,
} as const

function rowToTenantRow(
  t: Pick<typeof tenants.$inferSelect, keyof typeof TENANT_ROW_COLUMNS>,
): TenantRow {
  return {
    id: t.id,
    slug: t.slug,
    name: t.name,
    description: t.description,
    logoUrl: t.logoUrl,
    coverUrl: t.coverUrl,
    address: t.address,
    city: t.city,
    province: t.province,
    phone: t.phone,
    whatsapp: t.whatsapp,
    email: t.email,
    status: t.status,
    trialEndsAt: t.trialEndsAt,
    settings: t.settings as TenantSettings,
    openingHours: t.openingHours as OpeningHours,
    closedDates: t.closedDates as string[] | null,
    closesNextDay: t.closesNextDay,
    mpConnectedAt: t.mpConnectedAt,
    mpNickname: t.mpNickname,
    mpDisconnectedAt: t.mpDisconnectedAt,
    latitude: coordinateFromColumn(t.latitude),
    longitude: coordinateFromColumn(t.longitude),
    locationIsApproximate: t.locationIsApproximate,
  }
}

/**
 * Cacheado por request (`React.cache`), mismo idiom que `extractAuthUser`: el
 * layout de (admin) y el guard de cada página lo pedían por separado sobre la
 * misma fila (tres veces en `/settings/*`, que suma su propio layout), y con la
 * base en otra región cada repetición es una ida y vuelta entera. La ventana es
 * un request: ninguna Server Action lo lee dos veces esperando ver una escritura
 * intermedia.
 *
 * Resuelve el complejo activo de la sesión con DOS fuentes posibles (AUD-01):
 * la membresía en `tenant_staff_members` (la fuente de verdad) y el
 * `preferredTenantId` opcional, que es el claim `app_metadata.tenant_id` del
 * JWT — lo que el staff eligió en /select-tenant. Si viene y el staff tiene
 * una membresía ACTIVA ahí, se devuelve ese. Si no viene, o el claim apunta a
 * un complejo donde el staff no tiene membresía activa, se cae a la membresía
 * activa más antigua (comportamiento de siempre). El claim nunca se honra a
 * ciegas: nadie lo revalida al escribirlo, y esta función alimenta lo que se
 * pinta en el panel sin volver a mirar el rol — un claim hacia un complejo
 * ajeno jamás puede hacer que esto devuelva ese complejo.
 */
export const getStaffTenant = cache(async function getStaffTenant(
  staffUserId: string,
  preferredTenantId?: string | null,
): Promise<TenantRow | null> {
  // Called before any tenant_id is known (that's what it's resolving) —
  // RLS on tenant_staff_members requires app.current_tenant_id, which
  // doesn't exist yet here. Needs a bypass-capable pool, same as
  // resolveStaffTenants in auth.service.ts. Parameterized by an already
  // -authenticated staffUserId, not user-controlled input.
  const db = getWorkerDb()
  const rows = await db
    .select({ tenants: TENANT_ROW_COLUMNS })
    .from(tenants)
    .innerJoin(tenantStaffMembers, eq(tenantStaffMembers.tenantId, tenants.id))
    .where(
      and(eq(tenantStaffMembers.staffUserId, staffUserId), eq(tenantStaffMembers.isActive, true)),
    )
    .orderBy(tenantStaffMembers.createdAt)
  if (!rows.length) return null
  if (preferredTenantId) {
    const preferido = rows.find((row) => row.tenants.id === preferredTenantId)
    if (preferido) return rowToTenantRow(preferido.tenants)
  }
  return rowToTenantRow(rows[0].tenants)
})

/**
 * Tenant por id, sin pasar por una membresía de staff. Lo usa el resolver de
 * impersonación del SuperAdmin (entra a un tenant por id, no por su sesión).
 */
export async function getTenantById(tenantId: string): Promise<TenantRow | null> {
  const db = getDb()
  const rows = await db
    .select(TENANT_ROW_COLUMNS)
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1)
  if (!rows.length) return null
  return rowToTenantRow(rows[0])
}

export async function updateTenant(tenantId: string, data: UpdateTenantInput): Promise<void> {
  const db = getDb()
  // Las coordenadas salen del spread: el input las trae como number y la
  // columna las quiere como string. El spread condicional conserva la
  // semántica de update parcial que el resto del objeto ya tenía — quien no
  // manda coordenadas (el wizard, el form de contacto) no las pisa; quien
  // manda `null` explícito (el form de ubicación, botón "Quitar") las borra.
  const { latitude, longitude, locationIsApproximate, ...rest } = data
  // Sin punto no hay punto aproximado: quitarlo apaga la marca.
  const approximate = latitude === null ? false : locationIsApproximate
  await db
    .update(tenants)
    .set({
      ...rest,
      ...(latitude !== undefined ? { latitude: coordinateToColumn(latitude) } : {}),
      ...(longitude !== undefined ? { longitude: coordinateToColumn(longitude) } : {}),
      ...(approximate !== undefined ? { locationIsApproximate: approximate } : {}),
      updatedAt: new Date(),
    })
    .where(eq(tenants.id, tenantId))
}

export async function updateTenantSettings(
  tenantId: string,
  patch: UpdateTenantSettingsInput,
): Promise<void> {
  // BUG FIX (jsonb double-encode): escribir el objeto via drizzle `.set()` sobre
  // una columna jsonb con este driver (postgres-js) lo guarda como un JSON STRING
  // escalar (`"{...}"`), no como objeto. Tras el save, `settings->>'key'` y
  // `tenant.settings.key` devuelven null/undefined → la config del complejo queda
  // corrupta. Se escribe con el cliente porsager + `sql.json()` (single-encode).
  // La hermana completeOnboarding tiene el MISMO bug.
  const sql = getSql()
  const rows = await sql<{ settings: TenantSettings }[]>`
    SELECT settings FROM tenants WHERE id = ${tenantId} LIMIT 1
  `
  if (!rows.length) throw new Error('Tenant not found')
  const merged = { ...rows[0]!.settings, ...patch }
  await sql`
    UPDATE tenants
    SET settings = ${sql.json(merged as unknown as Parameters<typeof sql.json>[0])},
        updated_at = NOW()
    WHERE id = ${tenantId}
  `
}

export async function completeOnboarding(tenantId: string): Promise<void> {
  // Mismo bug de doble-encode jsonb: ver updateTenantSettings.
  const sql = getSql()
  const rows = await sql<{ settings: TenantSettings }[]>`
    SELECT settings FROM tenants WHERE id = ${tenantId} LIMIT 1
  `
  if (!rows.length) throw new Error('Tenant not found')
  const settings = {
    ...rows[0]!.settings,
    onboarding_completed: true,
    onboarding_completed_at: new Date().toISOString(),
  }
  await sql`
    UPDATE tenants
    SET settings = ${sql.json(settings as unknown as Parameters<typeof sql.json>[0])},
        updated_at = NOW()
    WHERE id = ${tenantId}
  `
}

/**
 * ¿Esta cuenta de MercadoPago ya está cobrando para OTRO complejo?
 *
 * Una cuenta de MP cobra para un solo complejo (decisión 2026-07-31, migr.
 * 069). El índice único es la red de seguridad ante dos requests simultáneos;
 * este chequeo existe para poder dar un mensaje que se entienda en vez de un
 * error de constraint.
 *
 * Pool worker a propósito: `tenants` no tiene RLS, pero la consulta es
 * cross-tenant por naturaleza —justamente busca en los complejos ajenos— y
 * dejarla en el pool restringido la ataría al contexto del tenant en curso.
 * Devuelve solo el nombre: nunca credenciales de otro complejo.
 *
 * Sin `exceptTenantId` contesta "¿qué complejo cobra con esta cuenta?": así
 * resuelve el webhook de desvinculación (`mp-connect`) de quién es el aviso.
 */
export async function findTenantUsingMpAccount(
  mpUserId: string,
  exceptTenantId?: string,
): Promise<{ id: string; name: string } | null> {
  const rows = await getWorkerDb()
    .select({ id: tenants.id, name: tenants.name })
    .from(tenants)
    .where(
      exceptTenantId
        ? and(eq(tenants.mpUserId, mpUserId), ne(tenants.id, exceptTenantId))
        : eq(tenants.mpUserId, mpUserId),
    )
    .limit(1)
  return rows[0] ?? null
}

export async function connectMercadoPago(
  tenantId: string,
  data: {
    mpAccessToken: string
    mpRefreshToken: string
    mpUserId: string
    mpPublicKey: string
    mpNickname?: string | null
  },
): Promise<void> {
  const db = getDb()
  await db
    .update(tenants)
    .set({
      mpAccessToken: data.mpAccessToken,
      mpRefreshToken: data.mpRefreshToken,
      mpUserId: data.mpUserId,
      mpPublicKey: data.mpPublicKey,
      mpNickname: data.mpNickname ?? null,
      mpConnectedAt: new Date(),
      // Reconectar cura la marca de "MercadoPago se desconectó" (migr. 100).
      mpDisconnectedAt: null,
      updatedAt: new Date(),
    })
    .where(eq(tenants.id, tenantId))
}

/**
 * Desvincula la cuenta de MercadoPago del complejo.
 *
 * Por qué existe: hasta ahora conectar era un camino de una sola dirección. El
 * botón de /settings/facturacion se oculta cuando `mpConnectedAt` está seteado
 * y no había ninguna otra puerta, así que un complejo que conectó la cuenta
 * equivocada —o que cambia de cuenta— quedaba trabado sin salida in-app.
 *
 * Apaga `requires_deposit` en el mismo UPDATE, y eso no es un extra: exigir
 * seña sin MercadoPago conectado es justo el estado que dejaba al jugador
 * colgado en el checkout (F-003 del QA de producción 2026-08-17; el guard de
 * `updateReservasPolicyAction` impide ENTRAR a ese estado, así que desconectar
 * sin apagar la seña lo reconstruiría por la puerta de atrás). Un solo
 * statement para que no exista una ventana con seña activa y sin credenciales.
 *
 * El `%` de seña se deja como está: es la preferencia del complejo y sirve tal
 * cual cuando vuelva a conectar.
 */
export async function disconnectMercadoPago(
  tenantId: string,
  tx: DbTx,
): Promise<{ mpUserId: string | null }> {
  // Un solo statement: lee el `mp_user_id` que había y lo limpia en el mismo
  // UPDATE. Hace falta devolverlo porque `TenantRow` no lo expone y es el dato
  // con el que el audit log reconstruye a qué cuenta estaba vinculado. `RETURNING`
  // trae la fila NUEVA, así que el valor viejo se saca del `FROM` — que ve el
  // snapshot previo al UPDATE dentro de la misma sentencia.
  const rows = await tx.execute<{ mp_user_id: string | null }>(sql`
    UPDATE tenants AS t
    SET mp_access_token = NULL,
        mp_refresh_token = NULL,
        mp_user_id = NULL,
        mp_public_key = NULL,
        mp_nickname = NULL,
        mp_connected_at = NULL,
        mp_disconnected_at = NULL,
        -- t.settings calificado: con el self-join del FROM, "settings" a secas
        -- es ambiguo (42702). El lado izquierdo del SET nunca lleva prefijo;
        -- el derecho sí lo necesita. (Sin backticks en este comentario: cierran
        -- el template literal de JS.)
        settings = t.settings || '{"requires_deposit": false}'::jsonb,
        updated_at = NOW()
    FROM tenants AS previo
    WHERE t.id = ${tenantId} AND previo.id = t.id
    RETURNING previo.mp_user_id AS mp_user_id
  `)
  return { mpUserId: rows[0]?.mp_user_id ?? null }
}

/**
 * El staff entró al panel. Escribe `last_staff_seen_at` como mucho una vez por
 * día (dato operativo para soporte; ya no dispara ningún borrado). El WHERE hace
 * que la visita de todos los días sea un UPDATE de 0 filas por PK.
 *
 * Lo llama el layout de `(admin)` fuera del render (`after()`) y nunca tira: una
 * falla acá no puede tirar abajo el panel.
 */
export async function touchStaffSeen(tenantId: string): Promise<void> {
  try {
    await getDb().execute(sql`
      UPDATE tenants
      SET last_staff_seen_at = NOW()
      WHERE id = ${tenantId}
        AND (last_staff_seen_at IS NULL OR last_staff_seen_at < NOW() - INTERVAL '1 day')
    `)
  } catch (err) {
    captureMessage('touchStaffSeen failed', {
      level: 'warning',
      extra: { tenantId, error: err instanceof Error ? err.message : String(err) },
    })
  }
}
