'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { captureException } from '@/lib/sentry'
import { appLink } from '@/modules/notifications/templates/app-link'
import { requireSystemAdminAction } from '@/modules/auth/system-admin.guards'
import { updateTenant } from '@/modules/tenants/tenant.service'
import { updateWizardIdentitySchema } from '@/modules/tenants/tenant.schema'
import { horariosSchema } from '@/modules/tenants/opening-hours.schema'
import type { TenantRow, TenantSettings } from '@/modules/tenants/tenant.types'
import {
  buildUniformWeek,
  createOnboardingCourts,
  saveOnboardingCourtCounts,
  saveOnboardingProfile,
  saveOnboardingSchedule,
  stepToStore,
} from '@/modules/onboarding/onboarding.service'
import {
  wizardCourtCountsSchema,
  wizardPricesSchema,
  wizardProfileSchema,
  wizardScheduleSchema,
} from '@/modules/onboarding/onboarding.schema'
import type { WizardActionResult } from '@/modules/onboarding/onboarding.types'
import {
  createDraftTenant,
  discardDraftTenant,
  getDraftTenant,
} from '@/modules/sales/draft.service'
import {
  issueHandoff,
  revokeHandoff,
  type IssueHandoffRejection,
} from '@/modules/sales/handoff.service'
import {
  SALES_BASE_PATH,
  draftPath,
  draftPathAfterStep,
  draftStepPath,
  handoffPath,
} from '@/modules/sales/draft-steps'
import type { ActionResult } from '@/shared/types/action-result'

/**
 * Modo venta: cargar un complejo como borrador (docs/decisions/2026-11-30-vendedores.md).
 * Solo super admin. Los pasos 2 a 5 reusan los servicios del alta por toques, que
 * reciben el `tenantId` explícito; el guard de acá reemplaza al de staff, que no
 * aplica (el borrador no tiene dueño ni equipo).
 *
 * El límite de pedidos lo pone `requireSystemAdminAction` (`superAdminAction`).
 */

const NOT_A_DRAFT = 'Este complejo ya no está en borrador.'

type DraftContext =
  | { ok: true; tenant: TenantRow; settings: TenantSettings; systemAdminId: string }
  | { ok: false; error: string }

async function loadDraft(id: string): Promise<DraftContext> {
  const auth = await requireSystemAdminAction()
  if (!auth.ok) return { ok: false, error: auth.error }
  const tenant = await getDraftTenant(id)
  if (!tenant) return { ok: false, error: NOT_A_DRAFT }
  return {
    ok: true,
    tenant,
    settings: tenant.settings as TenantSettings,
    systemAdminId: auth.admin.id,
  }
}

function firstIssue(error: z.ZodError, fallback = 'Datos inválidos'): string {
  return error.issues[0]?.message ?? fallback
}

function readIdentity(formData: FormData) {
  return updateWizardIdentitySchema.safeParse({
    name: formData.get('name'),
    address: formData.get('address'),
    city: formData.get('city'),
    province: formData.get('province'),
    latitude: formData.get('latitude') ?? '',
    longitude: formData.get('longitude') ?? '',
    locationIsApproximate: formData.get('locationIsApproximate') ?? undefined,
  })
}

function revalidateSales(): void {
  revalidatePath(SALES_BASE_PATH, 'layout')
}

/** Un error de base no se traga: va a Sentry y el paso muestra un mensaje que se entiende. */
async function saving(
  flow: string,
  fn: () => Promise<WizardActionResult>,
): Promise<WizardActionResult> {
  try {
    return await fn()
  } catch (err) {
    captureException(err, { tags: { flow } })
    return { success: false, error: 'No se pudo guardar. Probá de nuevo.' }
  }
}

/** Paso 1 sin borrador todavía: lo crea. */
export async function createDraftAction(
  _prev: WizardActionResult,
  formData: FormData,
): Promise<WizardActionResult> {
  const auth = await requireSystemAdminAction()
  if (!auth.ok) return { success: false, error: auth.error }

  const parsed = readIdentity(formData)
  if (!parsed.success) return { success: false, error: firstIssue(parsed.error) }

  try {
    const id = await createDraftTenant(parsed.data, { systemAdminId: auth.admin.id })
    revalidateSales()
    return { success: true, next: draftStepPath(id, 2) }
  } catch (err) {
    captureException(err, { tags: { flow: 'sales.draft.create' } })
    return { success: false, error: 'No se pudo crear el complejo. Probá de nuevo.' }
  }
}

/** Paso 1 en revisita: corrige nombre y dirección. El slug provisorio no cambia. */
export async function updateDraftIdentityAction(
  id: string,
  _prev: WizardActionResult,
  formData: FormData,
): Promise<WizardActionResult> {
  const draft = await loadDraft(id)
  if (!draft.ok) return { success: false, error: draft.error }

  const parsed = readIdentity(formData)
  if (!parsed.success) return { success: false, error: firstIssue(parsed.error) }

  return saving('sales.draft.identity', async () => {
    await updateTenant(id, parsed.data)
    revalidateSales()
    return { success: true, next: draftPathAfterStep(id, 1, draft.settings.onboarding_step ?? 1) }
  })
}

export async function saveDraftCourtsAction(
  id: string,
  input: unknown,
): Promise<WizardActionResult> {
  const draft = await loadDraft(id)
  if (!draft.ok) return { success: false, error: draft.error }

  const parsed = wizardCourtCountsSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: firstIssue(parsed.error) }

  return saving('sales.draft.courts', async () => {
    await saveOnboardingCourtCounts(id, parsed.data, stepToStore(draft.settings, 2))
    revalidateSales()
    return { success: true, next: draftPathAfterStep(id, 2, draft.settings.onboarding_step ?? 1) }
  })
}

/** Mismo horario los 7 días, validado con el schema canónico (como el alta). */
export async function saveDraftScheduleAction(
  id: string,
  input: unknown,
): Promise<WizardActionResult> {
  const draft = await loadDraft(id)
  if (!draft.ok) return { success: false, error: draft.error }

  const hours = wizardScheduleSchema.safeParse(input)
  if (!hours.success) return { success: false, error: firstIssue(hours.error) }
  const week = buildUniformWeek(hours.data.openHour, hours.data.closeHour)
  const parsed = horariosSchema.safeParse({
    ...week.openingHours,
    closesNextDay: week.closesNextDay,
  })
  if (!parsed.success)
    return { success: false, error: firstIssue(parsed.error, 'Horarios inválidos.') }

  const { closesNextDay, ...openingHours } = parsed.data
  return saving('sales.draft.schedule', async () => {
    await saveOnboardingSchedule(id, openingHours, closesNextDay, stepToStore(draft.settings, 3))
    revalidateSales()
    return { success: true, next: draftPathAfterStep(id, 3, draft.settings.onboarding_step ?? 1) }
  })
}

/** Precios: crea las canchas con sus reglas (misma lógica que el alta). */
export async function saveDraftPricesAction(
  id: string,
  input: unknown,
): Promise<WizardActionResult> {
  const draft = await loadDraft(id)
  if (!draft.ok) return { success: false, error: draft.error }

  const parsed = wizardPricesSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: firstIssue(parsed.error) }

  return saving('sales.draft.prices', async () => {
    const result = await createOnboardingCourts(
      draft.tenant,
      parsed.data,
      stepToStore(draft.settings, 4),
    )
    if (!result.success) return result
    revalidateSales()
    return { success: true, next: draftPathAfterStep(id, 4, draft.settings.onboarding_step ?? 1) }
  })
}

export async function saveDraftProfileAction(
  id: string,
  input: unknown,
): Promise<WizardActionResult> {
  const draft = await loadDraft(id)
  if (!draft.ok) return { success: false, error: draft.error }

  const parsed = wizardProfileSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: firstIssue(parsed.error) }

  return saving('sales.draft.profile', async () => {
    await saveOnboardingProfile(id, parsed.data, stepToStore(draft.settings, 5))
    revalidateSales()
    return { success: true, next: draftPathAfterStep(id, 5, draft.settings.onboarding_step ?? 1) }
  })
}

/** "Descartar": el borrador pasa a `deleted`. No se deshace desde acá. */
export async function discardDraftAction(id: string): Promise<ActionResult> {
  const draft = await loadDraft(id)
  if (!draft.ok) return { success: false, error: draft.error }

  const done = await discardDraftTenant(id, { systemAdminId: draft.systemAdminId })
  if (!done) return { success: false, error: NOT_A_DRAFT }
  // Solo la lista: revalidar la ficha la mostraría en 404 un instante, antes de
  // que el botón navegue a la lista.
  revalidatePath(SALES_BASE_PATH)
  return { success: true }
}

const ownerEmailSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email({ message: 'Escribí un mail válido.' })),
})

const ISSUE_REJECTION: Record<IssueHandoffRejection, string> = {
  not_draft: NOT_A_DRAFT,
  incomplete: 'Terminá de cargar el complejo antes de entregarlo.',
  player_account: 'Ese mail ya es de un jugador de TurnoGol. Pedile otro mail al dueño.',
  staff_account: 'Ese mail ya tiene un complejo en TurnoGol. Pedile otro mail al dueño.',
}

export type IssueHandoffState =
  | { status: 'idle' }
  | { status: 'error'; message: string }
  | { status: 'issued'; link: string; ownerEmail: string; expiresAt: string }

/**
 * "Entregar al dueño": emite el link de un solo uso. El link se muestra UNA vez (en la
 * base queda solo su huella); si se pierde, se emite otro y el anterior deja de valer.
 */
export async function issueHandoffAction(
  id: string,
  _prev: IssueHandoffState,
  formData: FormData,
): Promise<IssueHandoffState> {
  const draft = await loadDraft(id)
  if (!draft.ok) return { status: 'error', message: draft.error }
  const parsed = ownerEmailSchema.safeParse({ email: formData.get('email') })
  if (!parsed.success) return { status: 'error', message: firstIssue(parsed.error) }

  try {
    const result = await issueHandoff(id, parsed.data.email, {
      systemAdminId: draft.systemAdminId,
    })
    if (!result.ok) return { status: 'error', message: ISSUE_REJECTION[result.reason] }
    revalidatePath(draftPath(id))
    return {
      status: 'issued',
      link: appLink(handoffPath(result.token)),
      ownerEmail: parsed.data.email,
      expiresAt: result.expiresAt.toISOString(),
    }
  } catch (err) {
    captureException(err, { tags: { flow: 'sales.handoff.issue' }, extra: { tenantId: id } })
    return { status: 'error', message: 'No se pudo armar el link. Probá de nuevo.' }
  }
}

/** Cancela el link abierto: el dueño ya no puede usarlo. */
export async function revokeHandoffAction(id: string): Promise<ActionResult> {
  const draft = await loadDraft(id)
  if (!draft.ok) return { success: false, error: draft.error }
  try {
    const revoked = await revokeHandoff(id, { systemAdminId: draft.systemAdminId })
    if (!revoked) return { success: false, error: 'Ese link ya no estaba activo.' }
    revalidatePath(draftPath(id))
    return { success: true }
  } catch (err) {
    captureException(err, { tags: { flow: 'sales.handoff.revoke' }, extra: { tenantId: id } })
    return { success: false, error: 'No se pudo cancelar el link. Probá de nuevo.' }
  }
}
