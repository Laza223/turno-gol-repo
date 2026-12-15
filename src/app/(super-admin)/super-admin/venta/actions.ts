'use server'

import { requireSystemAdminAction } from '@/modules/auth/system-admin.guards'
import { SUPER_ADMIN_SALES_PATHS } from '@/modules/sales/draft-steps'
import type { WizardActionResult } from '@/modules/onboarding/onboarding.types'
import * as core from '@/server/sales/draft-actions'
import type { IssueHandoffState, SalesGate } from '@/server/sales/draft-actions'
import type { ActionResult } from '@/shared/types/action-result'

/**
 * Modo venta del super admin: ve y toca todos los borradores. La lógica es la misma
 * que la del vendedor (`@/server/sales/draft-actions`); acá solo va el guard.
 * El límite de pedidos lo pone `requireSystemAdminAction` (`superAdminAction`).
 */
const gate: SalesGate = {
  authorize: async () => {
    const auth = await requireSystemAdminAction()
    if (!auth.ok) return auth
    return { ok: true, actor: { kind: 'system_admin', systemAdminId: auth.admin.id } }
  },
  paths: SUPER_ADMIN_SALES_PATHS,
}

export async function createDraftAction(
  _prev: WizardActionResult,
  formData: FormData,
): Promise<WizardActionResult> {
  return core.createDraft(gate, formData)
}

export async function updateDraftIdentityAction(
  id: string,
  _prev: WizardActionResult,
  formData: FormData,
): Promise<WizardActionResult> {
  return core.updateDraftIdentity(gate, id, formData)
}

export async function saveDraftCourtsAction(
  id: string,
  input: unknown,
): Promise<WizardActionResult> {
  return core.saveDraftCourts(gate, id, input)
}

export async function saveDraftScheduleAction(
  id: string,
  input: unknown,
): Promise<WizardActionResult> {
  return core.saveDraftSchedule(gate, id, input)
}

export async function saveDraftPricesAction(
  id: string,
  input: unknown,
): Promise<WizardActionResult> {
  return core.saveDraftPrices(gate, id, input)
}

export async function saveDraftProfileAction(
  id: string,
  input: unknown,
): Promise<WizardActionResult> {
  return core.saveDraftProfile(gate, id, input)
}

export async function discardDraftAction(id: string): Promise<ActionResult> {
  return core.discardDraft(gate, id)
}

export async function issueHandoffAction(
  id: string,
  _prev: IssueHandoffState,
  formData: FormData,
): Promise<IssueHandoffState> {
  return core.issueDraftHandoff(gate, id, formData)
}

export async function revokeHandoffAction(id: string): Promise<ActionResult> {
  return core.revokeDraftHandoff(gate, id)
}
