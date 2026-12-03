import { and, eq, sql } from 'drizzle-orm'
import { tenants, tenantSubscriptions, whatsappConnections } from '@/shared/db/schema'
import { insertAuditLog, insertSystemAuditLog } from '@/shared/db/audit'
import { withTenantContext, type Db, type DbTx } from '@/shared/db/client'
import { isFeatureEnabled } from '@/shared/feature-flags'
import { canTakeOnlineBookings } from '@/modules/tenants/tenant.lifecycle'
import { isUniqueViolation } from '@/shared/db/pg-errors'
import { logger } from '@/shared/lib/logger'
import { toWhatsappDigits } from '@/lib/whatsapp'
import {
  KapsoPlatformError,
  createKapsoSetupLink,
  ensureKapsoMessageWebhook,
  findKapsoCustomer,
  findOrCreateKapsoCustomer,
  getKapsoPhoneNumber,
  hasKapsoMessageWebhook,
  listKapsoPhoneNumbers,
} from '@/lib/kapso/platform'

/** Flag global en `false` (migración 096); se prende por complejo con un override. */
export const BOT_FEATURE_FLAG = 'whatsapp_bot'

/**
 * ¿El complejo está al día como para que el bot le conteste a sus clientes?
 * (P8). Mismo criterio que el portal público y las herramientas de reserva
 * (`canTakeOnlineBookings`): en `suspended` / `blocked` / `churned` / `deleted` y en
 * `canceled` con el período vencido el bot se calla y el mensaje queda para el
 * dueño en su celular, como cuando está apagado; en `past_due` y en `canceled`
 * con período vigente sigue contestando.
 *
 * UN solo helper para el turno y la ingesta: antes el corte miraba solo
 * "habilitado + conectado + flag" y un complejo moroso seguía consumiendo
 * respuestas pagas por TurnoGol. `tenants` es global; la suscripción está bajo
 * RLS, por eso se lee dentro del contexto del complejo. El período pago solo
 * cuenta cuando el estado es `canceled`.
 *
 * En `trial_expired` el bot se calla siempre: `canTakeOnlineBookings` ya lo cierra
 * (docs/decisions/2026-11-27-prueba-30-dias-y-precios.md).
 */
export async function isBotTenantOpen(tenantId: string, now: Date): Promise<boolean> {
  const [row] = await withTenantContext(tenantId, (tx) =>
    tx
      .select({ status: tenants.status, periodEnd: tenantSubscriptions.currentPeriodEnd })
      .from(tenants)
      .leftJoin(tenantSubscriptions, eq(tenantSubscriptions.tenantId, tenants.id))
      .where(eq(tenants.id, tenantId))
      .limit(1),
  )
  if (!row) return false
  return canTakeOnlineBookings(row.status, row.status === 'canceled' ? row.periodEnd : null, now)
}

export type WhatsappConnectionView = {
  displayPhoneNumber: string | null
  connected: boolean
  enabled: boolean
  ownerAlertPhone: string | null
}

/**
 * Estado del asistente de WhatsApp de un complejo: `null` si no tiene TurnoGol
 * Plus (flag `whatsapp_bot` apagado para él); si lo tiene, la conexión, que es
 * null mientras nunca conectó su número. El panel muestra la sección siempre que
 * esto no sea null.
 *
 * El flag se lee ANTES de abrir la transacción: su loader abre otra, y anidadas
 * cada render retiene dos conexiones de un pool web de 3.
 */
export async function getWhatsappPlusState(
  tenantId: string,
): Promise<{ connection: WhatsappConnectionView | null } | null> {
  if (!(await isFeatureEnabled(BOT_FEATURE_FLAG, tenantId))) return null
  const [row] = await withTenantContext(tenantId, (tx) =>
    tx
      .select({
        displayPhoneNumber: whatsappConnections.displayPhoneNumber,
        status: whatsappConnections.status,
        enabled: whatsappConnections.enabled,
        ownerAlertPhone: whatsappConnections.ownerAlertPhone,
      })
      .from(whatsappConnections)
      .where(eq(whatsappConnections.tenantId, tenantId))
      .limit(1),
  )
  if (!row) return { connection: null }
  return {
    connection: {
      displayPhoneNumber: row.displayPhoneNumber,
      connected: row.status === 'connected',
      enabled: row.enabled,
      ownerAlertPhone: row.ownerAlertPhone,
    },
  }
}

/** Prende o apaga el asistente. Devuelve false si el complejo no tiene conexión. */
export async function setWhatsappBotEnabled(
  tenantId: string,
  enabled: boolean,
  tx: DbTx,
): Promise<boolean> {
  const updated = await tx
    .update(whatsappConnections)
    .set({ enabled, updatedAt: new Date() })
    .where(eq(whatsappConnections.tenantId, tenantId))
    .returning({ id: whatsappConnections.id })
  return updated.length > 0
}

export type OwnerAlertPhoneError = 'sin_conexion' | 'telefono_invalido' | 'numero_del_asistente'

/** Tope de E.164, el mismo del CHECK de la migración 122. */
const MAX_PHONE_DIGITS = 15

/** Un móvil argentino son siempre 549 más 10 dígitos. */
const AR_MOBILE_DIGITS = 13

/**
 * Más estricto que armar un link: acá un dígito de menos manda los datos de un
 * jugador a otro número, o a ninguno, sin que nadie se entere.
 */
function isCompletePhone(digits: string): boolean {
  if (digits.startsWith('54')) return digits.length === AR_MOBILE_DIGITS
  // Ningún código de país empieza con 0. Los de +1 son 11 dígitos con área que
  // no arranca en 0 ni 1: "+11 2345 6789" y "+9 11 2345 6789" son porteños con
  // un + de más.
  if (digits.startsWith('0') || /^911\d{8}$/.test(digits)) return false
  if (digits.startsWith('1')) return /^1[2-9]\d{9}$/.test(digits)
  return digits.length <= MAX_PHONE_DIGITS
}

/**
 * Guarda (o borra, con el texto vacío) el WhatsApp donde el dueño recibe las
 * derivaciones. Se guarda `+<dígitos>`: sin el `+`, al mandar la alerta un número
 * de otro país se releería como argentino y los datos del jugador irían a un
 * tercero. El audit no lleva el número.
 */
export async function setWhatsappOwnerAlertPhone(
  tenantId: string,
  raw: string,
  actorId: string,
): Promise<{ ok: true; phone: string | null } | { ok: false; error: OwnerAlertPhoneError }> {
  const typed = raw.trim()
  const digits = toWhatsappDigits(typed)
  if (typed && (!digits || !isCompletePhone(digits))) {
    return { ok: false, error: 'telefono_invalido' }
  }
  const phone = digits ? `+${digits}` : null

  return withTenantContext(tenantId, async (tx) => {
    const [connection] = await tx
      .select({ displayPhoneNumber: whatsappConnections.displayPhoneNumber })
      .from(whatsappConnections)
      .where(eq(whatsappConnections.tenantId, tenantId))
      .limit(1)
    if (!connection) return { ok: false as const, error: 'sin_conexion' as const }
    // Un número no puede mandarse un WhatsApp a sí mismo: la alerta no llegaría.
    if (digits && toWhatsappDigits(connection.displayPhoneNumber) === digits) {
      return { ok: false as const, error: 'numero_del_asistente' as const }
    }
    await tx
      .update(whatsappConnections)
      .set({ ownerAlertPhone: phone, updatedAt: new Date() })
      .where(eq(whatsappConnections.tenantId, tenantId))
    await insertAuditLog(tx, {
      tenantId,
      actorId,
      actorType: 'staff',
      action: 'whatsapp.alert_phone_updated',
      resourceType: 'tenant',
      resourceId: tenantId,
      metadata: { removed: phone === null },
    })
    return { ok: true as const, phone }
  })
}

export type WhatsappConnectError =
  'kapso_no_disponible' | 'numero_de_otro_complejo' | 'conexion_incompleta' | KapsoSetupError

/** Lo que Kapso pone en `error_code` al volver de un setup link fallido, en nuestro código. */
const KAPSO_SETUP_ERRORS = {
  facebook_auth_failed: 'facebook_cancelado',
  phone_verification_failed: 'numero_no_verificado',
  waba_limit_reached: 'limite_de_cuentas',
  token_exchange_failed: 'meta_fallo',
  link_expired: 'link_vencido',
  already_used: 'link_usado',
} as const

type KapsoSetupError = (typeof KAPSO_SETUP_ERRORS)[keyof typeof KAPSO_SETUP_ERRORS]

/**
 * El `error_code` de Kapso, traducido. Uno desconocido (o ninguno) es
 * `conexion_incompleta`: el query string nunca llega tal cual a la pantalla.
 */
export function connectErrorFromKapso(code: string | undefined): WhatsappConnectError {
  return code && Object.hasOwn(KAPSO_SETUP_ERRORS, code)
    ? KAPSO_SETUP_ERRORS[code as keyof typeof KAPSO_SETUP_ERRORS]
    : 'conexion_incompleta'
}

type Tenant = { id: string; name: string }

const CALLBACK_PATH = '/api/whatsapp/connect/callback'
const WEBHOOK_PATH = '/api/webhooks/whatsapp'

/** Un fallo de Kapso (caído, timeout, sin configurar) es "no disponible"; lo demás es un bug. */
function kapsoDown(
  tenantId: string,
  step: string,
  err: unknown,
): { ok: false; error: 'kapso_no_disponible' } {
  if (!(err instanceof KapsoPlatformError)) throw err
  logger.error('whatsapp connect: Kapso falló', {
    module: 'whatsapp-connect',
    tenantId,
    step,
    status: err.status,
    error: err.message,
  })
  return { ok: false, error: 'kapso_no_disponible' }
}

/**
 * Link de Kapso para que el dueño conecte su número (coexistencia). Si Kapso ya
 * tiene un número de coexistencia de este complejo (el dueño lo desconectó, o
 * Meta), el link lo reconecta: uno común lo cuenta como un número más y choca
 * con el tope de números del plan de Kapso.
 */
export async function startWhatsappConnect(
  tenant: Tenant,
): Promise<{ ok: true; url: string } | { ok: false; error: 'kapso_no_disponible' }> {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL
  if (!appUrl) {
    logger.error('whatsapp connect: falta NEXT_PUBLIC_APP_URL', {
      module: 'whatsapp-connect',
      tenantId: tenant.id,
    })
    return { ok: false, error: 'kapso_no_disponible' }
  }
  const successUrl = new URL(CALLBACK_PATH, appUrl)
  const failureUrl = new URL(CALLBACK_PATH, appUrl)
  failureUrl.searchParams.set('fallo', '1')

  try {
    const customer = await findOrCreateKapsoCustomer({ externalId: tenant.id, name: tenant.name })
    const existing = (await listKapsoPhoneNumbers(customer.id)).find((n) => n.isCoexistence)
    const link = await createKapsoSetupLink(customer.id, {
      successUrl: successUrl.toString(),
      failureUrl: failureUrl.toString(),
      ...(existing?.displayPhoneNumber && { reconnectPhoneNumber: existing.displayPhoneNumber }),
    })
    return { ok: true, url: link.url }
  } catch (err) {
    return kapsoDown(tenant.id, 'start', err)
  }
}

/**
 * Registra el número que el dueño acaba de conectar: verifica que sea de SU
 * cliente de Kapso y en coexistencia, suscribe el webhook y recién ahí guarda la
 * fila (con el webhook caído, una fila `connected` sería un bot mudo sin aviso).
 * La primera conexión deja el asistente apagado (lo prende el dueño); al
 * reconectar, aunque sea otro número, `enabled` queda como estaba (decisión de
 * Lazar, 2026-10-22).
 *
 * El audit `whatsapp.connected` va en la misma transacción que la fila: lo dejan
 * igual el callback de Kapso y el "Ya lo conecté".
 */
export async function registerWhatsappConnection(
  tenant: Tenant,
  phoneNumberId: string,
  actorId: string,
): Promise<{ ok: true } | { ok: false; error: WhatsappConnectError }> {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL
  const secret = process.env.KAPSO_WEBHOOK_SECRET
  if (!appUrl || !secret) {
    logger.error('whatsapp connect: falta NEXT_PUBLIC_APP_URL o KAPSO_WEBHOOK_SECRET', {
      module: 'whatsapp-connect',
      tenantId: tenant.id,
    })
    return { ok: false, error: 'kapso_no_disponible' }
  }

  let number: Awaited<ReturnType<typeof getKapsoPhoneNumber>>
  try {
    const customer = await findKapsoCustomer(tenant.id)
    if (!customer) return { ok: false, error: 'conexion_incompleta' }
    number = await getKapsoPhoneNumber(phoneNumberId)
    if (!number || number.customerId !== customer.id || !number.isCoexistence) {
      return { ok: false, error: 'conexion_incompleta' }
    }
    await ensureKapsoMessageWebhook({
      phoneNumberId: number.phoneNumberId,
      url: new URL(WEBHOOK_PATH, appUrl).toString(),
      secret,
    })
  } catch (err) {
    return kapsoDown(tenant.id, 'register', err)
  }

  const assistantDigits = toWhatsappDigits(number.displayPhoneNumber)
  try {
    await withTenantContext(tenant.id, async (tx) => {
      await tx
        .insert(whatsappConnections)
        .values({
          tenantId: tenant.id,
          provider: 'kapso',
          phoneNumberId: number.phoneNumberId,
          wabaId: number.businessAccountId,
          displayPhoneNumber: number.displayPhoneNumber,
          status: 'connected',
          enabled: false,
        })
        .onConflictDoUpdate({
          target: whatsappConnections.tenantId,
          set: {
            phoneNumberId: number.phoneNumberId,
            wabaId: number.businessAccountId,
            displayPhoneNumber: number.displayPhoneNumber,
            status: 'connected',
            updatedAt: new Date(),
            // Si el asistente pasa a ser el número de avisos, ese aviso se borra:
            // un número no se manda mensajes a sí mismo.
            ...(assistantDigits && {
              ownerAlertPhone: sql`NULLIF(${whatsappConnections.ownerAlertPhone}, ${`+${assistantDigits}`})`,
            }),
          },
        })
      await insertAuditLog(tx, {
        tenantId: tenant.id,
        actorId,
        actorType: 'staff',
        action: 'whatsapp.connected',
        resourceType: 'tenant',
        resourceId: tenant.id,
        metadata: { phoneNumberId: number.phoneNumberId },
      })
    })
  } catch (err) {
    if (isUniqueViolation(err, 'phone_number_id')) {
      logger.error('whatsapp connect: el número ya es de otro complejo', {
        module: 'whatsapp-connect',
        tenantId: tenant.id,
        phoneNumberId: number.phoneNumberId,
      })
      return { ok: false, error: 'numero_de_otro_complejo' }
    }
    throw err
  }
  return { ok: true }
}

/** "Ya lo conecté": busca el número coexistente del complejo en Kapso y lo registra. */
export async function findAndRegisterWhatsappConnection(
  tenant: Tenant,
  actorId: string,
): Promise<{ ok: true } | { ok: false; error: WhatsappConnectError }> {
  let phoneNumberId: string | undefined
  try {
    const customer = await findKapsoCustomer(tenant.id)
    if (!customer) return { ok: false, error: 'conexion_incompleta' }
    phoneNumberId = (await listKapsoPhoneNumbers(customer.id)).find(
      (n) => n.isCoexistence,
    )?.phoneNumberId
  } catch (err) {
    return kapsoDown(tenant.id, 'find', err)
  }
  if (!phoneNumberId) return { ok: false, error: 'conexion_incompleta' }
  return registerWhatsappConnection(tenant, phoneNumberId, actorId)
}

/** Caídas que se arreglan volviendo a conectar el número desde Ajustes. */
export type WhatsappDisconnectCause = 'desconectado' | 'sin_acceso' | 'no_existe'

type ConnectionRef = { tenantId: string; phoneNumberId: string }

/**
 * CAS sobre el estado de la conexión + su audit, en una transacción. Compara
 * también el número: si el dueño reconectó otro en el medio, no se pisa.
 */
async function flipConnectionStatus(
  db: Db,
  conn: ConnectionRef,
  from: 'connected' | 'disconnected',
  audit: { action: string; metadata: Record<string, unknown> },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const updated = await tx
      .update(whatsappConnections)
      .set({ status: from === 'connected' ? 'disconnected' : 'connected', updatedAt: new Date() })
      .where(
        and(
          eq(whatsappConnections.tenantId, conn.tenantId),
          eq(whatsappConnections.phoneNumberId, conn.phoneNumberId),
          eq(whatsappConnections.status, from),
        ),
      )
      .returning({ id: whatsappConnections.id })
    if (updated.length === 0) return false
    await insertSystemAuditLog(tx, {
      tenantId: conn.tenantId,
      action: audit.action,
      resourceType: 'tenant',
      resourceId: conn.tenantId,
      metadata: { phoneNumberId: conn.phoneNumberId, ...audit.metadata },
    })
    return true
  })
}

/**
 * El monitor encontró el número caído: pasa a `disconnected`, que es lo que
 * Ajustes le muestra al dueño (con "Volver a conectar") y lo que la ingesta y el
 * turno ya tratan como apagado. `db` es el pool worker. Devuelve si cambió.
 */
export function markWhatsappDisconnected(
  db: Db,
  conn: ConnectionRef,
  cause: WhatsappDisconnectCause,
): Promise<boolean> {
  return flipConnectionStatus(db, conn, 'connected', {
    action: 'whatsapp.disconnected',
    metadata: { cause },
  })
}

/**
 * Un número que el monitor había marcado caído volvió a dar sano (Meta lo
 * reconectó): vuelve a `connected` sin que el dueño entre a Ajustes. Solo si
 * nuestro webhook sigue suscrito: sin él, `connected` sería un bot mudo, y ahí
 * conviene que el dueño reconecte (eso lo vuelve a suscribir). Puede tirar
 * `KapsoPlatformError`.
 */
export async function restoreWhatsappConnection(db: Db, conn: ConnectionRef): Promise<boolean> {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL
  if (!appUrl) return false
  const subscribed = await hasKapsoMessageWebhook({
    phoneNumberId: conn.phoneNumberId,
    url: new URL(WEBHOOK_PATH, appUrl).toString(),
  })
  if (!subscribed) return false
  return flipConnectionStatus(db, conn, 'disconnected', {
    action: 'whatsapp.reconnected',
    metadata: {},
  })
}
