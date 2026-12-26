import { createHash, timingSafeEqual } from 'node:crypto'
import { and, asc, eq, sql } from 'drizzle-orm'
import { activityOf, loadTenantActivity } from '@/modules/billing/lifecycle-activity'
import { comparable, normalizeProvince } from '@/modules/geo/normalize'
import { searchLocalities } from '@/modules/geo/localities.service'
import type { GeoLocality } from '@/modules/geo/geo.types'
import { createDraftTenant, type DraftIdentity } from '@/modules/sales/draft.service'
import { SUPER_ADMIN_SALES_PATHS } from '@/modules/sales/draft-steps'
import { revokeHandoff } from '@/modules/sales/handoff.service'
import type { SalesActor } from '@/modules/sales/sales-actor'
import { updateWizardIdentitySchema } from '@/modules/tenants/tenant.schema'
import type { PendingSetup, TenantSettings } from '@/modules/tenants/tenant.types'
import * as drafts from '@/server/sales/draft-actions'
import type { SalesGate } from '@/server/sales/draft-actions'
import { getWorkerDb, withDisposableWorkerDb } from '@/shared/db/client'
import { staffUsers, systemAdmins, tenantStaffMembers, tenants } from '@/shared/db/schema'
import { parseAllowlist } from '@/shared/security/email-allowlist'
import type { SetterDraftInput } from './setter.schema'

/**
 * La puerta del setter (docs/producto/vendedores-y-referidos.md): un servicio nuestro arma el
 * borrador de un complejo y recibe el link de entrega, igual que el super admin en el modo venta.
 *
 * Solo llega a los borradores que creó él: el id del complejo sale de `reference`, el nombre que el
 * servicio le pone al pedido, así que no hay forma de nombrar otro complejo. Por eso repetir un
 * pedido tampoco crea dos.
 */

/** Compara huellas, no los textos: mismo largo siempre y sin filtrar nada por el tiempo. */
export function isSetterRequest(authorization: string | null): boolean {
  const secret = process.env.SETTER_API_SECRET
  if (!secret || !authorization?.startsWith('Bearer ')) return false
  const digest = (value: string) => createHash('sha256').update(value).digest()
  return timingSafeEqual(digest(authorization.slice('Bearer '.length)), digest(secret))
}

/** UUID v8 (de contenido propio) a partir de la referencia: la misma referencia, el mismo complejo. */
function tenantIdFor(reference: string): string {
  const bytes = createHash('sha256').update(`setter:${reference}`).digest().subarray(0, 16)
  bytes[6] = (bytes[6]! & 0x0f) | 0x80
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = bytes.toString('hex')
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-')
}

/** Actúa en nombre del super admin más viejo que sigue activo y en la lista. Sin ninguno, no hay puerta. */
async function setterActor(): Promise<SalesActor | null> {
  const allowlist = new Set(parseAllowlist(process.env.SYSTEM_ADMIN_EMAILS))
  const admins = await getWorkerDb()
    .select({ id: systemAdmins.id, email: systemAdmins.email })
    .from(systemAdmins)
    .where(eq(systemAdmins.status, 'active'))
    .orderBy(asc(systemAdmins.createdAt))
  const admin = admins.find((a) => allowlist.has(a.email.trim().toLowerCase()))
  return admin ? { kind: 'system_admin', systemAdminId: admin.id, via: 'setter' } : null
}

/**
 * La localidad tiene que existir con su nombre oficial: la búsqueda pública filtra la ciudad por
 * igualdad exacta, y un tipeo acá deja al complejo donde nadie lo encuentra.
 */
function findLocality(city: string, province: string): GeoLocality | null {
  const wanted = comparable(city)
  const inProvince = comparable(normalizeProvince(province))
  return (
    searchLocalities(city, { limit: 200 }).find(
      (l) => comparable(l.city) === wanted && comparable(l.province) === inProvince,
    ) ?? null
  )
}

async function tenantState(
  id: string,
): Promise<{ status: string; missing: PendingSetup[] } | null> {
  const [row] = await getWorkerDb()
    .select({ status: tenants.status, settings: tenants.settings })
    .from(tenants)
    .where(eq(tenants.id, id))
    .limit(1)
  if (!row) return null
  const { pending_setup: missing = [] } = row.settings as unknown as TenantSettings
  return { status: row.status, missing }
}

export type SetterDraftResult =
  | { ok: true; id: string; link: string; expiresAt: string }
  /**
   * `rejected`: hay que pedirle otro dato al dueño. `closed`: ese complejo ya no es un borrador.
   * `unavailable`: falló algo nuestro; repetir el mismo pedido es seguro.
   */
  | { ok: false; reason: 'rejected' | 'closed' | 'unavailable'; message: string }

type Failure = Extract<SetterDraftResult, { ok: false }>

function failure(message: string): Failure {
  if (message === drafts.DRAFT_ERRORS.notDraft) return { ok: false, reason: 'closed', message }
  const ours =
    message === drafts.DRAFT_ERRORS.saveFailed || message === drafts.DRAFT_ERRORS.linkFailed
  return { ok: false, reason: ours ? 'unavailable' : 'rejected', message }
}

/** Más que un pedido entero, menos que `maxDuration` de la ruta. */
const LOCK_TIMEOUT_MS = 50_000

/**
 * Un pedido a la vez por complejo: dos iguales no se pisan los pasos ni se cancelan el link. El que
 * llega con otro en marcha no espera (`null`): `lock_timeout` del rol worker lo cortaría igual.
 */
function oneAtATime<T>(id: string, run: () => Promise<T>): Promise<T | null> {
  return withDisposableWorkerDb(LOCK_TIMEOUT_MS, (db) =>
    db.transaction(async (tx) => {
      const [lock] = await tx.execute<{ free: boolean }>(
        sql`SELECT pg_try_advisory_xact_lock(hashtext(${`setter:${id}`})) AS free`,
      )
      return lock?.free ? run() : null
    }),
  )
}

function identityForm(input: SetterDraftInput, place: GeoLocality): FormData {
  const form = new FormData()
  form.set('name', input.name)
  form.set('address', input.address)
  form.set('city', place.city)
  form.set('province', place.province)
  if (place.lat !== null && place.lng !== null) {
    // El centro de la localidad: "Cómo llegar" usa la dirección escrita hasta que alguien marque el punto.
    form.set('latitude', String(place.lat))
    form.set('longitude', String(place.lng))
    form.set('locationIsApproximate', '1')
  }
  return form
}

/** Arma (o corrige) el borrador entero y emite el link de entrega. */
export async function createSetterDraft(input: SetterDraftInput): Promise<SetterDraftResult> {
  const actor = await setterActor()
  if (!actor) return { ok: false, reason: 'unavailable', message: 'La puerta no está configurada.' }

  const place = findLocality(input.city, input.province)
  if (!place) return failure('No encontré esa localidad en esa provincia.')
  const form = identityForm(input, place)
  const identity = updateWizardIdentitySchema.safeParse(Object.fromEntries(form))
  if (!identity.success) return failure(identity.error.issues[0]?.message ?? 'Datos inválidos')

  const id = tenantIdFor(input.reference)
  const result = await oneAtATime(id, () => saveAndIssue(id, input, form, identity.data, actor))
  return (
    result ?? {
      ok: false,
      reason: 'unavailable',
      message: 'Hay otro pedido igual en marcha. Probá de nuevo.',
    }
  )
}

async function saveAndIssue(
  id: string,
  input: SetterDraftInput,
  form: FormData,
  identity: DraftIdentity,
  actor: SalesActor,
): Promise<SetterDraftResult> {
  const gate: SalesGate = {
    authorize: async () => ({ ok: true, actor }),
    paths: SUPER_ADMIN_SALES_PATHS,
  }

  const existed = (await tenantState(id)) !== null
  if (existed) {
    // Primero se cancela el link: sin link nadie lo puede aceptar mientras se corrige. Y si lo
    // aceptaron justo antes, el estado leído después lo dice y no se toca nada.
    await revokeHandoff(id, actor)
    if ((await tenantState(id))?.status !== 'draft') return failure(drafts.DRAFT_ERRORS.notDraft)
  } else {
    await createDraftTenant(identity, actor, id)
  }

  const { schedule, ...prices } = input.setup
  const counts = Object.fromEntries(prices.formats.map((f) => [String(f.format), f.count]))
  const complete = schedule !== undefined && prices.formats.every((f) => f.dayPrice !== undefined)
  const steps = [
    ...(existed ? [() => drafts.updateDraftIdentity(gate, id, form)] : []),
    () => drafts.saveDraftCourts(gate, id, counts),
    ...(complete
      ? [
          () => drafts.saveDraftSchedule(gate, id, schedule),
          () => drafts.saveDraftPrices(gate, id, prices),
        ]
      : [() => drafts.saveDraftPendingSetup(gate, id, input.setup)]),
    () => drafts.saveDraftProfile(gate, id, input.profile),
  ]
  // En orden: los precios se calculan sobre el horario ya guardado.
  for (const step of steps) {
    const result = await step()
    if (!result.success) return failure(result.error)
  }

  const owner = new FormData()
  owner.set('email', input.ownerEmail)
  const handoff = await drafts.issueDraftHandoff(gate, id, owner)
  if (handoff.status !== 'issued') {
    return failure(handoff.status === 'error' ? handoff.message : drafts.DRAFT_ERRORS.linkFailed)
  }
  return { ok: true, id, link: handoff.link, expiresAt: handoff.expiresAt }
}

export type SetterComplexStatus = {
  /** `claimed`: lo aceptó su dueño, esté como esté hoy. `discarded`: dado de baja, antes o después. */
  status: 'draft' | 'claimed' | 'discarded'
  emailVerified: boolean
  fixedTeams: number
  onlineBookings: number
  /** Lo que el dueño todavía no cargó. Con algo acá, el complejo está cerrado. */
  missing: PendingSetup[]
}

/** En qué anda un complejo que armó el setter. Solo cantidades: ningún dato de sus clientes. */
export async function readSetterComplex(reference: string): Promise<SetterComplexStatus | null> {
  const id = tenantIdFor(reference)
  const state = await tenantState(id)
  if (!state) return null
  const { status, missing } = state
  const [owner] = await getWorkerDb()
    .select({
      verified: sql<boolean>`coalesce(bool_or(${staffUsers.emailVerifiedAt} is not null), false)`,
    })
    .from(tenantStaffMembers)
    .innerJoin(staffUsers, eq(staffUsers.id, tenantStaffMembers.staffUserId))
    .where(and(eq(tenantStaffMembers.tenantId, id), eq(tenantStaffMembers.role, 'admin')))
  const activity = activityOf(await loadTenantActivity([id]), id)
  return {
    status: status === 'draft' ? 'draft' : status === 'deleted' ? 'discarded' : 'claimed',
    emailVerified: owner?.verified ?? false,
    fixedTeams: activity.fijos,
    onlineBookings: activity.onlineBookings,
    missing,
  }
}
