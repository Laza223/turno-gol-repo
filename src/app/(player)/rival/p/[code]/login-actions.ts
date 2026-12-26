'use server'

import { z } from 'zod'
import { headers, cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { signInWithPlayerMagicLink, signInWithGooglePlayer } from '@/modules/auth/auth.service'
import { RIVAL_DISABLED_MESSAGE } from '@/modules/rival/rival-copy'
import { isRivalEnabled } from '@/modules/rival/rival.flags'
import { inviteCodeSchema } from '@/modules/rival/rival.schema'
import { matchdayCodeSchema } from '@/modules/rival/matchday.schema'
import {
  buildGoogleTermsCookie,
  GOOGLE_TERMS_COOKIE_NAME,
  GOOGLE_TERMS_COOKIE_TTL_MS,
} from '@/shared/security/google-terms-cookie'
import {
  RIVAL_INTENT_COOKIE_NAME,
  RIVAL_INTENT_COOKIE_TTL_MS,
  RIVAL_INTENT_PARAM,
  signCookieRivalIntent,
  signEmailRivalIntent,
  type RivalIntentFields,
} from '@/shared/security/rival-intent'
import { isRivalReturnPath } from '@/lib/auth-success'
import { sanitizeNext } from '@/lib/safe-redirect'
import { captureMessage } from '@/lib/sentry'
import { enforce } from '@/shared/rate-limit'
import { CURRENT_TERMS_VERSION, TERMS_REQUIRED_MESSAGE } from '@/shared/terms'
import { uuid } from '@/shared/validation/primitives'
import { echoFields } from '@/shared/forms/echo'
import { nameFromEmail } from '@/shared/forms/name-from-email'
import type { GateState } from '@/app/(public)/[slug]/reservar/actions'

/**
 * Ingreso de RIVAL ("Voy", "Armar un partido" y "Pedir sumarme" sin sesión): espejo de
 * `sendPlayerMagicLink` y de la action de Google de `reservar/actions.ts`, pero el vínculo de
 * intención es el del PARTIDO (`rival-intent.ts`) y no el de una reserva. El estado de la respuesta
 * es el mismo `GateState`, así que el `LoginGate` no se entera de cuál de los flujos lo llama.
 *
 * Solo "Voy" y "Reclamar mi lugar" (`/rival/p/<code>`) llevan el vínculo firmado y puede sumarse solo al volver. Armar,
 * pedir sumarme, fichar en un club y activar el aviso crean la cuenta igual (clickwrap +18) y vuelven a su
 * pantalla SIN vínculo: el toque que sigue es del jugador.
 */

const INVALID_MATCH = 'El link del partido no es válido.'

/**
 * A dónde vuelve el jugador; `code` solo en "Voy": es lo que firma el vínculo. `role` solo en un
 * partido de RIVAL Fase 1 (código de 12): "Voy" de arquero viaja como `?rol=arquero`.
 */
type GateTarget = {
  next: string
  code: string | null
  role?: 'field' | 'goalkeeper'
  /** "Reclamar mi lugar" (`?reclamar=1`): al volver elige su ficha de invitado. */
  claim?: true
}

/**
 * Del `next` del form al destino, o `null` si no es `/rival/p/<code>` (código válido de 10 o de 12),
 * `/rival/nuevo`, `/rival/partido/<uuid>`, `/rival/aviso/<uuid>`, `/rival/fichar/<token>` ni el
 * tablón. El `next` se rearma desde el path: la query no viaja (salvo el complejo elegido en el
 * tablón, y `?rol=arquero` o `?reclamar=1` de un partido de 12, que van firmados en el vínculo y
 * no en la URL).
 */
function targetFromNext(rawNext: unknown): GateTarget | null {
  const next = sanitizeNext(typeof rawNext === 'string' ? rawNext : null)
  if (!isRivalReturnPath(next)) return null
  const url = new URL(next, 'http://localhost')
  const path = url.pathname
  const [, , section, id] = path.split('/')
  if (path === '/rival') {
    const tenant = uuid.safeParse(url.searchParams.get('complejo'))
    return { next: tenant.success ? `/rival?complejo=${tenant.data}` : path, code: null }
  }
  if (section === 'nuevo' || section === 'partido' || section === 'aviso' || section === 'fichar') {
    return { next: path, code: null }
  }
  if (section !== 'p') return null
  const code = inviteCodeSchema.safeParse(id)
  if (code.success) return { next: `/rival/p/${code.data}`, code: code.data }
  // RIVAL Fase 1: el rol es lo único de la query que se conserva, y va firmado en el vínculo.
  const md = matchdayCodeSchema.safeParse(id)
  if (!md.success) return null
  if (url.searchParams.get('reclamar') === '1') {
    return { next: `/rival/p/${md.data}`, code: md.data, claim: true }
  }
  const role = url.searchParams.get('rol') === 'arquero' ? 'goalkeeper' : 'field'
  return { next: `/rival/p/${md.data}`, code: md.data, role }
}

/** Lo que se firma: el partido y qué tocó (el rol del "Voy" o "Reclamar mi lugar"). */
function intentFields(target: GateTarget, code: string): RivalIntentFields {
  if (target.claim) return { code, claim: true }
  return { code, ...(target.role ? { role: target.role } : {}) }
}

const GATE_ECHO = ['email'] as const

// `terms` lo manda el ingreso (tocar un botón es aceptar: ver LoginGate) y el servidor lo exige igual.
const gateSchema = z.object({
  terms: z.literal('on', { error: TERMS_REQUIRED_MESSAGE }),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email({ message: 'Ingresá un email válido' })),
})

export async function sendRivalMagicLinkAction(
  _prev: GateState,
  formData: FormData,
): Promise<GateState> {
  if (!(await isRivalEnabled())) return { status: 'error', message: RIVAL_DISABLED_MESSAGE }
  const target = targetFromNext(formData.get('next'))
  if (!target) return { status: 'error', message: INVALID_MATCH }

  const values = echoFields(formData, GATE_ECHO)
  const parsed = gateSchema.safeParse({
    email: formData.get('email'),
    terms: formData.get('terms'),
  })
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const field = issue?.path[0]
    return {
      status: 'error',
      message: issue?.message ?? 'Datos inválidos.',
      ...(field === 'terms' || field === 'email' ? { field } : {}),
      values,
    }
  }

  // Mismo tope que el ingreso de la reserva: no inundar la casilla de un jugador.
  const rl = await enforce('authMagicLink', parsed.data.email)
  if (!rl.ok) {
    return {
      status: 'error',
      message: 'Demasiados intentos. Esperá un minuto y probá de nuevo.',
      values,
    }
  }

  const origin = (await headers()).get('origin') ?? process.env.NEXT_PUBLIC_APP_URL ?? ''
  // Si no se puede firmar (sin secreto) se degrada: el `next` va sin vínculo y el jugador toca
  // "Voy" de nuevo al volver. Nunca romper el ingreso.
  let next = target.next
  if (target.code) {
    try {
      const token = signEmailRivalIntent(intentFields(target, target.code), parsed.data.email)
      next = `${next}?${RIVAL_INTENT_PARAM}=${encodeURIComponent(token)}`
    } catch {
      captureMessage('rival: no se pudo firmar el vínculo de "Voy"', 'warning')
    }
  }
  const redirectTo = `${origin}/api/auth/callback?next=${encodeURIComponent(next)}`

  const firstName = nameFromEmail(parsed.data.email)
  const result = await signInWithPlayerMagicLink(parsed.data.email, redirectTo, {
    firstName,
    lastName: '',
    agreedTerms: true,
    termsVersion: CURRENT_TERMS_VERSION,
  })
  if (!result.ok)
    return { status: 'error', message: 'No pudimos enviar el email. Probá de nuevo.', values }
  return { status: 'sent', email: parsed.data.email, firstName }
}

/**
 * Google desde el ingreso de RIVAL: tocar el botón es aceptar los términos (clickwrap) y el form
 * manda `terms=on`; sin eso no redirige. Setea la cookie de términos y, solo en "Voy", la del
 * vínculo del partido ANTES de mandar a Google (mismo razonamiento que
 * `startGoogleLoginFromReservar`: ni el `next` ni un query param viajan firmados por una URL
 * externa).
 */
export async function startGoogleLoginFromRivalAction(
  _prev: GateState,
  formData: FormData,
): Promise<GateState> {
  if (!(await isRivalEnabled())) return { status: 'error', message: RIVAL_DISABLED_MESSAGE }
  const target = targetFromNext(formData.get('next'))
  if (!target) return { status: 'error', message: INVALID_MATCH }

  const cookieStore = await cookies()
  if (formData.get('terms') !== 'on') {
    cookieStore.delete(GOOGLE_TERMS_COOKIE_NAME)
    cookieStore.delete(RIVAL_INTENT_COOKIE_NAME)
    return { status: 'error', message: TERMS_REQUIRED_MESSAGE, field: 'terms' }
  }
  // Los flags van escritos en cada `.set` (no en un objeto compartido): `cookie-flags.test.ts` los
  // exige literales en el bloque.
  cookieStore.set({
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    name: GOOGLE_TERMS_COOKIE_NAME,
    value: buildGoogleTermsCookie(CURRENT_TERMS_VERSION),
    maxAge: Math.floor(GOOGLE_TERMS_COOKIE_TTL_MS / 1000),
  })
  if (target.code) {
    cookieStore.set({
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      name: RIVAL_INTENT_COOKIE_NAME,
      value: signCookieRivalIntent(intentFields(target, target.code)),
      maxAge: Math.floor(RIVAL_INTENT_COOKIE_TTL_MS / 1000),
    })
  }

  const { next } = target
  const origin = (await headers()).get('origin') ?? process.env.NEXT_PUBLIC_APP_URL ?? ''
  const redirectTo = `${origin}/api/auth/callback?next=${encodeURIComponent(next)}`

  const result = await signInWithGooglePlayer(redirectTo)
  if (!result.url) redirect(next)
  redirect(result.url)
}

/** Firmas que consumen `RivalVoyGate` y el `LoginGate` (las actions entran por PROP). */
export type SendRivalMagicLink = typeof sendRivalMagicLinkAction
export type StartGoogleLoginFromRival = typeof startGoogleLoginFromRivalAction
