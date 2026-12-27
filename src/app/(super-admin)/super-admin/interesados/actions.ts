'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { captureException } from '@/lib/sentry'
import { requireSystemAdminAction } from '@/modules/auth/system-admin.guards'
import { updateLeadInquiryStatus } from '@/modules/leads/lead-inquiry.service'
import { LEAD_ADMIN_STATUSES, type LeadAdminStatus } from '@/modules/leads/lead.schema'
import type { ActionResult } from '@/shared/types/action-result'

const LEADS_PATH = '/super-admin/interesados'

const updateSchema = z.object({
  id: z.uuid(),
  status: z.enum(LEAD_ADMIN_STATUSES),
})

export async function updateLeadStatusAction(
  id: string,
  status: LeadAdminStatus,
): Promise<ActionResult> {
  const auth = await requireSystemAdminAction()
  if (!auth.ok) return { success: false, error: auth.error }

  const parsed = updateSchema.safeParse({ id, status })
  if (!parsed.success) return { success: false, error: 'Datos inválidos.' }

  try {
    const updated = await updateLeadInquiryStatus(parsed.data.id, parsed.data.status)
    if (!updated) return { success: false, error: 'No se encontró ese interesado.' }
    revalidatePath(LEADS_PATH)
    return { success: true }
  } catch (err) {
    captureException(err, { tags: { flow: 'super-admin.lead-status' }, extra: { id } })
    return { success: false, error: 'No se pudo actualizar el estado. Probá de nuevo.' }
  }
}
