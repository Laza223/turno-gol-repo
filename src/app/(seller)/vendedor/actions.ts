'use server'

import { requireSellerAction, sellerSalesActor } from '@/modules/sellers/seller.guards'
import { SELLER_SALES_PATHS } from '@/modules/sales/draft-steps'
import type { WizardActionResult } from '@/modules/onboarding/onboarding.types'
import * as core from '@/server/sales/draft-actions'
import type { IssueHandoffState, SalesGate } from '@/server/sales/draft-actions'
import type { ActionResult } from '@/shared/types/action-result'

/**
 * Panel del vendedor: la misma carga de borradores que el super admin
 * (`@/server/sales/draft-actions`), pero cada vendedor ve y toca solo los suyos
 * (`tenant_sellers`). El límite de pedidos lo pone `requireSellerAction`.
 */
const gate: SalesGate = {
  authorize: async () => {
    const auth = await requireSellerAction()
    if (!auth.ok) return auth
    return { ok: true, actor: sellerSalesActor(auth) }
  },
  paths: SELLER_SALES_PATHS,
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
