'use server'

import { z } from 'zod'
import { headers, cookies } from 'next/headers'
import { redirect, RedirectType } from 'next/navigation'
import { signInWithPlayerMagicLink, signInWithGooglePlayer } from '@/modules/auth/auth.service'
import {
  buildGoogleTermsCookie,
  GOOGLE_TERMS_COOKIE_NAME,
  GOOGLE_TERMS_COOKIE_TTL_MS,
} from '@/shared/security/google-terms-cookie'
import {
  BOOKING_INTENT_COOKIE_NAME,
  BOOKING_INTENT_COOKIE_TTL_MS,
  signCookieBookingIntent,
  signEmailBookingIntent,
  type BookingIntentFields,
} from '@/shared/security/booking-intent'
import { isBookingPath } from '@/lib/auth-success'
import { sanitizeNext } from '@/lib/safe-redirect'
import { captureMessage } from '@/lib/sentry'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import {
  needsTermsAcceptance,
  requireAcceptedTerms,
  termsGateHref,
} from '@/modules/players/terms-gate'
import { enforce, parseClientIp } from '@/shared/rate-limit'
import {
  createBookingWithCheckout,
  retryDepositCheckout,
} from '@/modules/bookings/booking.checkout'
import { SLOT_DURATION_MINUTES } from '@/shared/constants'
import { isValidCalendarDate } from '@/shared/validation/calendar-date'
import { hhmm, isUuid, slug as slugSchema } from '@/shared/validation/primitives'
import { CURRENT_TERMS_VERSION, TERMS_REQUIRED_MESSAGE } from '@/shared/terms'
import { echoFields } from '@/shared/forms/echo'
import { nameFromEmail } from '@/shared/forms/name-from-email'
import { FORMAT_OPTIONS } from '@/components/public/courtFacets'
import {
  BOOKING_INTENT_PARAM,
  PAY_METHODS,
  buildReservaHref,
  buildReservarHref,
  parseFormato,
  parsePay,
} from '@/lib/booking/reserve-url'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * De un `next` ya saneado a lo que se va a reservar, o `null` si no es una reserva completa y
 * válida (complejo, cancha UUID, día real, HH:MM, duración del turno). Es lo que se FIRMA en el
 * vínculo de intención y con lo que se REARMA el `next`: lo que sobre en la URL (utm, un
 * `booking_intent` forjado, un formato inventado) no viaja. Nunca lanza.
 */
function parseBookingNext(
  next: string,
): { fields: BookingIntentFields; formato: number | null } | null {
  if (!isBookingPath(next)) return null
  let url: URL
  try {
    url = new URL(next, 'http://localhost')
  } catch {
    return null
  }
  const slug = url.pathname.split('/')[1] ?? ''
  const q = url.searchParams
  const court = q.get('court') ?? ''
  const date = q.get('date') ?? ''
  const time = q.get('time') ?? ''
  const dur = Number(q.get('dur'))
  if (
    !slugSchema.safeParse(slug).success ||
    !isUuid(court) ||
    !isValidCalendarDate(date) ||
    !hhmm.safeParse(time).success ||
    dur !== SLOT_DURATION_MINUTES
  ) {
    return null
  }
  return {
    fields: { slug, court, date, time, dur, pay: parsePay(q.get('pay'), PAY_METHODS) },
    formato: parseFormato(q.get('formato'), FORMAT_OPTIONS),
  }
}

/**
 * El `next` del magic link con el vínculo de intención, ligado al email que se escribió. Si no es
 * una reserva válida, o no se puede firmar (sin secreto, y se avisa), el `next` va como siempre y
 * el jugador confirma a mano: degradar, nunca romper el ingreso.
 */
function nextWithBookingIntent(safeNext: string, email: string): string {
  const target = parseBookingNext(safeNext)
  if (!target) return safeNext
  try {
    const token = signEmailBookingIntent(target.fields, email)
    const { slug, court, date, time, pay } = target.fields
    const rebuilt = buildReservarHref(slug, {
      courtId: court,
      date,
      time,
      formato: target.formato,
      pay,
    })
    return `${rebuilt}&${BOOKING_INTENT_PARAM}=${encodeURIComponent(token)}`
  } catch {
    // Sin secreto la confirmación sola se apaga entera y la pantalla sigue prometiéndola: que se vea.
    captureMessage('reservar: no se pudo firmar el vínculo de la reserva', 'warning')
    return safeNext
  }
}

/** Atajo de las salidas de `createBookingAndCheckout`: ninguna deja esta pantalla en el historial. */
function replaceTo(url: string): never {
  return redirect(url, RedirectType.replace)
}

// Las claves van en el orden de la pantalla (nombre, email): `issues[0]` es el primer campo inválido.
// `terms` lo manda el ingreso (tocar un botón es aceptar: ver LoginGate) y el servidor lo exige igual.
const gateSchema = z.object({
  terms: z.literal('on', { error: TERMS_REQUIRED_MESSAGE }),
  // La pantalla ya no lo pide: si no viene, sale del email (`nameFromEmail`). Uno explícito gana.
  firstName: z.string().trim().max(80, 'Máximo 80 caracteres').optional().default(''),
  // Zod 4: los validadores de formato son top-level (`z.email()`), y encadenarlos
  // DESPUÉS de las transformaciones invierte el orden — `z.email().trim()` valida
  // el formato ANTES de trimear, así que un email con un espacio de más falla.
  // `.pipe()` mantiene la semántica de v3: normalizar primero, validar después.
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email({ message: 'Ingresá un email válido' })),
  // La pantalla ya no lo pide; sigue acá para las pestañas abiertas de antes del deploy.
  lastName: z.string().trim().max(80, 'Máximo 80 caracteres').optional().default(''),
  next: z.string(),
})

/** Lo tipeado vuelve al form en cada error; sin esto se pierde (no hay defaultValue). */
const GATE_ECHO = ['email', 'firstName'] as const
type GateValues = Partial<Record<(typeof GATE_ECHO)[number], string>>

/** Los campos que un error puede marcar. */
type GateField = 'terms' | 'firstName' | 'email'
const isGateField = (path: unknown): path is GateField =>
  path === 'terms' || path === 'firstName' || path === 'email'

export type GateState =
  | { status: 'idle' }
  | { status: 'sent'; email: string; firstName: string }
  | { status: 'error'; message: string; field?: GateField; values?: GateValues }

export async function sendPlayerMagicLink(
  _prev: GateState,
  formData: FormData,
): Promise<GateState> {
  // El jugador que se equivoca en un campo perdía nombre y email.
  const values: GateValues = echoFields(formData, GATE_ECHO)
  const parsed = gateSchema.safeParse({
    email: formData.get('email'),
    firstName: formData.get('firstName') ?? undefined,
    // Ausente (la pantalla ya no lo manda): `null` no pasa por `.optional()`, `undefined` sí.
    lastName: formData.get('lastName') ?? undefined,
    terms: formData.get('terms'),
    next: formData.get('next'),
  })
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const field = issue?.path[0]
    return {
      status: 'error',
      message: issue?.message ?? 'Datos inválidos.',
      ...(isGateField(field) ? { field } : {}),
      values,
    }
  }

  // authMagicLink (5/60s per email): same defense as staff loginAction — stops
  // a player's inbox being flooded with magic-link emails.
  const rl = await enforce('authMagicLink', parsed.data.email)
  if (!rl.ok) {
    return {
      status: 'error',
      message: 'Demasiados intentos. Esperá un minuto y probá de nuevo.',
      values,
    }
  }

  const origin = (await headers()).get('origin') ?? process.env.NEXT_PUBLIC_APP_URL ?? ''
  const safeNext = sanitizeNext(parsed.data.next, '/mis-reservas')
  // Una reserva en curso viaja con su vínculo firmado: al tocar el enlace vuelve con la reserva
  // hecha. No mira si el complejo tiene seña: eso lo decide la pantalla al volver.
  const nextForLink = nextWithBookingIntent(safeNext, parsed.data.email)
  const redirectTo = `${origin}/api/auth/callback?next=${encodeURIComponent(nextForLink)}`

  const firstName = parsed.data.firstName || nameFromEmail(parsed.data.email)
  const result = await signInWithPlayerMagicLink(parsed.data.email, redirectTo, {
    firstName,
    lastName: parsed.data.lastName,
    agreedTerms: true,
    termsVersion: CURRENT_TERMS_VERSION,
  })
  if (!result.ok)
    return { status: 'error', message: 'No pudimos enviar el email. Probá de nuevo.', values }
  return { status: 'sent', email: parsed.data.email, firstName }
}

/**
 * Google desde el checkout: tocar el botón es aceptar los términos (clickwrap, ver LoginGate) y el
 * form manda `terms=on`. Si falta, ESTA action lo dice y no redirige. Con la casilla se setea una cookie
 * firmada de corta duración (`google-terms-cookie.ts`) ANTES de mandar a Google, así el alta nueva
 * por Google entra con el consentimiento ya resuelto y no ve la pantalla de `/aceptar-terminos`.
 * Este chequeo es la UX y también defensa en profundidad, no la única barrera: la real es
 * `hasAgreedTerms` en el callback.
 *
 * La cookie (no un query param en `redirectTo`) es a propósito: revisión
 * adversarial 2026-08-14 encontró que un query param reenviado por Supabase
 * junto al `code` viaja por una URL externa sin firma — se podía forzar
 * `agreed=1` sin haber tildado nada. Se borra siempre antes de decidir, para
 * que una cookie vieja de un intento anterior (tildado, abandonado, y vuelto
 * a intentar SIN tildar) no aplique a este envío.
 *
 * Acepta las dos firmas: `(prev, formData)` (la actual, con `useActionState`) y `(formData)` (la de
 * antes del deploy). Una pestaña abierta antes lo llama con la vieja y, sin esto, `formData.get`
 * reventaba con un 500.
 */
export async function startGoogleLoginFromReservar(
  prev: GateState | FormData,
  maybeFormData?: FormData,
): Promise<GateState> {
  const formData = prev instanceof FormData ? prev : maybeFormData!
  const nextRaw = formData.get('next')
  const safeNext = sanitizeNext(typeof nextRaw === 'string' ? nextRaw : null)

  const cookieStore = await cookies()
  if (formData.get('terms') !== 'on') {
    cookieStore.delete(GOOGLE_TERMS_COOKIE_NAME)
    cookieStore.delete(BOOKING_INTENT_COOKIE_NAME)
    return {
      status: 'error',
      message: TERMS_REQUIRED_MESSAGE,
      field: 'terms',
      values: echoFields(formData, GATE_ECHO),
    }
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
  // El vínculo de la reserva en curso viaja en una cookie (Google vuelve en el MISMO navegador y el
  // `next` pasa por una URL externa). Una cookie vieja de un intento anterior no sobrevive: o se
  // pisa con la de este turno o se borra.
  const intent = parseBookingNext(safeNext)
  if (intent) {
    cookieStore.set({
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      name: BOOKING_INTENT_COOKIE_NAME,
      value: signCookieBookingIntent(intent.fields),
      maxAge: Math.floor(BOOKING_INTENT_COOKIE_TTL_MS / 1000),
    })
  } else {
    cookieStore.delete(BOOKING_INTENT_COOKIE_NAME)
  }

  const origin = (await headers()).get('origin') ?? process.env.NEXT_PUBLIC_APP_URL ?? ''
  const redirectTo = `${origin}/api/auth/callback?next=${encodeURIComponent(safeNext)}`

  const result = await signInWithGooglePlayer(redirectTo)
  if (!result.url) redirect(safeNext)
  redirect(result.url)
}

export async function createBookingAndCheckout(formData: FormData): Promise<void> {
  const slug = String(formData.get('slug') ?? '')
  const court = String(formData.get('court') ?? '')
  const date = String(formData.get('date') ?? '')
  const time = String(formData.get('time') ?? '')
  const dur = Number(formData.get('dur') ?? '60') as 60 | 120
  const payRaw = String(formData.get('pay') ?? '')
  const pay = parsePay(payRaw, PAY_METHODS)
  // Lo que el jugador había elegido (filtro de formato y forma de pago) vuelve en cada rebote.
  const backTo = buildReservarHref(slug, {
    courtId: court,
    date,
    time,
    formato: parseFormato(String(formData.get('formato') ?? ''), FORMAT_OPTIONS),
    pay,
  })

  // Basic format guard: the form should always send a valid date, but protect
  // against direct FormData manipulation before reaching the service validation.
  if (!isValidCalendarDate(date)) replaceTo(`${backTo}&error=invalid_date`)

  const user = await extractAuthUser()
  if (!user || user.type !== 'player') replaceTo(backTo)
  if (await needsTermsAcceptance(user!.playerId)) replaceTo(termsGateHref(backTo))

  // publicBookingCreate (5/60s por ip+tenant): defensa de Denial-of-Inventory —
  // cubre el caso de múltiples cuentas de jugador desde el mismo origen contra
  // EL MISMO tenant, que playerBooking (por player_id) no ve. Key compuesta
  // (no solo IP) para no compartir bucket entre tenants distintos desde la
  // misma IP. INV-ABUSE-001 (hardening post security-review).
  const ip = parseClientIp(await headers())
  const ipRl = await enforce('publicBookingCreate', `${ip}:${slug}`)
  if (!ipRl.ok) replaceTo(`${backTo}&error=rate_limited`)

  // playerBooking (20/60s per player): caps online-booking + MP-preference spam
  // from a single authenticated player (the public booking path, separate from
  // the /api/player/bookings route which is already guarded).
  const rl = await enforce('playerBooking', user!.playerId)
  if (!rl.ok) replaceTo(`${backTo}&error=rate_limited`)

  // El vínculo de intención viaja en el form (enlace del mail) y/o en la cookie (Google): el
  // servicio los verifica y avisa cuándo se gastó la cookie.
  const cookieStore = await cookies()
  const linkToken = formData.get(BOOKING_INTENT_PARAM)
  const result = await createBookingWithCheckout({
    slug,
    playerId: user!.playerId,
    playerEmail: user!.email,
    courtId: court,
    date,
    timeStart: time,
    durationMinutes: dur,
    pay,
    nameInput: {
      firstName: formData.get('firstName') ?? '',
      lastName: formData.get('lastName') ?? '',
      phone: formData.get('phone') ?? undefined,
    },
    appUrl: process.env.NEXT_PUBLIC_APP_URL ?? '',
    intent: {
      linkToken: typeof linkToken === 'string' ? linkToken : null,
      cookieToken: cookieStore.get(BOOKING_INTENT_COOKIE_NAME)?.value ?? null,
      fieldPresent: formData.has(BOOKING_INTENT_PARAM),
      spendIntentCookie: () => cookieStore.delete(BOOKING_INTENT_COOKIE_NAME),
    },
  })

  if (result.ok) {
    switch (result.kind) {
      case 'confirmed':
        return replaceTo(buildReservaHref(result.bookingId, 'exito'))
      case 'pending':
        return replaceTo(buildReservaHref(result.bookingId, 'pendiente'))
      case 'checkout':
        return replaceTo(result.initPoint)
      case 'own_booking':
        return replaceTo(
          buildReservaHref(result.bookingId, result.status === 'confirmed' ? 'exito' : 'pendiente'),
        )
    }
  }
  switch (result.reason) {
    case 'tenant_not_found':
    // Plan no activo (trial_expired) o baja voluntaria vencida: la ficha ya muestra WhatsApp/Llamar.
    case 'online_booking_closed':
      return replaceTo(`/${slug}`)
    case 'name_invalid':
    case 'phone_invalid':
      return replaceTo(`${backTo}&error=${result.reason}`)
    case 'name_not_saved':
    case 'intent_with_deposit':
      return replaceTo(backTo)
    case 'unavailable':
      return replaceTo(`${backTo}&error=unavailable`)
    case 'too_soon':
      return replaceTo(`${backTo}&error=too_soon`)
    case 'date_out_of_range':
      return replaceTo(`${backTo}&error=date_out_of_range`)
    case 'too_many_holds':
      return replaceTo(`${backTo}&error=too_many_holds`)
    // Si el turno es de otra persona, sin código de error propio (decisión del dueño, 2026-08-14) el
    // rebote vuelve al checkout pelado y el guard de disponibilidad de `page.tsx` muestra "Ese
    // turno ya no está disponible"; con un vínculo válido (entró para confirmar y alguien se
    // adelantó) lleva `taken_on_return` y la page le dice que se ocupó mientras entraba.
    case 'slot_taken':
      return replaceTo(result.takenOnReturn ? `${backTo}&error=taken_on_return` : backTo)
    case 'banned': {
      const untilParam = result.until
        ? `&until=${encodeURIComponent(result.until.toISOString())}`
        : ''
      // R3-5: el `reason` YA NO viaja por la URL (antes permitía fabricar
      // URLs con texto arbitrario mostrado en un dominio legítimo —
      // ingeniería social — y lo filtraba a logs/analytics/referrers). El
      // query param solo lleva el flag; `page.tsx` relee el motivo real de
      // DB server-side vía `getActiveBanReason` cuando hay sesión de jugador
      // válida (ver CheckoutStates.tsx).
      return replaceTo(`${backTo}&error=banned${untilParam}`)
    }
  }
}

export async function retryDepositPaymentAction(formData: FormData): Promise<void> {
  const bookingId = String(formData.get('bookingId') ?? '')
  if (!UUID_RE.test(bookingId)) redirect('/')

  const user = await extractAuthUser()
  if (!user || user.type !== 'player') redirect('/ingresar')
  await requireAcceptedTerms(user.playerId, `/reserva/${bookingId}/error`)

  const rl = await enforce('playerBooking', user.playerId)
  if (!rl.ok) redirect(`/reserva/${bookingId}/error`)

  const result = await retryDepositCheckout({
    bookingId,
    playerId: user.playerId,
    appUrl: process.env.NEXT_PUBLIC_APP_URL ?? '',
  })
  if (result.ok) redirect(result.initPoint)

  switch (result.reason) {
    case 'not_found':
      return redirect('/')
    // Already resolved (webhook landed while player was on error page)
    case 'already_resolved':
      return redirect(`/reserva/${bookingId}/exito`)
    case 'hold_expiring':
      return redirect(`/reserva/${bookingId}/error`)
    case 'mp_unavailable':
      return redirect(`/reserva/${bookingId}/pendiente`)
  }
}
