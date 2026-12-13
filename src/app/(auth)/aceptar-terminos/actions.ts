'use server'

import { z } from 'zod'
import { redirect } from 'next/navigation'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { acceptPlayerTerms } from '@/modules/players/player.service'
import { sanitizeNext } from '@/lib/safe-redirect'
import { CURRENT_TERMS_VERSION } from '@/shared/terms'

export type AcceptTermsState = { status: 'idle' } | { status: 'error'; message: string }

const schema = z.object({
  terms: z.literal('on', { error: 'Tenés que aceptar los términos.' }),
})

/**
 * Consentimiento diferido: se llega acá desde el callback (`hasAgreedTerms=false`: Google vía
 * /ingresar, sin el checkbox de LoginGate) o desde el guard de términos (`terms-gate.ts`).
 * Server Action en vez de simplemente redirigir con GET: escribe en `players`.
 */
export async function acceptTermsAction(
  _prev: AcceptTermsState,
  formData: FormData,
): Promise<AcceptTermsState> {
  const parsed = schema.safeParse({ terms: formData.get('terms') })
  const nextRaw = formData.get('next')
  const safeNext = sanitizeNext(typeof nextRaw === 'string' ? nextRaw : null)

  const user = await extractAuthUser()
  if (!user || user.type !== 'player') redirect('/ingresar')

  if (!parsed.success) {
    return {
      status: 'error',
      message: parsed.error.issues[0]?.message ?? 'Tenés que aceptar los términos.',
    }
  }

  // Sin esto, volver a `safeNext` sin haber aceptado rebotaría acá en bucle y sin explicación.
  if (!(await acceptPlayerTerms(user.playerId, CURRENT_TERMS_VERSION))) {
    return { status: 'error', message: 'No pudimos guardar tu aceptación. Probá de nuevo.' }
  }

  // Directo a donde estaba, sin pasar por /verify: el guard de términos también manda acá a
  // cuentas con la sesión abierta, y para ellas "Iniciaste sesión" no es cierto.
  redirect(safeNext)
}
