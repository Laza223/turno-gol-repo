'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { captureException } from '@/lib/sentry'
import { requireSystemAdminAction } from '@/modules/auth/system-admin.guards'
import { isSellersEnabled } from '@/modules/sellers/seller.flags'
import { createSellerSchema } from '@/modules/sellers/seller.schema'
import {
  createSeller,
  setSellerStatus,
  type CreateSellerRejection,
} from '@/modules/sellers/seller.service'
import type { ActionResult } from '@/shared/types/action-result'

/**
 * Alta y baja de vendedores (docs/decisions/2026-11-30-vendedores.md, decisión 1).
 * Solo super admin y con el flag `sellers` prendido.
 */

const SELLERS_PATH = '/super-admin/vendedores'
const FLAG_OFF = 'Los vendedores están apagados.'

export type CreateSellerState =
  | { status: 'idle' }
  | {
      status: 'error'
      message: string
      values: { firstName: string; lastName: string; email: string }
    }
  | { status: 'created'; email: string; tempPassword: string }

const REJECTION: Record<CreateSellerRejection, string> = {
  player_account: 'Ese mail ya es de un jugador de TurnoGol. Usá otro mail.',
  staff_account: 'Ese mail ya es de un complejo en TurnoGol. Usá otro mail.',
  seller_account: 'Ese mail ya es de un vendedor.',
  admin_account: 'Ese mail es de un administrador de TurnoGol. Usá otro mail.',
  email_taken: 'Ese mail ya tiene una cuenta en TurnoGol. Usá otro mail.',
}

export async function createSellerAction(
  _prev: CreateSellerState,
  formData: FormData,
): Promise<CreateSellerState> {
  const values = {
    firstName: String(formData.get('firstName') ?? ''),
    lastName: String(formData.get('lastName') ?? ''),
    email: String(formData.get('email') ?? ''),
  }
  const auth = await requireSystemAdminAction()
  if (!auth.ok) return { status: 'error', message: auth.error, values }
  if (!(await isSellersEnabled())) return { status: 'error', message: FLAG_OFF, values }

  const parsed = createSellerSchema.safeParse(values)
  if (!parsed.success) {
    return {
      status: 'error',
      message: parsed.error.issues[0]?.message ?? 'Datos inválidos.',
      values,
    }
  }

  try {
    const result = await createSeller(parsed.data, { systemAdminId: auth.admin.id })
    if (!result.ok) return { status: 'error', message: REJECTION[result.reason], values }
    revalidatePath(SELLERS_PATH)
    return { status: 'created', email: parsed.data.email, tempPassword: result.tempPassword }
  } catch (err) {
    captureException(err, { tags: { flow: 'seller.create' } })
    return { status: 'error', message: 'No se pudo dar de alta. Probá de nuevo.', values }
  }
}

const statusSchema = z.object({ sellerId: z.uuid(), active: z.boolean() })

/** Activa o desactiva. Desactivado no entra más a su panel (lo corta en la request siguiente). */
export async function setSellerActiveAction(
  sellerId: string,
  active: boolean,
): Promise<ActionResult> {
  const auth = await requireSystemAdminAction()
  if (!auth.ok) return { success: false, error: auth.error }
  if (!(await isSellersEnabled())) return { success: false, error: FLAG_OFF }
  const parsed = statusSchema.safeParse({ sellerId, active })
  if (!parsed.success) return { success: false, error: 'Datos inválidos.' }

  try {
    const changed = await setSellerStatus(sellerId, active ? 'active' : 'inactive', {
      systemAdminId: auth.admin.id,
    })
    if (!changed) return { success: false, error: 'Ese vendedor ya estaba así.' }
    revalidatePath(SELLERS_PATH)
    return { success: true }
  } catch (err) {
    captureException(err, { tags: { flow: 'seller.status' }, extra: { sellerId } })
    return { success: false, error: 'No se pudo guardar. Probá de nuevo.' }
  }
}
