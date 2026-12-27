'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { editCard, getMyCard } from '@/modules/rival/card.service'
import {
  nicknameSchema,
  PROFILE_POSITIONS,
  type ProfilePosition,
} from '@/modules/rival/matchday.schema'
import { acceptRivalCard } from '@/modules/rival/matchday.service'
import { rivalErrorMessage } from '@/modules/rival/rival-copy'
import { RivalError } from '@/modules/rival/rival.errors'
import { isRivalEnabled } from '@/modules/rival/rival.flags'
import { withPlayerContext } from '@/shared/db/client'
import { players } from '@/shared/db/schema'
import { captureException } from '@/lib/sentry'

const profileSchema = z.object({
  // `.trim()` ANTES del `.min(1)`: sin eso, un nombre de 5 espacios tenía length 5, pasaba la
  // validación y se guardaba tal cual (🟡 QA 2026-08-14).
  first_name: z.string().trim().min(1, 'Completá tu nombre.').max(100, 'Máximo 100 caracteres'),
  // Apellido obligatorio desde 2026-12-04: el complejo veía nombres inventados del mail. Acá no se
  // aplican las reglas estrictas de la reserva (`playerNameSchema`) para no trabar a quien ya tiene
  // un nombre con números o largo y entra solo a cambiar el teléfono; la reserva le pide el nombre
  // con esas reglas una sola vez, si no tiene apellido.
  last_name: z.string().trim().min(1, 'Completá tu apellido.').max(100, 'Máximo 100 caracteres'),
  phone: z.string().min(6, 'Teléfono muy corto').max(30, 'Máximo 30 caracteres').optional(),
  preferred_area: z.string().max(100, 'Máximo 100 caracteres').optional(),
})

type ProfileField = keyof z.infer<typeof profileSchema> | 'nickname'

/** `field` solo viaja en los errores de validación: dice junto a qué campo se pinta el mensaje. */
export type UpdateProfileResult =
  | { success: true }
  | { success: false; error: string; field?: ProfileField }

function isProfileField(key: unknown): key is ProfileField {
  return key === 'nickname' || (typeof key === 'string' && key in profileSchema.shape)
}

function parseOptionalPosition(raw: FormDataEntryValue | null): ProfilePosition | null {
  if (typeof raw !== 'string') return null
  return PROFILE_POSITIONS.includes(raw as ProfilePosition) ? (raw as ProfilePosition) : null
}

export async function updateProfileAction(
  _prevState: UpdateProfileResult,
  formData: FormData,
): Promise<UpdateProfileResult> {
  const user = await extractAuthUser()
  if (!user || user.type !== 'player') redirect('/ingresar')
  await requireAcceptedTerms(user.playerId, '/configuracion')

  const raw = {
    first_name: (formData.get('first_name') as string | null) ?? '',
    last_name: (formData.get('last_name') as string | null) ?? '',
    phone: (formData.get('phone') as string) || undefined,
    preferred_area: (formData.get('preferred_area') as string) || undefined,
  }

  const parsed = profileSchema.safeParse(raw)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const field = issue?.path[0]
    return {
      success: false,
      error: issue?.message ?? 'Datos inválidos.',
      ...(isProfileField(field) ? { field } : {}),
    }
  }

  // #37: sin try/catch, un fallo de DB (timeout/conexion perdida) se propagaba
  // como uncaught server error al cliente, sin mensaje amigable ni reporte.
  let updated: { id: string }[]
  try {
    updated = await withPlayerContext(user.playerId, (tx) =>
      tx
        .update(players)
        .set({
          firstName: parsed.data.first_name,
          lastName: parsed.data.last_name,
          phone: parsed.data.phone ?? null,
          preferredArea: parsed.data.preferred_area ?? null,
        })
        .where(eq(players.id, user.playerId))
        .returning({ id: players.id }),
    )
  } catch (err) {
    captureException(err)
    return { success: false, error: 'No pudimos guardar tus cambios. Intentá de nuevo.' }
  }

  // #38: si el playerId no existe, el UPDATE no afecta filas. Sin este chequeo la
  // action devolvia success:true dando un feedback de exito falso.
  if (updated.length === 0) {
    return { success: false, error: 'No encontramos tu perfil.' }
  }

  // Perfil unificado (IA-RIVAL §3.4): si el formulario mandó apodo / puesto de RIVAL, se guarda en
  // el mismo envío sin obligar al usuario a saltar a otra pantalla.
  const rawNickname = formData.get('nickname')
  const nicknameText = typeof rawNickname === 'string' ? rawNickname.trim() : ''
  const position = parseOptionalPosition(formData.get('position'))
  if (nicknameText && (await isRivalEnabled().catch(() => false))) {
    const parsedNick = nicknameSchema.safeParse(nicknameText)
    if (!parsedNick.success) {
      return {
        success: false,
        error: parsedNick.error.issues[0]?.message ?? 'Revisá tu apodo.',
        field: 'nickname',
      }
    }
    try {
      const existingCard = await getMyCard(user.playerId)
      if (existingCard) {
        await editCard(user.playerId, { nickname: parsedNick.data, position })
      } else {
        await acceptRivalCard(user.playerId, parsedNick.data)
        if (position) {
          await editCard(user.playerId, { nickname: parsedNick.data, position })
        }
      }
    } catch (err) {
      if (err instanceof RivalError) {
        return { success: false, error: rivalErrorMessage(err), field: 'nickname' }
      }
      captureException(err, { tags: { module: 'rival-card', step: 'profile-save' } })
      return { success: false, error: 'Guardamos tus datos, pero no pudimos actualizar tu apodo.' }
    }
  }

  revalidatePath('/perfil')
  revalidatePath('/configuracion')
  return { success: true }
}
