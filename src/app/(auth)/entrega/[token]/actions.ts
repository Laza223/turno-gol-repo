'use server'

import { z } from 'zod'
import { headers } from 'next/headers'
import { captureException, captureMessage } from '@/lib/sentry'
import { provisionAndRouteStaff, signInWithPassword } from '@/modules/auth/auth.service'
import { sendVerificationEmail } from '@/modules/auth/email-verification.service'
import { passwordSchema } from '@/modules/auth/password'
import { ensureReferralCode } from '@/modules/referrals/referral.service'
import { claimHandoff, type ClaimRejection } from '@/modules/sales/handoff.service'
import { revalidatePublicListings } from '@/shared/cache/public-listings'
import { enforce } from '@/shared/rate-limit/apply'
import { parseClientIp } from '@/shared/rate-limit/key'
import { TERMS_REQUIRED_MESSAGE } from '@/shared/terms'
import { phone } from '@/shared/validation/primitives'

// Sin `redirect()`: con la cookie de sesión recién puesta, el redirect server-side
// perdía una carrera en WebKit móvil (fix #158). El cliente hace `window.location.assign`.
export type ClaimFormResult =
  | { ok: true; path: string }
  | { ok: false; error: string; field: 'name' | 'phone' | 'password' | 'terms' | 'form' }

const claimSchema = z.object({
  name: z.string().trim().min(2, 'Escribí tu nombre.').max(80, 'Máximo 80 caracteres.'),
  phone,
  password: passwordSchema,
  terms: z.literal(true, { message: TERMS_REQUIRED_MESSAGE }),
})

const TAKEN =
  'Ese mail ya tiene una cuenta en TurnoGol. Pedile a quien te mandó el link que lo arme con otro mail.'

const PAUSED =
  'Estamos terminando de cargar tu complejo. Probá de nuevo en un rato con el mismo link.'

const REJECTION: Record<ClaimRejection, Extract<ClaimFormResult, { ok: false }>> = {
  gone: {
    ok: false,
    error: 'Este link ya no sirve. Pedile uno nuevo a quien te lo mandó.',
    field: 'form',
  },
  paused: { ok: false, error: PAUSED, field: 'form' },
  claimed: {
    ok: false,
    error: 'Este complejo ya tiene dueño. Si sos vos, ingresá con tu mail y tu contraseña.',
    field: 'form',
  },
  player_account: { ok: false, error: TAKEN, field: 'form' },
  staff_account: { ok: false, error: TAKEN, field: 'form' },
  seller_account: { ok: false, error: TAKEN, field: 'form' },
  email_taken: { ok: false, error: TAKEN, field: 'form' },
  weak_password: {
    ok: false,
    error:
      'Esa contraseña es fácil de adivinar o está en una base de datos de filtraciones conocidas. Probá con otra.',
    field: 'password',
  },
}

function fieldOf(path: PropertyKey | undefined): Extract<ClaimFormResult, { ok: false }>['field'] {
  return path === 'name' || path === 'phone' || path === 'password' || path === 'terms'
    ? path
    : 'form'
}

/**
 * El dueño reclama el complejo con el link de entrega: crea su cuenta, el borrador
 * pasa a ser suyo con los 30 días de prueba, y entra a su panel.
 */
export async function claimHandoffAction(token: string, input: unknown): Promise<ClaimFormResult> {
  const parsed = claimSchema.safeParse(input)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return { ok: false, error: issue?.message ?? 'Datos inválidos', field: fieldOf(issue?.path[0]) }
  }
  if (typeof token !== 'string' || token.length === 0 || token.length > 100) {
    return REJECTION.gone
  }

  // Mismo balde que el alta de dueño: un mismo origen no crea cuentas en masa.
  const rl = await enforce('authRegister', parseClientIp((await headers()) as unknown as Headers))
  if (!rl.ok) {
    return {
      ok: false,
      error: 'Demasiados intentos. Esperá unos minutos y probá de nuevo.',
      field: 'form',
    }
  }

  const { name, password } = parsed.data
  let claimed
  try {
    claimed = await claimHandoff(token, { firstName: name, phone: parsed.data.phone, password })
  } catch (err) {
    captureException(err, { tags: { flow: 'handoff_claim' } })
    return { ok: false, error: 'No pudimos crear tu cuenta. Probá de nuevo.', field: 'form' }
  }
  if (!claimed.ok) return REJECTION[claimed.reason]

  // El complejo pasa a verse en el buscador en este instante.
  revalidatePublicListings()
  try {
    await ensureReferralCode(claimed.tenantId)
  } catch (err) {
    // Queda el botón "Generar mi link" de /settings/invitar.
    captureMessage('claimHandoffAction: no se pudo generar el código de referido', {
      level: 'warning',
      extra: {
        tenantId: claimed.tenantId,
        error: err instanceof Error ? err.message : String(err),
      },
    })
  }

  // La cuenta ya existe: si el ingreso falla, entra desde el login con su contraseña.
  let path = '/login'
  try {
    const signedIn = await signInWithPassword(claimed.ownerEmail, password)
    if (signedIn.ok) path = (await provisionAndRouteStaff(signedIn.user)).path
  } catch (err) {
    captureException(err, { tags: { flow: 'handoff_claim_login' } })
  }
  // Best-effort: si no sale, el banner del panel permite reenviarlo.
  try {
    await sendVerificationEmail(claimed.staffUserId)
  } catch (err) {
    captureException(err, { tags: { flow: 'handoff_claim_verify_mail' } })
  }
  return { ok: true, path }
}
