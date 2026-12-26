import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { captureException } from '@/lib/sentry'
import { appLink } from '@/modules/notifications/templates/app-link'
import { updateTenant, updateTenantSettings } from '@/modules/tenants/tenant.service'
import { updateWizardIdentitySchema } from '@/modules/tenants/tenant.schema'
import { horariosSchema } from '@/modules/tenants/opening-hours.schema'
import type { TenantRow, TenantSettings } from '@/modules/tenants/tenant.types'
import {
  buildUniformWeek,
  createOnboardingCourts,
  saveOnboardingCourtCounts,
  saveOnboardingProfile,
  saveOnboardingSchedule,
  savePendingSetup,
  stepToStore,
} from '@/modules/onboarding/onboarding.service'
import {
  wizardCourtCountsSchema,
  wizardPendingSetupSchema,
  wizardPricesSchema,
  wizardProfileSchema,
  wizardScheduleSchema,
} from '@/modules/onboarding/onboarding.schema'
import type { WizardActionResult } from '@/modules/onboarding/onboarding.types'
import {
  DraftLimitReachedError,
  createDraftTenant,
  discardDraftTenant,
  getDraftTenant,
} from '@/modules/sales/draft.service'
import {
  issueHandoff,
  revokeHandoff,
  type IssueHandoffRejection,
} from '@/modules/sales/handoff.service'
import { handoffPath, type SalesPaths } from '@/modules/sales/draft-steps'
import type { SalesActor } from '@/modules/sales/sales-actor'
import type { ActionResult } from '@/shared/types/action-result'

/**
 * Las acciones de la carga de un borrador, compartidas por los dos árboles que la
 * usan: `/super-admin/venta` (super admin, ve todos) y `/vendedor` (cada vendedor,
 * solo los suyos). Cada `actions.ts` ('use server') es una capa fina que le pasa su
 * `SalesGate`: el guard que autoriza y las rutas de su árbol.
 *
 * Los pasos 2 a 5 reusan los servicios del alta por toques, que reciben el
 * `tenantId` explícito. Quién puede tocar qué borrador lo decide `getDraftTenant`
 * con el actor: el borrador de otro vendedor es "ya no está en borrador".
 */

export type SalesGate = {
  authorize: () => Promise<{ ok: true; actor: SalesActor } | { ok: false; error: string }>
  paths: SalesPaths
}

const NOT_A_DRAFT = 'Este complejo ya no está en borrador.'

/** Los errores que no son culpa de los datos: quien no es una persona necesita distinguirlos. */
export const DRAFT_ERRORS = {
  notDraft: NOT_A_DRAFT,
  saveFailed: 'No se pudo guardar. Probá de nuevo.',
  linkFailed: 'No se pudo armar el link. Probá de nuevo.',
} as const

type DraftContext =
  | { ok: true; tenant: TenantRow; settings: TenantSettings; actor: SalesActor }
  | { ok: false; error: string }

async function loadDraft(gate: SalesGate, id: string): Promise<DraftContext> {
  const auth = await gate.authorize()
  if (!auth.ok) return { ok: false, error: auth.error }
  const tenant = await getDraftTenant(id, auth.actor)
  if (!tenant) return { ok: false, error: NOT_A_DRAFT }
  return { ok: true, tenant, settings: tenant.settings as TenantSettings, actor: auth.actor }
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

function revalidateSales(gate: SalesGate): void {
  revalidatePath(gate.paths.base, 'layout')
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
    return { success: false, error: DRAFT_ERRORS.saveFailed }
  }
}

/** Paso 1 sin borrador todavía: lo crea (y, si es de un vendedor, queda a su nombre). */
export async function createDraft(
  gate: SalesGate,
  formData: FormData,
): Promise<WizardActionResult> {
  const auth = await gate.authorize()
  if (!auth.ok) return { success: false, error: auth.error }

  const parsed = readIdentity(formData)
  if (!parsed.success) return { success: false, error: firstIssue(parsed.error) }

  try {
    const id = await createDraftTenant(parsed.data, auth.actor)
    revalidateSales(gate)
    return { success: true, next: gate.paths.step(id, 2) }
  } catch (err) {
    if (err instanceof DraftLimitReachedError) {
      return {
        success: false,
        error: 'Tenés demasiados complejos sin entregar. Entregá o descartá alguno primero.',
      }
    }
    captureException(err, { tags: { flow: 'sales.draft.create' } })
    return { success: false, error: 'No se pudo crear el complejo. Probá de nuevo.' }
  }
}

/** Paso 1 en revisita: corrige nombre y dirección. El slug provisorio no cambia. */
export async function updateDraftIdentity(
  gate: SalesGate,
  id: string,
  formData: FormData,
): Promise<WizardActionResult> {
  const draft = await loadDraft(gate, id)
  if (!draft.ok) return { success: false, error: draft.error }

  const parsed = readIdentity(formData)
  if (!parsed.success) return { success: false, error: firstIssue(parsed.error) }

  return saving('sales.draft.identity', async () => {
    await updateTenant(id, parsed.data)
    revalidateSales(gate)
    return { success: true, next: gate.paths.afterStep(id, 1, draft.settings.onboarding_step ?? 1) }
  })
}

export async function saveDraftCourts(
  gate: SalesGate,
  id: string,
  input: unknown,
): Promise<WizardActionResult> {
  const draft = await loadDraft(gate, id)
  if (!draft.ok) return { success: false, error: draft.error }

  const parsed = wizardCourtCountsSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: firstIssue(parsed.error) }

  return saving('sales.draft.courts', async () => {
    await saveOnboardingCourtCounts(id, parsed.data, stepToStore(draft.settings, 2))
    revalidateSales(gate)
    return { success: true, next: gate.paths.afterStep(id, 2, draft.settings.onboarding_step ?? 1) }
  })
}

/** Mismo horario los 7 días, validado con el schema canónico (como el alta). */
export async function saveDraftSchedule(
  gate: SalesGate,
  id: string,
  input: unknown,
): Promise<WizardActionResult> {
  const draft = await loadDraft(gate, id)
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
    const step = stepToStore(draft.settings, 3)
    const pending = draft.settings.pending_setup
    if (pending) {
      // Nació sin horario o sin precio: este horario reemplaza al que había dicho el dueño. Va antes
      // de abrir los días: si se corta en el medio, el borrador ya no se puede entregar.
      const rest = pending.filter((x) => x !== 'hours')
      await updateTenantSettings(id, {
        onboarding_draft_hours: undefined,
        pending_setup: rest.length > 0 ? rest : undefined,
        onboarding_step: step,
      })
    }
    await saveOnboardingSchedule(id, openingHours, closesNextDay, step)
    revalidateSales(gate)
    return { success: true, next: gate.paths.afterStep(id, 3, draft.settings.onboarding_step ?? 1) }
  })
}

/** Precios: crea las canchas con sus reglas (misma lógica que el alta). */
export async function saveDraftPrices(
  gate: SalesGate,
  id: string,
  input: unknown,
): Promise<WizardActionResult> {
  const draft = await loadDraft(gate, id)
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
    revalidateSales(gate)
    return { success: true, next: gate.paths.afterStep(id, 4, draft.settings.onboarding_step ?? 1) }
  })
}

/** Horarios y precios cuando falta alguno: queda anotado y lo completa el dueño en su panel. */
export async function saveDraftPendingSetup(
  gate: SalesGate,
  id: string,
  input: unknown,
): Promise<WizardActionResult> {
  const draft = await loadDraft(gate, id)
  if (!draft.ok) return { success: false, error: draft.error }

  const parsed = wizardPendingSetupSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: firstIssue(parsed.error) }

  return saving('sales.draft.pending_setup', async () => {
    await savePendingSetup(draft.tenant, parsed.data, stepToStore(draft.settings, 4))
    revalidateSales(gate)
    return { success: true, next: gate.paths.afterStep(id, 4, draft.settings.onboarding_step ?? 1) }
  })
}

export async function saveDraftProfile(
  gate: SalesGate,
  id: string,
  input: unknown,
): Promise<WizardActionResult> {
  const draft = await loadDraft(gate, id)
  if (!draft.ok) return { success: false, error: draft.error }
  // Sin pasar por Precios, el complejo quedaría completo con días abiertos y canchas sin tarifa.
  if ((draft.settings.onboarding_step ?? 1) < 4) {
    return { success: false, error: 'Primero cargá los precios.' }
  }

  const parsed = wizardProfileSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: firstIssue(parsed.error) }

  return saving('sales.draft.profile', async () => {
    await saveOnboardingProfile(id, parsed.data, stepToStore(draft.settings, 5))
    revalidateSales(gate)
    return { success: true, next: gate.paths.afterStep(id, 5, draft.settings.onboarding_step ?? 1) }
  })
}

/** "Descartar": el borrador pasa a `deleted`. No se deshace desde acá. */
export async function discardDraft(gate: SalesGate, id: string): Promise<ActionResult> {
  const draft = await loadDraft(gate, id)
  if (!draft.ok) return { success: false, error: draft.error }

  const done = await discardDraftTenant(id, draft.actor)
  if (!done) return { success: false, error: NOT_A_DRAFT }
  // Solo la lista: revalidar la ficha la mostraría en 404 un instante, antes de
  // que el botón navegue a la lista.
  revalidatePath(gate.paths.base)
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
  seller_account: 'Ese mail es de un vendedor de TurnoGol. Pedile otro mail al dueño.',
}

export type IssueHandoffState =
  | { status: 'idle' }
  | { status: 'error'; message: string }
  | { status: 'issued'; link: string; ownerEmail: string; expiresAt: string }

/**
 * "Entregar al dueño": emite el link de un solo uso. El link se muestra UNA vez (en la
 * base queda solo su huella); si se pierde, se emite otro y el anterior deja de valer.
 */
export async function issueDraftHandoff(
  gate: SalesGate,
  id: string,
  formData: FormData,
): Promise<IssueHandoffState> {
  const draft = await loadDraft(gate, id)
  if (!draft.ok) return { status: 'error', message: draft.error }
  const parsed = ownerEmailSchema.safeParse({ email: formData.get('email') })
  if (!parsed.success) return { status: 'error', message: firstIssue(parsed.error) }

  try {
    const result = await issueHandoff(id, parsed.data.email, draft.actor)
    if (!result.ok) return { status: 'error', message: ISSUE_REJECTION[result.reason] }
    revalidatePath(gate.paths.draft(id))
    return {
      status: 'issued',
      link: appLink(handoffPath(result.token)),
      ownerEmail: parsed.data.email,
      expiresAt: result.expiresAt.toISOString(),
    }
  } catch (err) {
    captureException(err, { tags: { flow: 'sales.handoff.issue' }, extra: { tenantId: id } })
    return { status: 'error', message: DRAFT_ERRORS.linkFailed }
  }
}

/** Cancela el link abierto: el dueño ya no puede usarlo. */
export async function revokeDraftHandoff(gate: SalesGate, id: string): Promise<ActionResult> {
  const draft = await loadDraft(gate, id)
  if (!draft.ok) return { success: false, error: draft.error }
  try {
    const revoked = await revokeHandoff(id, draft.actor)
    if (!revoked) return { success: false, error: 'Ese link ya no estaba activo.' }
    revalidatePath(gate.paths.draft(id))
    return { success: true }
  } catch (err) {
    captureException(err, { tags: { flow: 'sales.handoff.revoke' }, extra: { tenantId: id } })
    return { success: false, error: 'No se pudo cancelar el link. Probá de nuevo.' }
  }
}
