import { randomUUID } from 'node:crypto'
import type { User } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { createStatelessClient } from '@/lib/supabase/stateless'
import type { PlayerVia } from '@/lib/auth-success'
import { getWorkerSql } from '@/shared/db/client'
import { isUniqueViolation } from '@/shared/db/pg-errors'
import { captureException } from '@/lib/sentry'
import { sendVerificationEmail } from '@/modules/auth/email-verification.service'
import { SELLER_HOME_PATH, isSellerAccount } from '@/modules/auth/account-kind'
import { track } from '@/shared/observability'
import { referralCodeSchema } from '@/modules/referrals/referral.schema'
import { logger } from '@/shared/lib/logger'

export type SignInResult = { ok: true } | { ok: false; error: string }

/**
 * Marca el `redirectTo` con la vía del jugador. El callback la lee para saber que
 * el enlace lo pidió un jugador: las altas e invitaciones de staff no la llevan y
 * conservan su camino. Sobrevive porque GoTrue arma el enlace del mail con
 * `{{ .RedirectTo }}&token_hash=…` y le agrega `code` al `redirect_to` de Google
 * sin tocar el resto de la query — igual que ya viaja `next`.
 */
function withVia(redirectTo: string, via: PlayerVia): string {
  return `${redirectTo}${redirectTo.includes('?') ? '&' : '?'}via=${via}`
}

/**
 * El JWT trae `app_metadata.staff_user_id` pero esa fila ya no existe en
 * `staff_users` (típicamente un reset de DB local sin reseed completo). Clase
 * propia en vez de matchear el mensaje del Error a mano en los callers —
 * `instanceof` no se rompe si el texto cambia.
 */
export class OrphanedStaffSessionError extends Error {
  constructor(staffUserId: string) {
    super(
      `provisionAndRouteStaff: staff_user_id ${staffUserId} en metadata no existe en staff_users`,
    )
    this.name = 'OrphanedStaffSessionError'
  }
}

export type PlayerProfile = {
  firstName: string
  lastName: string
  agreedTerms: boolean
  termsVersion: string
}

/**
 * Magic link for the player booking flow. `options.data` persists to
 * `user_metadata`; the auth callback reads `is_player` + profile to provision
 * the player and set durable `app_metadata`.
 */
export async function signInWithPlayerMagicLink(
  email: string,
  redirectTo: string,
  profile: PlayerProfile,
): Promise<SignInResult> {
  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: withVia(redirectTo, 'email'),
      shouldCreateUser: true,
      data: {
        is_player: true,
        first_name: profile.firstName,
        last_name: profile.lastName,
        agreed_terms: profile.agreedTerms,
        terms_version: profile.termsVersion,
      },
    },
  })
  if (error) {
    // Tope por dirección de Supabase (60 s entre mails): el enlace anterior sigue valiendo.
    if (
      error.code === 'over_email_send_rate_limit' &&
      error.message.startsWith('For security purposes')
    ) {
      track.auth('magiclink.sent', { flow: 'signup' })
      return { ok: true }
    }
    return { ok: false, error: error.message }
  }
  // Sin el email ni ningún dato del perfil: solo el hecho de que se mandó.
  track.auth('magiclink.sent', { flow: 'signup' })
  return { ok: true }
}

/**
 * Magic link de re-acceso para un jugador EXISTENTE con sesión vencida que cae
 * en `/ingresar` (form passwordless del jugador). Sin perfil: el callback resuelve
 * nombre desde el metadata previo / email y no pisa el consentimiento ya dado.
 *
 * `shouldCreateUser: false` es la parte que hace cumplir el "EXISTENTE": sin eso
 * Supabase daba de alta al vuelo cualquier email nunca visto y el callback creaba
 * un `players` con `agreed_to_terms_at` NULL — o sea una cuenta activa sin la
 * declaración jurada +18 que exige el ADR-012, saltándose el LoginGate del
 * checkout, que es el único lugar donde se pide (🔴 QA 2026-08-13).
 */
export async function signInWithExistingPlayerMagicLink(
  email: string,
  redirectTo: string,
): Promise<SignInResult> {
  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: withVia(redirectTo, 'email'),
      shouldCreateUser: false,
      data: { is_player: true },
    },
  })
  if (error) {
    // Email inexistente: Supabase responde `otp_disabled` al no poder crear el
    // usuario. Devolvemos el mismo `ok: true` que un envío real para no filtrar
    // qué emails están registrados (§6.2 enumeración de usuarios, mismo criterio
    // que signInWithPassword). No se manda ningún email en este caso.
    if (error.code === 'otp_disabled') {
      track.auth('magiclink.sent', { flow: 'reaccess_unknown_email' })
      return { ok: true }
    }
    // Límite de envío por dirección de Supabase (por defecto 60 s entre mails).
    // Solo lo alcanza un email EXISTENTE — el inexistente corta antes en
    // `otp_disabled` —, así que contestar error acá revelaba que la cuenta existe.
    // Nuestro `enforce('authMagicLink')` (5/min) deja pasar el segundo pedido, no
    // lo tapa. No se manda mail nuevo: el enlace anterior sigue valiendo.
    // Queda la diferencia de tiempos (un envío real tarda más que estas dos
    // salidas tempranas); es conocida y no se intenta igualar.
    if (error.code === 'over_email_send_rate_limit') {
      track.auth('magiclink.sent', { flow: 'reaccess_rate_limited' })
      return { ok: true }
    }
    return { ok: false, error: error.message }
  }
  track.auth('magiclink.sent', { flow: 'reaccess' })
  return { ok: true }
}

/**
 * `redirectTo` de los mails que pide la app. Las plantillas (`supabase/templates/magic_link.html`
 * y `confirmation.html`) comparan contra este texto exacto para mandar el código en vez del enlace,
 * y tiene que estar en las Redirect URLs de Supabase: si no, GoTrue lo pisa con la Site URL.
 */
const APP_SIGN_IN_REDIRECT = 'turnogol://ingreso'

/**
 * Código de ingreso para la app. Crea la cuenta si el mail es nuevo, sin términos a propósito: el
 * alta los deja en NULL y el guard de la API los exige antes de escribir.
 */
export async function sendPlayerAppCode(email: string): Promise<SignInResult> {
  const { error } = await createStatelessClient().auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: APP_SIGN_IN_REDIRECT,
      shouldCreateUser: true,
      data: { is_player: true },
    },
  })
  if (error) {
    // Supabase usa el mismo `code` para dos límites y solo el texto los separa. El de esta dirección
    // ("For security purposes…", 60 s entre mails): el código anterior sigue valiendo. El otro es el
    // cupo de mails del proyecto entero: no salió nada, así que decir "enviado" sería mentira.
    if (error.code === 'over_email_send_rate_limit') {
      if (error.message.startsWith('For security purposes')) return { ok: true }
      captureException(new Error('Supabase sin cupo de mails: no salen los códigos de la app'))
    }
    // Sin `error.message`: GoTrue puede repetir el mail adentro.
    logger.error('No se pudo mandar el código de la app', {
      module: 'mobile-api',
      code: error.code,
      status: error.status,
    })
    return { ok: false, error: error.message }
  }
  track.auth('magiclink.sent', { flow: 'app' })
  return { ok: true }
}

export type OAuthSignInResult = { url: string; error?: undefined } | { url: null; error: string }

/**
 * Google OAuth para jugador (alcance decidido 2026-08-14: solo jugador, staff
 * sigue en password por ADR-013). `signInWithOAuth` no soporta `options.data`
 * — a diferencia del magic link no hay forma de inyectar perfil/consentimiento
 * en el mismo viaje, por eso `redirectTo` es la única vía para llevar `next`
 * (y, desde LoginGate, `agreed`/`tv`) hasta el callback.
 *
 * `selectAccount` fuerza el selector de cuentas de Google (`prompt=select_account`):
 * sin él, quien entró con la cuenta equivocada (la de un complejo) vuelve a entrar
 * con la misma sin poder elegir otra. Lo pide SOLO el reintento de `/verify`; el
 * login normal con Google no cambia.
 */
export async function signInWithGooglePlayer(
  redirectTo: string,
  opts: { selectAccount?: boolean } = {},
): Promise<OAuthSignInResult> {
  const supabase = await createClient()
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: withVia(redirectTo, 'google'),
      ...(opts.selectAccount ? { queryParams: { prompt: 'select_account' } } : {}),
    },
  })
  if (error || !data?.url) return { url: null, error: error?.message ?? 'no_url' }
  return { url: data.url }
}

export type PasswordSignInResult =
  | { ok: true; user: User }
  | { ok: false; code: 'invalid_credentials' | 'email_not_confirmed' }

/**
 * Login de staff por email + contraseña. No revela al caller si el email existe:
 * cualquier fallo de credenciales o de confirmación se mapea a un código acotado
 * que la action traduce a un mensaje genérico (ver §6.2 enumeración de usuarios).
 */
export async function signInWithPassword(
  email: string,
  password: string,
): Promise<PasswordSignInResult> {
  const supabase = await createClient()
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error || !data?.user) {
    const code =
      error?.code === 'email_not_confirmed' ? 'email_not_confirmed' : 'invalid_credentials'
    return { ok: false, code }
  }
  return { ok: true, user: data.user }
}

export type SignUpStaffResult =
  | { ok: true; path: string; staffUserId: string; authUserId: string }
  | { ok: false; error: string; code?: string }

/**
 * Alta del dueño sin esperar la confirmación del mail (alta por toques). Mismo
 * patrón que `createAssistedTenant`: `staff_users` primero (con `email_verified_at`
 * NULL), después la cuenta de Auth ya confirmada y con `staff_user_id` en el
 * `app_metadata`, y recién ahí el login que deja las cookies. El mail se prueba con
 * nuestro token (`email-verification.service`): su envío es best-effort y un fallo
 * no frena el alta, el banner del panel permite reenviarlo.
 *
 * Si algo falla a mitad de camino se deshace lo ya creado, así el alta se puede
 * reintentar con el mismo mail.
 */
export async function signUpStaff(params: {
  email: string
  password: string
  firstName: string
  phone: string
  /** Código de referido (B2), ya validado por el caller con `referralCodeSchema`. */
  referralCode?: string | null
}): Promise<SignUpStaffResult> {
  const sql = getWorkerSql()
  const staffUserId = randomUUID()

  try {
    // `last_name` es NOT NULL y el alta ya no lo pide.
    await sql`
      INSERT INTO staff_users (id, email, first_name, last_name, phone, signup_referral_code)
      VALUES (${staffUserId}, ${params.email}, ${params.firstName}, '', ${params.phone}, ${params.referralCode ?? null})
    `
  } catch (err) {
    if (isUniqueViolation(err, 'staff_users_email')) {
      return { ok: false, error: 'email_exists', code: 'email_exists' }
    }
    throw err
  }

  const admin = createAdminClient()
  const { data, error } = await admin.auth.admin.createUser({
    email: params.email,
    password: params.password,
    email_confirm: true,
    user_metadata: {
      first_name: params.firstName,
      phone: params.phone,
      ...(params.referralCode ? { referral_code: params.referralCode } : {}),
    },
    app_metadata: { staff_user_id: staffUserId },
  })
  if (error || !data.user) {
    await deleteStaffRow(staffUserId)
    return { ok: false, error: error?.message ?? 'createUser sin usuario', code: error?.code }
  }
  const authUserId = data.user.id

  try {
    const signedIn = await signInWithPassword(params.email, params.password)
    if (!signedIn.ok) throw new Error('signUpStaff: el login posterior al alta falló')
    // Misma resolución que el login: marca el ingreso, deja los claims y refresca la sesión.
    const { path } = await provisionAndRouteStaff(signedIn.user)
    // Best-effort y recién con la sesión armada: el envío tarda un viaje a Resend.
    try {
      await sendVerificationEmail(staffUserId)
    } catch (err) {
      captureException(err, { tags: { flow: 'signup_verify_mail' } })
    }
    return { ok: true, path, staffUserId, authUserId }
  } catch (err) {
    captureException(err, { tags: { flow: 'signup_undo' }, extra: { authUserId, staffUserId } })
    await undoStaffSignup(authUserId, staffUserId)
    return { ok: false, error: 'signup_failed', code: 'signup_failed' }
  }
}

/**
 * Deshace un alta de dueño que NO llegó a tener complejo: borra `staff_users` y la
 * cuenta de Auth, así el mismo mail se puede volver a usar. Best-effort. Con un
 * complejo creado no se usa: la FK de la membresía lo frena a propósito.
 */
export async function undoStaffSignup(authUserId: string, staffUserId: string): Promise<void> {
  await deleteStaffRow(staffUserId)
  const { error } = await createAdminClient().auth.admin.deleteUser(authUserId)
  if (error) captureException(error, { tags: { flow: 'signup_undo' }, extra: { authUserId } })
}

async function deleteStaffRow(staffUserId: string): Promise<void> {
  try {
    await getWorkerSql()`DELETE FROM staff_users WHERE id = ${staffUserId}`
  } catch (err) {
    captureException(err, { tags: { flow: 'signup_undo' }, extra: { staffUserId } })
  }
}

export type StaffTenantRow = {
  tenantId: string
  tenantName: string
  tenantSlug: string
  role: string
}

export async function resolveStaffTenants(staffUserId: string): Promise<StaffTenantRow[]> {
  // Runs before any tenant_id is known (that's what it's resolving) — RLS on
  // staff_users/tenant_staff_members requires app.current_tenant_id, which
  // doesn't exist yet here. Needs a bypass-capable pool, same as background
  // jobs (CLAUDE.md: "Workers usan rol de servicio separado").
  //
  // ENS-20: solo excluye `deleted` (datos ya eliminados/anonimizados). Antes
  // excluía también suspended/blocked/churned — un dueño moroso ni siquiera
  // podía loguearse a ver el aviso o pagar (provisionAndRouteStaff lo mandaba
  // a /onboarding como si no tuviera complejo, tenants.length === 0). Ahora
  // entra: bloqueado, el gate de (admin)/layout.tsx lo redirige a /suspended →
  // /reactivar; suspended, ve el panel en solo lectura.
  const sql = getWorkerSql()
  const rows = await sql<StaffTenantRow[]>`
    SELECT
      tsm.tenant_id    AS "tenantId",
      t.name           AS "tenantName",
      t.slug           AS "tenantSlug",
      tsm.role         AS role
    FROM tenant_staff_members tsm
    JOIN tenants t ON t.id = tsm.tenant_id
    WHERE tsm.staff_user_id = ${staffUserId}
      AND tsm.is_active = true
      AND t.status != 'deleted'
    ORDER BY tsm.created_at ASC
  `
  return rows
}

/**
 * ¿Tuvo acceso a algún complejo que ya no está activo para él (lo desactivaron)?
 * Distingue "dueño nuevo sin complejo" (→ onboarding) de "lo sacaron del equipo"
 * (→ /sin-acceso): mandar a un encargado desactivado a crear un complejo propio
 * no tiene sentido. Complejos `deleted` no cuentan (ya no existen).
 */
async function hasInactiveStaffMembership(staffUserId: string): Promise<boolean> {
  const rows = await getWorkerSql()`
    SELECT 1
    FROM tenant_staff_members tsm
    JOIN tenants t ON t.id = tsm.tenant_id
    WHERE tsm.staff_user_id = ${staffUserId}
      AND tsm.is_active = false
      AND t.status != 'deleted'
    LIMIT 1
  `
  return rows.length > 0
}

export async function setStaffTenantClaim(
  authUserId: string,
  tenantId: string,
  staffUserId: string,
): Promise<void> {
  const admin = createAdminClient()
  const { error } = await admin.auth.admin.updateUserById(authUserId, {
    app_metadata: { tenant_id: tenantId, role: 'admin', staff_user_id: staffUserId },
  })
  if (error) throw new Error(`Failed to set tenant claim: ${error.message}`)
}

async function getOrCreateStaffUser(
  email: string,
  firstName: string,
  lastName: string,
  phone: string | null = null,
  // Programa de referidos (B2): código CRUDO capturado en el alta, solo se
  // escribe en el INSERT — un login/confirmación posterior de una fila YA
  // existente (rama `existing.length > 0`) nunca lo toca.
  signupReferralCode: string | null = null,
): Promise<{ id: string }> {
  // Runs before any tenant_id is known (that's what it's resolving) — RLS on
  // staff_users/tenant_staff_members requires app.current_tenant_id, which
  // doesn't exist yet here. Needs a bypass-capable pool, same as background
  // jobs (CLAUDE.md: "Workers usan rol de servicio separado").
  const sql = getWorkerSql()
  const lower = email.toLowerCase()
  const existing = await sql<{ id: string }[]>`
    SELECT id FROM staff_users WHERE email = ${lower} LIMIT 1
  `
  if (existing.length > 0) return existing[0]
  const created = await sql<{ id: string }[]>`
    INSERT INTO staff_users (email, first_name, last_name, phone, signup_referral_code, email_verified_at)
    VALUES (${lower}, ${firstName}, ${lastName}, ${phone}, ${signupReferralCode}, now())
    RETURNING id
  `
  return created[0]
}

async function getStaffUserById(id: string): Promise<{ id: string } | null> {
  const sql = getWorkerSql()
  const rows = await sql<{ id: string }[]>`
    SELECT id FROM staff_users WHERE id = ${id} LIMIT 1
  `
  return rows[0] ?? null
}

/** Marca "ya entró": saca al invitado del estado "Invitación pendiente" en Equipo. */
export async function touchStaffLastLogin(staffUserId: string): Promise<void> {
  await getWorkerSql()`UPDATE staff_users SET last_login_at = NOW() WHERE id = ${staffUserId}`
}

/**
 * ¿El email ya pertenece a OTRO staff_user? Lo usa `updateUserEmailAction`
 * ANTES de pedirle el cambio a Supabase Auth — `staff_users.email` tiene
 * UNIQUE, así que sin este pre-check `syncStaffUserEmail` fallaría al
 * confirmar (el UPDATE violaría la constraint) con el usuario ya pensando
 * que el cambio quedó en curso.
 */
export async function isStaffEmailTaken(
  email: string,
  excludeStaffUserId: string,
): Promise<boolean> {
  const sql = getWorkerSql()
  const lower = email.trim().toLowerCase()
  const rows = await sql<{ id: string }[]>`
    SELECT id FROM staff_users WHERE email = ${lower} AND id != ${excludeStaffUserId} LIMIT 1
  `
  return rows.length > 0
}

/**
 * Sincroniza `staff_users.email` tras un cambio de email confirmado en
 * Supabase Auth (`type=email_change` en el callback). NO se llama al pedir el
 * cambio (`updateUserEmailAction`) — recién en la confirmación el email nuevo
 * es real; sincronizarlo antes dejaría el login roto con el email viejo
 * mientras la confirmación está pendiente.
 *
 * Confirmar el cambio prueba la casilla nueva (la doble confirmación de GoTrue),
 * así que de paso queda verificada y se descarta cualquier link pendiente.
 */
export async function syncStaffUserEmail(staffUserId: string, email: string): Promise<void> {
  const sql = getWorkerSql()
  const lower = email.trim().toLowerCase()
  await sql`
    UPDATE staff_users
    SET email = ${lower}, email_verified_at = now(), email_verify_token_hash = NULL
    WHERE id = ${staffUserId}`
}

/**
 * Única fuente de verdad de provisión + claims + ruteo del staff. Antes vivía
 * inline en el callback; ahora la invocan el callback (confirmación de alta,
 * type=signup) y `loginAction` (tras signInWithPassword). Graba EXACTAMENTE los
 * mismos claims (`staff_user_id`, `tenant_id`, `role`) y ejecuta `refreshSession`
 * — si no, el primer request entra sin claims y caen guards + RLS (riesgo R1/R3).
 */
export async function provisionAndRouteStaff(user: User): Promise<{ path: string }> {
  // Un vendedor nunca se provisiona como staff: sin este corte, el callback
  // (confirmación, cambio de mail o Google con intención de dueño) le grababa un
  // `staff_user_id` y lo mandaba a /onboarding a crear un complejo propio.
  if (isSellerAccount(user.app_metadata ?? {})) return { path: SELLER_HOME_PATH }

  const email = user.email
  if (!email) throw new Error('provisionAndRouteStaff: user without email')

  const userMeta: Record<string, unknown> = user.user_metadata ?? {}
  const meta: Record<string, unknown> = user.app_metadata ?? {}
  const givenName = typeof userMeta.given_name === 'string' ? userMeta.given_name : null
  const familyName = typeof userMeta.family_name === 'string' ? userMeta.family_name : null
  const firstNameMeta = typeof userMeta.first_name === 'string' ? userMeta.first_name : null
  const lastNameMeta = typeof userMeta.last_name === 'string' ? userMeta.last_name : null
  // Google trae `full_name`/`name` y a veces no `given_name`; el alta con mail manda `first_name`.
  const fullName =
    typeof userMeta.full_name === 'string'
      ? userMeta.full_name
      : typeof userMeta.name === 'string'
        ? userMeta.name
        : null
  const [fullFirst, ...fullRest] = fullName ? fullName.trim().split(/\s+/) : []
  const phoneMeta = typeof userMeta.phone === 'string' ? userMeta.phone : null
  const firstName = firstNameMeta ?? givenName ?? (fullFirst || null) ?? email.split('@')[0]
  const lastName = lastNameMeta ?? familyName ?? fullRest.join(' ')

  // Programa de referidos (B2): revalidado acá aunque `registerAction` ya lo
  // validó antes de mandarlo — `user_metadata` no es de confiar sin repreguntar,
  // es el mismo principio que aplica en cualquier otro borde de servidor. Un
  // valor roto se descarta en silencio, nunca bloquea el alta.
  const referralCodeMetaRaw =
    typeof userMeta.referral_code === 'string' ? userMeta.referral_code : null
  const signupReferralCode =
    referralCodeMetaRaw && referralCodeSchema.safeParse(referralCodeMetaRaw).success
      ? referralCodeMetaRaw
      : null

  // Resolución robusta: si el JWT ya trae `staff_user_id` (login/confirmación
  // previa), resolver por ESE id en vez de por email. Un cambio de email
  // confirmado (`type=email_change`) llega acá con `user.email` YA actualizado
  // en Supabase Auth pero, en el momento en que esto corre, `staff_users.email`
  // todavía tiene el email viejo (la sync ocurre en el callback, no acá) — si
  // se resolviera por email se creaba un staff_user huérfano sin tenants.
  // Fallback a email solo cuando no hay staff_user_id en metadata (alta nueva).
  const staffUserIdMeta = typeof meta.staff_user_id === 'string' ? meta.staff_user_id : null
  let ourStaff: { id: string }
  if (staffUserIdMeta) {
    const existing = await getStaffUserById(staffUserIdMeta)
    if (!existing) {
      throw new OrphanedStaffSessionError(staffUserIdMeta)
    }
    ourStaff = existing
  } else {
    ourStaff = await getOrCreateStaffUser(email, firstName, lastName, phoneMeta, signupReferralCode)
  }

  // F-024 (QA prod 2026-08-17): única señal de "esta invitación se completó
  // alguna vez" — `is_active` nace en `true` al invitar (actions.ts), así que
  // no distingue invitado-pendiente de activado. Mismo patrón que
  // `getOrCreatePlayer` en player.service.ts. Se corre en TODO login/alta de
  // staff (esta función es la única invocada por el callback y por
  // `loginAction`), así que también cubre la aceptación de la invitación.
  //
  // Con `force_password_change` (invitado que recién abrió el link, o reset del
  // SuperAdmin) todavía NO terminó: la marca la pone `resetPasswordAction` al
  // fijar la contraseña. Sin esto figuraba "Activo" sin tener contraseña.
  if (meta.force_password_change !== true) await touchStaffLastLogin(ourStaff.id)

  const tenants = await resolveStaffTenants(ourStaff.id)

  const supabase = await createClient()

  if (tenants.length === 0) {
    // Lo desactivaron de un complejo: no es un dueño nuevo, no va a onboarding.
    if (await hasInactiveStaffMembership(ourStaff.id)) return { path: '/sin-acceso' }

    // Set staff_user_id so they pass the layout checks, even without a tenant.
    const adminClient = createAdminClient()
    await adminClient.auth.admin.updateUserById(user.id, {
      app_metadata: { ...meta, staff_user_id: ourStaff.id },
    })
    await supabase.auth.refreshSession()
    track.auth('staff.onboarding', { staffUserId: ourStaff.id, tenantCount: 0 })
    return { path: '/onboarding' }
  }

  if (tenants.length === 1) {
    await setStaffTenantClaim(user.id, tenants[0].tenantId, ourStaff.id)
    // Force refresh so the new app_metadata.tenant_id appears in the next JWT.
    await supabase.auth.refreshSession()
    track.auth('staff.login', { staffUserId: ourStaff.id, tenantCount: 1 })
    return { path: '/dashboard' }
  }

  // N tenants → user picks one at /select-tenant (page + selectTenantAction set
  // the tenant_id claim and refresh the session before entering /dashboard).
  track.auth('staff.login', { staffUserId: ourStaff.id, tenantCount: tenants.length })
  return { path: '/select-tenant' }
}
