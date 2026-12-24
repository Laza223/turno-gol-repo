'use server'

import { revalidatePath } from 'next/cache'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { and, eq } from 'drizzle-orm'
import { z } from 'zod'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import { formatArs } from '@/lib/format'
import { formatArtDate } from '@/shared/time/art-date'
import { staffUsers, tenantStaffMembers } from '@/shared/db/schema'
import { uuid } from '@/shared/validation/primitives'
import { revalidatePublicListings } from '@/shared/cache/public-listings'
import { requireSystemAdminAction } from '@/modules/auth/system-admin.guards'
import { generateTempPassword } from '@/modules/auth/password'
import {
  buildImpersonationCookie,
  IMPERSONATION_COOKIE_NAME,
  IMPERSONATION_TTL_MS,
} from '@/shared/security/impersonation-cookie'
import { getImpersonationSession } from '@/modules/auth/impersonation.server'
import { getFirstActiveAdminStaffUserId } from '@/modules/staff/staff.service'
import { withTenantContext } from '@/shared/db/client'
import { insertAuditLog } from '@/shared/db/audit'
import { getBillingGateway } from '@/modules/billing/billing.gateway'
import {
  DowngradeBlockedError,
  InvalidTransitionError,
  PlanNotFoundError,
  PlusFlagPendingError,
  PlusNotAllowedError,
  PlusQuoteNotPendingError,
  SubscriptionNotFoundError,
} from '@/modules/billing/billing.errors'
import { CourtCountQuoteRequiredError, InvalidPlusPriceError } from '@/modules/billing/pricing'
import { disablePlus, enablePlus } from '@/modules/billing/plus.service'
import {
  cancelSubscriptionInputSchema,
  changeBilledCourtsInputSchema,
  confirmNameMatches,
  extendTrialInputSchema,
  forceStatusInputSchema,
  isDestructiveTargetStatus,
  reactivateInputSchema,
  updateSettingsInputSchema,
} from '@/modules/super-admin/support.schema'
import {
  applyCurrentCatalogPrice,
  cancelSubscriptionForSupport,
  changeBilledCourtsForSupport,
  extendTrial,
  forceTenantStatus,
  PlanAlreadyAssignedError,
  reactivateTenant,
  saveLargeComplexQuote,
  TenantNotFoundError,
  TrialNotActiveError,
  updateTenantMarketplaceVisibility,
  updateTenantSettingsForSupport,
} from '@/modules/super-admin/support.service'
import { getTenantSummary } from '@/modules/super-admin/tenants.service'
import { assignReferrer, ensureReferralCode } from '@/modules/referrals/referral.service'
import { absoluteUrl } from '@/lib/seo/metadata'
import type { ActionResult } from '@/shared/types/action-result'

/**
 * Server Actions de soporte del detalle de tenant (panel SuperAdmin).
 *
 * Patrón por action (spec §5):
 *   1. requireSystemAdminAction() — guard + rate limit interno (contrato).
 *   2. zod parse del input.
 *   3. Confirmación tipo GitHub server-side para destructivas.
 *   4. Llamada al support.service (que emite el audit `support.*`).
 *   5. revalidatePath de lista y detalle.
 */

export type SupportActionResult =
  | { success: true; message?: string }
  | { success: false; error: string }

const CONFIRM_MISMATCH =
  'El nombre ingresado no coincide con el nombre exacto del complejo. No se ejecutó la acción.'

function revalidateTenantPaths(tenantId: string): void {
  revalidatePath('/super-admin/tenants')
  revalidatePath(`/super-admin/tenants/${tenantId}`)
}

function mapKnownError(err: unknown): SupportActionResult {
  if (err instanceof CourtCountQuoteRequiredError) return { success: false, error: err.message }
  if (err instanceof InvalidTransitionError) {
    return {
      success: false,
      error: `Transición inválida según el ciclo de vida: de '${err.from}' a '${err.to}'. Puede deberse a una ventana temporal del FSM (dunning/retención) todavía no cumplida.`,
    }
  }
  if (err instanceof SubscriptionNotFoundError) {
    return { success: false, error: 'El complejo no tiene suscripción registrada.' }
  }
  if (err instanceof PlanNotFoundError) {
    return { success: false, error: 'Plan destino inexistente o inactivo.' }
  }
  if (err instanceof DowngradeBlockedError) {
    return {
      success: false,
      error: `El complejo tiene ${err.currentCourtCount} canchas online: no se puede facturar por ${err.targetBilledCourts}. Desactivá canchas antes de bajar la cuota.`,
    }
  }
  if (err instanceof TenantNotFoundError) {
    return { success: false, error: 'Complejo no encontrado.' }
  }
  if (err instanceof TrialNotActiveError) {
    return {
      success: false,
      error: `Solo se puede extender la prueba de un complejo en 'trialing' o 'trial_expired' (actual: '${err.status}').`,
    }
  }
  if (err instanceof PlanAlreadyAssignedError) {
    return { success: false, error: 'El complejo ya tiene asignado ese plan.' }
  }
  if (
    err instanceof PlusNotAllowedError ||
    err instanceof PlusFlagPendingError ||
    err instanceof PlusQuoteNotPendingError
  ) {
    return { success: false, error: err.message }
  }
  if (err instanceof InvalidPlusPriceError) {
    return {
      success: false,
      error:
        'El precio especial de Plus tiene que ser mayor a cero. Para usar la lista, dejalo vacío.',
    }
  }
  throw err
}

// ─── Forzar transición de estado ─────────────────────────────────────────────

export async function forceTenantStatusAction(input: unknown): Promise<SupportActionResult> {
  const auth = await requireSystemAdminAction()
  if (!auth.ok) return { success: false, error: auth.error }

  const parsed = forceStatusInputSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos.' }
  }
  const { tenantId, targetStatus, confirmName } = parsed.data

  const summary = await getTenantSummary(tenantId)
  if (!summary) return { success: false, error: 'Complejo no encontrado.' }

  // Destructivas (blocked / deleted): confirmación escribiendo el nombre exacto.
  if (isDestructiveTargetStatus(targetStatus)) {
    if (!confirmName || !confirmNameMatches(summary.name, confirmName)) {
      return { success: false, error: CONFIRM_MISMATCH }
    }
  }

  try {
    const result = await forceTenantStatus(tenantId, targetStatus, auth.admin.id)
    revalidateTenantPaths(tenantId)
    return {
      success: true,
      message: `Estado forzado: '${result.from}' → '${result.to}'.`,
    }
  } catch (err) {
    return mapKnownError(err)
  }
}

// ─── Reactivar ───────────────────────────────────────────────────────────────

export async function reactivateTenantAction(input: unknown): Promise<SupportActionResult> {
  const auth = await requireSystemAdminAction()
  if (!auth.ok) return { success: false, error: auth.error }

  const parsed = reactivateInputSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: 'Datos inválidos.' }

  try {
    const result = await reactivateTenant(parsed.data.tenantId, auth.admin.id)
    revalidateTenantPaths(parsed.data.tenantId)
    return { success: true, message: `Complejo reactivado (estaba '${result.from}').` }
  } catch (err) {
    return mapKnownError(err)
  }
}

// ─── Extender trial ──────────────────────────────────────────────────────────

export async function extendTrialAction(input: unknown): Promise<SupportActionResult> {
  const auth = await requireSystemAdminAction()
  if (!auth.ok) return { success: false, error: auth.error }

  const parsed = extendTrialInputSchema.safeParse(input)
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? 'Datos inválidos: días entre 1 y 90.',
    }
  }

  try {
    const result = await extendTrial(parsed.data.tenantId, parsed.data.days, auth.admin.id)
    revalidateTenantPaths(parsed.data.tenantId)
    return {
      success: true,
      message: `Trial extendido ${parsed.data.days} días (vence ${result.trialEndsAt.toISOString().slice(0, 10)}).`,
    }
  } catch (err) {
    return mapKnownError(err)
  }
}

// ─── Corregir canchas facturadas, sin cobro ──────────────────────────────────

export async function changeBilledCourtsAction(input: unknown): Promise<SupportActionResult> {
  const auth = await requireSystemAdminAction()
  if (!auth.ok) return { success: false, error: auth.error }

  const parsed = changeBilledCourtsInputSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: 'Datos inválidos.' }

  try {
    await changeBilledCourtsForSupport(
      parsed.data.tenantId,
      parsed.data.billedCourts,
      auth.admin.id,
      getBillingGateway(),
    )
    revalidateTenantPaths(parsed.data.tenantId)
    return { success: true, message: 'Canchas facturadas corregidas, sin cobro.' }
  } catch (err) {
    return mapKnownError(err)
  }
}

export async function applyCurrentCatalogPriceAction(input: unknown): Promise<SupportActionResult> {
  const auth = await requireSystemAdminAction()
  if (!auth.ok) return { success: false, error: auth.error }
  const parsed = z
    .object({ tenantId: uuid, amountCents: z.number().int().positive() })
    .safeParse(input)
  if (!parsed.success) return { success: false, error: 'Datos de cuota inválidos.' }

  try {
    const { tenantId, amountCents } = parsed.data
    const error = await applyCurrentCatalogPrice(
      tenantId,
      auth.admin.id,
      amountCents,
      getBillingGateway(),
    )
    if (error) return { success: false, error }
    revalidateTenantPaths(tenantId)
    return { success: true, message: 'Tarifa de lista aplicada a los próximos cobros.' }
  } catch (err) {
    return mapKnownError(err)
  }
}

export async function saveLargeComplexQuoteAction(input: unknown): Promise<SupportActionResult> {
  const auth = await requireSystemAdminAction()
  if (!auth.ok) return { success: false, error: auth.error }
  const parsed = z
    .object({
      tenantId: uuid,
      monthlyCents: z
        .number()
        .int()
        .positive()
        .max(Math.floor(2_147_483_647 / 12)),
    })
    .safeParse(input)
  if (!parsed.success) return { success: false, error: 'Ingresá un importe mensual válido.' }

  try {
    const { tenantId, monthlyCents } = parsed.data
    const error = await saveLargeComplexQuote(tenantId, monthlyCents, auth.admin.id)
    if (error) return { success: false, error }
    revalidateTenantPaths(tenantId)
    return { success: true, message: 'Cotización guardada para el checkout del dueño.' }
  } catch (err) {
    return mapKnownError(err)
  }
}

// ─── Cancelar suscripción (destructiva) ──────────────────────────────────────

export async function cancelSubscriptionAction(input: unknown): Promise<SupportActionResult> {
  const auth = await requireSystemAdminAction()
  if (!auth.ok) return { success: false, error: auth.error }

  const parsed = cancelSubscriptionInputSchema.safeParse(input)
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? 'Datos inválidos: motivo de 3 a 500 caracteres.',
    }
  }
  const { tenantId, reason, confirmName } = parsed.data

  const summary = await getTenantSummary(tenantId)
  if (!summary) return { success: false, error: 'Complejo no encontrado.' }
  if (!confirmNameMatches(summary.name, confirmName)) {
    return { success: false, error: CONFIRM_MISMATCH }
  }

  try {
    const result = await cancelSubscriptionForSupport(
      tenantId,
      reason,
      auth.admin.id,
      getBillingGateway(),
    )
    revalidateTenantPaths(tenantId)
    return {
      success: true,
      message: `Suscripción cancelada. Acceso hasta ${result.accessUntil.toISOString().slice(0, 10)}.`,
    }
  } catch (err) {
    return mapKnownError(err)
  }
}

// ─── Editar settings whitelisteados ──────────────────────────────────────────

export async function updateTenantSettingsAction(input: unknown): Promise<SupportActionResult> {
  const auth = await requireSystemAdminAction()
  if (!auth.ok) return { success: false, error: auth.error }

  const parsed = updateSettingsInputSchema.safeParse(input)
  if (!parsed.success) {
    return {
      success: false,
      error:
        parsed.error.issues[0]?.message ??
        'Datos inválidos: solo campos whitelisteados de settings.',
    }
  }

  try {
    await updateTenantSettingsForSupport(parsed.data.tenantId, parsed.data.patch, auth.admin.id)
    revalidateTenantPaths(parsed.data.tenantId)
    return { success: true, message: 'Settings actualizados.' }
  } catch (err) {
    return mapKnownError(err)
  }
}

// ─── Reset de contraseña de staff (spec §7) ──────────────────────────────────

const resetStaffPasswordInputSchema = z.object({
  tenantId: uuid,
  email: z.string().trim().toLowerCase().pipe(z.email()),
})

type AuthUserLite = { id: string; email?: string; app_metadata?: Record<string, unknown> }

/**
 * supabase-js no expone lookup por email: paginamos listUsers de forma acotada
 * (mismo patrón que staff/actions.ts). null si no se ubica.
 */
async function findAuthUserByEmail(
  adminClient: SupabaseClient,
  email: string,
): Promise<AuthUserLite | null> {
  const PER_PAGE = 1000
  const MAX_PAGES = 10
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { data, error } = await adminClient.auth.admin.listUsers({ page, perPage: PER_PAGE })
    const users = data?.users ?? []
    if (error || users.length === 0) return null
    const found = users.find((u) => u.email?.toLowerCase() === email)
    if (found) return found as AuthUserLite
    if (users.length < PER_PAGE) return null
  }
  return null
}

/**
 * Reset de contraseña de un staff (soporte telefónico). Genera una contraseña
 * temporal + `force_password_change=true`: el titular entra con la temporal y el
 * layout admin lo obliga a cambiarla. Solo aplica a staff (el jugador sigue
 * passwordless). El email debe ser un miembro ACTIVO de este complejo: acota el
 * alcance del panel per-tenant. Audita `support.user.password_reset`.
 */
export async function resetStaffPasswordAction(input: unknown): Promise<SupportActionResult> {
  const auth = await requireSystemAdminAction()
  if (!auth.ok) return { success: false, error: auth.error }

  const parsed = resetStaffPasswordInputSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos.' }
  }
  const { tenantId, email } = parsed.data

  const summary = await getTenantSummary(tenantId)
  if (!summary) return { success: false, error: 'Complejo no encontrado.' }

  const staffRow = await withTenantContext(tenantId, (tx) =>
    tx
      .select({ staffUserId: staffUsers.id })
      .from(tenantStaffMembers)
      .innerJoin(staffUsers, eq(staffUsers.id, tenantStaffMembers.staffUserId))
      .where(
        and(
          eq(tenantStaffMembers.tenantId, tenantId),
          eq(tenantStaffMembers.isActive, true),
          eq(staffUsers.email, email),
        ),
      )
      .limit(1)
      .then((r) => r[0] ?? null),
  )
  if (!staffRow) {
    return { success: false, error: 'Ese email no es un miembro activo del complejo.' }
  }

  const adminClient = createAdminClient()
  const authUser = await findAuthUserByEmail(adminClient, email)
  if (!authUser) {
    return { success: false, error: 'No se encontró la cuenta de acceso para ese email.' }
  }

  const temp = generateTempPassword()
  const meta = authUser.app_metadata ?? {}
  const { error } = await adminClient.auth.admin.updateUserById(authUser.id, {
    password: temp,
    app_metadata: { ...meta, force_password_change: true },
  })
  if (error) {
    return { success: false, error: 'No se pudo resetear la contraseña. Probá de nuevo.' }
  }

  try {
    await withTenantContext(tenantId, (tx) =>
      insertAuditLog(tx, {
        tenantId,
        actorId: auth.admin.id,
        actorType: 'system',
        action: 'support.user.password_reset',
        resourceType: 'staff_user',
        resourceId: staffRow.staffUserId,
        metadata: { staff_email: email, system_admin_email: auth.admin.email },
      }),
    )
  } catch (err) {
    return mapKnownError(err)
  }

  revalidateTenantPaths(tenantId)
  return {
    success: true,
    message: `Contraseña temporal: ${temp} — dictásela al titular. Deberá cambiarla al entrar.`,
  }
}

export async function updateTenantMarketplaceVisibilityAction(
  tenantId: string,
  visible: boolean,
): Promise<SupportActionResult> {
  const auth = await requireSystemAdminAction()
  if (!auth.ok) return { success: false, error: auth.error }

  const parsed = uuid.safeParse(tenantId)
  if (!parsed.success) return { success: false, error: 'Tenant inválido.' }

  let slug: string
  try {
    ;({ slug } = await updateTenantMarketplaceVisibility(parsed.data, visible, auth.admin.id))
  } catch (err) {
    return mapKnownError(err)
  }

  revalidateTenantPaths(parsed.data)
  // Lo público está cacheado: sin esto un complejo recién oculto seguía listado (y su ficha
  // indexable) unos minutos, y en el sitemap hasta una hora.
  revalidatePublicListings()
  revalidatePath('/sitemap.xml')
  revalidatePath(`/${slug}`)
  revalidatePath(`/${slug}/torneos`)
  return {
    success: true,
    message: visible
      ? 'El complejo volvió a mostrarse en el buscador.'
      : 'El complejo quedó oculto del buscador.',
  }
}

/**
 * Interruptor de TurnoGol Plus. Los montos NO vienen del cliente salvo el
 * precio especial por mes, que se valida acá (entero > 0, P10; `null` = la
 * lista, que sigue a la lista cuando cambia); el resto lo recalcula el service.
 * El `max` es el techo de un `integer` de Postgres: sin él un número grande
 * reventaba como error de DB.
 */
const setPlusInputSchema = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('enable'),
    priceCents: z.number().int().positive().max(2_147_483_647).nullable(),
  }),
  z.object({ op: z.literal('disable'), mode: z.enum(['end_of_period', 'immediate']) }),
])
export type SetPlusInput = z.infer<typeof setPlusInputSchema>

/** DD/MM en ART (el día ART, no el UTC). */
function formatShortDate(d: Date): string {
  return formatArtDate(d).slice(0, 5)
}

export async function setTenantPlusAction(
  tenantId: string,
  input: SetPlusInput,
): Promise<SupportActionResult> {
  const auth = await requireSystemAdminAction()
  if (!auth.ok) return { success: false, error: auth.error }

  const parsed = uuid.safeParse(tenantId)
  if (!parsed.success) return { success: false, error: 'Tenant inválido.' }
  const data = setPlusInputSchema.safeParse(input)
  if (!data.success) {
    return {
      success: false,
      error: 'El precio por mes tiene que ser un número mayor a cero, o vacío para la lista.',
    }
  }

  // Mismo gateway que `changeBilledCourtsAction`: la cuenta MASTER (y su modo mock).
  const actor = { type: 'system', id: auth.admin.id } as const
  let message: string
  try {
    const now = new Date()
    if (data.data.op === 'enable') {
      const price = data.data.priceCents
      const result = await enablePlus(
        parsed.data,
        { priceCents: price },
        actor,
        getBillingGateway(),
        now,
      )
      if (result.kind === 'quote_pending') {
        message = `Se cotizaron ${result.months} ${result.months === 1 ? 'mes' : 'meses'} (${formatArs(result.amountCents)}): el dueño ve el botón para pagarlos en Facturación.`
      } else if (result.kind === 'unchanged') {
        // `unchanged` también sale cuando ya hay una cotización vigente con ese
        // precio: Plus NO está prendido, está esperando el pago.
        message = 'No cambió nada: Plus ya estaba así (prendido, o esperando el pago del dueño).'
      } else {
        message =
          price === null
            ? 'Asistente activado a precio de lista. Revisá el próximo importe en Suscripción.'
            : `Plus prendido: el próximo débito suma ${formatArs(price)} por mes.`
      }
    } else {
      const result = await disablePlus(
        parsed.data,
        { mode: data.data.mode },
        actor,
        getBillingGateway(),
        now,
      )
      if (result.kind === 'scheduled') {
        message = `Baja agendada: el bot sigue hasta el ${formatShortDate(result.accessUntil)} y el próximo débito ya no lo incluye.`
      } else if (result.kind === 'turned_off') {
        message = 'Plus apagado: el bot deja de contestar en este complejo. No se devolvió nada.'
      } else if (result.kind === 'quote_cleared') {
        message = 'Se canceló la cotización pendiente.'
      } else {
        message = 'No había nada que apagar.'
      }
    }
  } catch (err) {
    return mapKnownError(err)
  }

  revalidateTenantPaths(parsed.data)
  return { success: true, message }
}

// ─── Link de referidos (B1) ───────────────────────────────────────────────────

export type GenerateReferralLinkResult = ActionResult<{ url: string }>

/**
 * "Link de referidos": genera (o devuelve, si ya existía) el código de
 * referido del complejo y arma la URL absoluta de su landing pública
 * (`/r/<CODE>`). `ensureReferralCode` es idempotente — nunca pisa un código
 * ya emitido. Audita `support.tenant.referral_code_generated`.
 */
export async function generateReferralLinkAction(
  tenantId: string,
): Promise<GenerateReferralLinkResult> {
  const auth = await requireSystemAdminAction()
  if (!auth.ok) return { success: false, error: auth.error }

  const parsed = uuid.safeParse(tenantId)
  if (!parsed.success) return { success: false, error: 'Tenant inválido.' }
  const id = parsed.data

  const summary = await getTenantSummary(id)
  if (!summary) return { success: false, error: 'Complejo no encontrado.' }

  try {
    const code = await ensureReferralCode(id)
    await withTenantContext(id, (tx) =>
      insertAuditLog(tx, {
        tenantId: id,
        actorId: auth.admin.id,
        actorType: 'system',
        action: 'support.tenant.referral_code_generated',
        resourceType: 'tenant',
        resourceId: id,
        metadata: { referral_code: code },
      }),
    )
    revalidateTenantPaths(id)
    return { success: true, url: absoluteUrl(`/r/${code}`) }
  } catch {
    return { success: false, error: 'No se pudo generar el link de referidos. Probá de nuevo.' }
  }
}

// ─── Asignar referidor (B2) ───────────────────────────────────────────────────

const assignReferrerInputSchema = z.object({
  tenantId: uuid,
  code: z.string().trim().min(1, 'Ingresá un código o un link.'),
})

export type AssignReferrerResult = ActionResult<{ referrerName: string }>

const ASSIGN_REFERRER_ERRORS: Record<'invalid_code' | 'self' | 'not_eligible', string> = {
  invalid_code: 'Ese código o link no es válido, o no pertenece a ningún complejo.',
  self: 'Un complejo no puede ser su propio referidor.',
  not_eligible: 'No se pudo asignar: el complejo ya tiene referidor o ya tiene un premio en curso.',
}

/**
 * "Asignar referidor": para el complejo que llegó por WhatsApp, sin pasar por
 * `/r/<CODE>`. Delgada a propósito — toda la regla de negocio (incluido el
 * UPDATE condicional que evita la carrera entre validar y escribir) vive en
 * `assignReferrer` del módulo. Audita `support.tenant.referrer_assigned`.
 */
export async function assignReferrerAction(input: unknown): Promise<AssignReferrerResult> {
  const auth = await requireSystemAdminAction()
  if (!auth.ok) return { success: false, error: auth.error }

  const parsed = assignReferrerInputSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos.' }
  }
  const { tenantId, code } = parsed.data

  const summary = await getTenantSummary(tenantId)
  if (!summary) return { success: false, error: 'Complejo no encontrado.' }

  const result = await assignReferrer(tenantId, code)
  if (!result.ok) {
    return { success: false, error: ASSIGN_REFERRER_ERRORS[result.reason] }
  }

  try {
    await withTenantContext(tenantId, (tx) =>
      insertAuditLog(tx, {
        tenantId,
        actorId: auth.admin.id,
        actorType: 'system',
        action: 'support.tenant.referrer_assigned',
        resourceType: 'tenant',
        resourceId: tenantId,
        metadata: { referral_code: code, system_admin_email: auth.admin.email },
      }),
    )
  } catch (err) {
    // mapKnownError devuelve `SupportActionResult` (su rama success trae
    // `message?`, no `referrerName`) — en la práctica nunca vuelve con
    // `success:true` acá (o mapea a un error conocido, o tira), pero el tipo
    // exige el fallback para que compile sin volver a acoplar los dos shapes.
    const mapped = mapKnownError(err)
    return mapped.success ? { success: false, error: 'No se pudo completar la acción.' } : mapped
  }

  revalidateTenantPaths(tenantId)
  return { success: true, referrerName: result.referrerName }
}

// ─── Impersonación (spec §6) ─────────────────────────────────────────────────

/**
 * "Entrar como este complejo": emite la cookie firmada `tg_sa_impersonate` y
 * redirige al panel del admin (/dashboard). El JWT real NO se toca — el bypass
 * vive en los guards del admin, que leen esta cookie. Audita
 * `support.impersonation.started` con actor_type='system'.
 */
export async function startImpersonationAction(tenantId: string): Promise<SupportActionResult> {
  const auth = await requireSystemAdminAction()
  if (!auth.ok) return { success: false, error: auth.error }

  const parsed = uuid.safeParse(tenantId)
  if (!parsed.success) return { success: false, error: 'Tenant inválido.' }
  const id = parsed.data

  const summary = await getTenantSummary(id)
  if (!summary) return { success: false, error: 'Complejo no encontrado.' }

  // Pre-check: el tenant debe tener un admin activo para delegar los FKs a
  // staff_users.id durante la impersonación. Falla limpio acá antes de emitir
  // la cookie (si no, /dashboard tiraría NoActiveAdminToProxyError al renderizar).
  const proxyAdmin = await getFirstActiveAdminStaffUserId(id)
  if (!proxyAdmin) {
    return {
      success: false,
      error: 'El complejo no tiene un administrador activo: no se puede impersonar.',
    }
  }

  try {
    await withTenantContext(id, (tx) =>
      insertAuditLog(tx, {
        tenantId: id,
        actorId: auth.admin.id,
        actorType: 'system',
        action: 'support.impersonation.started',
        resourceType: 'tenant',
        resourceId: id,
        metadata: {
          impersonated_tenant_id: id,
          system_admin_email: auth.admin.email,
        },
      }),
    )
  } catch (err) {
    return mapKnownError(err)
  }

  const cookieValue = buildImpersonationCookie({ tenantId: id, systemAdminId: auth.admin.id })
  // A una variable y no `(await cookies()).set(...)` inline: el repo usa
  // `semi: false`, y una línea que arranca con `(` se pega a la anterior por ASI
  // — quedaría `buildImpersonationCookie({...})(await cookies())`.
  const cookieStore = await cookies()
  cookieStore.set({
    name: IMPERSONATION_COOKIE_NAME,
    value: cookieValue,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: Math.floor(IMPERSONATION_TTL_MS / 1000),
    path: '/',
  })

  // redirect() lanza NEXT_REDIRECT — debe quedar fuera del try.
  redirect('/dashboard')
}

/**
 * "Salir de impersonación": audita `support.impersonation.ended` (con la cookie
 * todavía presente, para que el forzado de actor también la etiquete), borra la
 * cookie y devuelve al detalle del tenant. No requiere requireSystemAdminAction:
 * getImpersonationSession ya exige que el usuario sea el system_admin emisor.
 *
 * Retorna void (siempre redirige): así se puede usar directo como `action` de un
 * <form> en el banner, cuyo tipo exige `() => void | Promise<void>`.
 */
export async function stopImpersonationAction(): Promise<void> {
  const session = await getImpersonationSession()

  if (session) {
    try {
      await withTenantContext(session.tenantId, (tx) =>
        insertAuditLog(tx, {
          tenantId: session.tenantId,
          actorId: session.systemAdminId,
          actorType: 'system',
          action: 'support.impersonation.ended',
          resourceType: 'tenant',
          resourceId: session.tenantId,
          metadata: { impersonated_tenant_id: session.tenantId },
        }),
      )
    } catch {
      // Best-effort: un fallo de audit no debe atrapar al super admin dentro de
      // la sesión impersonada. La cookie se borra igual.
    }
  }

  const cookieStore = await cookies()
  cookieStore.delete(IMPERSONATION_COOKIE_NAME)
  redirect(session ? `/super-admin/tenants/${session.tenantId}` : '/super-admin')
}
