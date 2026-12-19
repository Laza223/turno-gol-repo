import { eq } from 'drizzle-orm'
import type { Db } from '@/shared/db/client'
import { opsAlerts, tenants, whatsappConnections } from '@/shared/db/schema'
import { isFeatureEnabled } from '@/shared/feature-flags'
import { logger } from '@/shared/lib/logger'
import { artDateOf } from '@/shared/time/art-date'
import { formatDayHeader } from '@/lib/format'
import {
  getKapsoPhoneNumber,
  getKapsoPhoneNumberHealth,
  KapsoPlatformError,
  type KapsoNumberHealth,
} from '@/lib/kapso/platform'
import {
  BOT_FEATURE_FLAG,
  markWhatsappDisconnected,
  restoreWhatsappConnection,
  type WhatsappDisconnectCause,
} from '@/modules/whatsapp-bot/whatsapp-bot.connection'
import { KAPSO_PLAN, kapsoCycleWindow } from './kapso-plan'
import { artHourKey, sendOpsAlerts, type OpsAlert } from './ops-alerts.service'
import {
  countBotErrorPaused,
  countInboundBacklog,
  countSignatureRejectionMinutes,
  getCycleMessageTotal,
  listSilentNumbers,
  type SilentNumber,
} from './whatsapp-monitor.service'
import { SILENCE_ALERT_OPEN_HOURS } from './whatsapp-silence'

/**
 * Alertas por mail al dueño sobre el bot de WhatsApp (cron `whatsapp-ops-alerts`,
 * cada 5 min). Sin datos personales: conteos y, en el número caído, el nombre
 * del complejo.
 *
 * El envío y el dedupe por clave (`ops_alerts`, migr. 097) son del canal de ops:
 * `ops-alerts.service.ts`. Diseño del número caído:
 * docs/superpowers/specs/2026-10-23-whatsapp-desconectado-design.md.
 */

const KAPSO_WARN_RATIO = 0.8
/** Un entrante sin procesar de hace más que esto ya es una cola trabada, no un turno lento. */
const BACKLOG_ALERT_MINUTES = 5

type OpsSnapshot = {
  now: Date
  cycleTotal: number
  backlog: number
  botErrorPaused: number
  /** Arranque del ciclo de Kapso. Si falta, el del plan vigente. */
  anchor?: Date
}

/** Qué alertas corresponden a esta foto. Pura: el dedupe y el envío van aparte. */
export function pickOpsAlerts(s: OpsSnapshot): OpsAlert[] {
  const alerts: OpsAlert[] = []
  // Clave por ciclo de Kapso: un aviso de cada nivel hasta que el cupo se reinicia.
  const cycle = kapsoCycleWindow(s.now, s.anchor)
  const limit = KAPSO_PLAN.messagesPerCycle
  const resetDay = formatDayHeader(artDateOf(cycle.toUtc))

  if (s.cycleTotal >= limit) {
    alerts.push({
      key: `kapso-100:${cycle.startDay}`,
      subject: 'Bot de WhatsApp: se alcanzó el cupo de mensajes de Kapso',
      lines: [
        `En este ciclo ya van ${s.cycleTotal} mensajes y el plan de Kapso incluye ${limit}. El cupo se reinicia el ${resetDay}.`,
        'Hasta entonces el bot puede dejar de enviar o recibir mensajes. Conviene pasar a un plan con más cupo.',
      ],
    })
  } else if (s.cycleTotal >= limit * KAPSO_WARN_RATIO) {
    alerts.push({
      key: `kapso-80:${cycle.startDay}`,
      subject: 'Bot de WhatsApp: llegó al 80% del cupo de mensajes de Kapso',
      lines: [
        `En este ciclo ya van ${s.cycleTotal} de ${limit} mensajes del plan. El cupo se reinicia el ${resetDay}.`,
        'El conteo sale de nuestros registros y suele quedar por debajo del de Kapso: el número real puede ser mayor.',
      ],
    })
  }

  if (s.backlog > 0) {
    alerts.push({
      key: `backlog:${artHourKey(s.now)}`,
      subject: 'Bot de WhatsApp: hay mensajes sin contestar',
      lines: [
        `Hay ${s.backlog} mensajes de jugadores sin procesar hace más de ${BACKLOG_ALERT_MINUTES} minutos.`,
        'Puede ser que el worker esté caído o que falte una clave del bot.',
      ],
    })
  }

  if (s.botErrorPaused > 0) {
    alerts.push({
      key: `bot-error:${artHourKey(s.now)}`,
      subject: 'Bot de WhatsApp: el bot falló y pausó conversaciones',
      lines: [
        `Hay ${s.botErrorPaused} conversaciones pausadas porque el bot tuvo un error.`,
        'Mientras estén pausadas, las atiende una persona del complejo.',
      ],
    })
  }

  return alerts
}

/** Rechazos de firma: minutos distintos con 401 en la ventana (REQUIERE INPUT: 3 en 15 min). */
export const SIGNATURE_ALERT_MINUTES = 3
const SIGNATURE_WINDOW_MINUTES = 15

/**
 * Un número conectado y prendido sin entrantes durante horas de horario abierto.
 * Cubre lo que las demás alertas no ven: un mensaje que nunca llega. Pura.
 */
export function pickSilenceAlerts(silent: readonly SilentNumber[], now: Date): OpsAlert[] {
  return silent.map((n) => ({
    key: `wa-sin-entrantes:${n.tenantId}:${artDateOf(now)}`,
    subject: `WhatsApp de ${n.tenantName}: hace horas que no llega ningún mensaje`,
    lines: [
      `El número está conectado y el asistente prendido, pero no entró ningún mensaje en las últimas ${SILENCE_ALERT_OPEN_HOURS} horas de horario del complejo.`,
      'Puede ser que nadie haya escrito, o que los mensajes no estén llegando: el secreto del webhook mal cargado, el número sin registrar en la Cloud API o el webhook pausado en Kapso.',
      'Mandá un mensaje de prueba al número para descartarlo.',
    ],
  }))
}

/** Rechazos de firma sostenidos: Kapso manda eventos y los descartamos con 401. Pura. */
export function pickSignatureAlerts(rejectionMinutes: number, now: Date): OpsAlert[] {
  if (rejectionMinutes < SIGNATURE_ALERT_MINUTES) return []
  return [
    {
      key: `wa-firma-rechazada:${artHourKey(now)}`,
      subject: 'Bot de WhatsApp: el webhook está rechazando los mensajes',
      lines: [
        `En los últimos ${SIGNATURE_WINDOW_MINUTES} minutos rechazamos con 401 los eventos de Kapso en ${rejectionMinutes} minutos distintos: la firma no coincide.`,
        'Mientras tanto el bot no recibe nada. Casi seguro es KAPSO_WEBHOOK_SECRET distinto en Vercel y en Kapso: hay que dejar el mismo valor de los dos lados.',
      ],
    },
  ]
}

async function silentWithFlag(db: Db, now: Date): Promise<SilentNumber[]> {
  const silent = await listSilentNumbers(db, now)
  const on = await Promise.all(silent.map((n) => isFeatureEnabled(BOT_FEATURE_FLAG, n.tenantId)))
  return silent.filter((_, i) => on[i])
}

type NumberDownCause = WhatsappDisconnectCause | 'bloqueado' | 'otro'

type NumberVerdict =
  | { kind: 'ok' | 'degraded' | 'unknown' }
  | { kind: 'down'; cause: NumberDownCause }

/**
 * Qué le pasa al número según Kapso. `null` es un 404: Kapso ya no lo tiene.
 * Los checks se miran antes que el `status` general: no se confía en que Kapso
 * los refleje siempre ahí. `degraded` (por ejemplo, el nombre visible sin
 * aprobar) no es caído: el bot sigue contestando dentro de la ventana de 24 h.
 */
export function classifyNumberHealth(h: KapsoNumberHealth | null): NumberVerdict {
  if (!h) return { kind: 'down', cause: 'no_existe' }
  if (h.connection === 'DISCONNECTED') return { kind: 'down', cause: 'desconectado' }
  if (h.accessOk === false) return { kind: 'down', cause: 'sin_acceso' }
  if (h.messaging === 'BLOCKED') return { kind: 'down', cause: 'bloqueado' }
  if (h.status === 'unhealthy') return { kind: 'down', cause: 'otro' }
  if (h.status === 'error') return { kind: 'unknown' }
  return { kind: h.status === 'degraded' ? 'degraded' : 'ok' }
}

const RECONNECT_FIX = 'Hay que volver a conectar el número desde Ajustes > Asistente de WhatsApp.'

const DOWN_COPY: Record<NumberDownCause, { short: string; what: string; fix: string }> = {
  desconectado: {
    short: 'el número se desconectó',
    what: 'El número se desconectó de WhatsApp.',
    fix: RECONNECT_FIX,
  },
  sin_acceso: {
    short: 'Kapso perdió el acceso al número',
    what: 'Kapso perdió el acceso al número: el permiso de Meta venció o se revocó.',
    fix: RECONNECT_FIX,
  },
  no_existe: {
    short: 'Kapso ya no tiene el número',
    what: 'Kapso ya no tiene el número: lo sacaron del proyecto o Meta lo dio de baja.',
    fix: RECONNECT_FIX,
  },
  bloqueado: {
    short: 'Meta frenó los envíos',
    what: 'Meta frenó los envíos del número: puede ser el saldo de Kapso, el medio de pago o una restricción de la cuenta.',
    fix: 'Revisá el saldo de Kapso y la cuenta en Meta.',
  },
  otro: {
    short: 'el número tiene un problema',
    what: 'El número tiene un problema. El detalle está en Kapso.',
    fix: 'Revisá el número en el panel de Kapso.',
  },
}

/** Bloqueado u otro no se arreglan reconectando: la conexión queda como está. */
function isDisconnectCause(cause: NumberDownCause): cause is WhatsappDisconnectCause {
  return cause === 'desconectado' || cause === 'sin_acceso' || cause === 'no_existe'
}

function numberDownAlert(
  n: { tenantId: string; tenantName: string; enabled: boolean },
  cause: NumberDownCause,
  now: Date,
): OpsAlert {
  const copy = DOWN_COPY[cause]
  return {
    key: `wa-numero-caido:${n.tenantId}:${artDateOf(now)}`,
    subject: `WhatsApp de ${n.tenantName}: ${copy.short}`,
    lines: [
      copy.what,
      n.enabled
        ? 'El asistente está prendido: sus clientes no reciben respuesta.'
        : 'El asistente está apagado, así que hoy no se nota.',
      copy.fix,
    ],
  }
}

type BlindReason = 'sin_clave' | 'clave' | 'forma'

const BLIND_LINE: Record<BlindReason, string> = {
  sin_clave: 'Falta KAPSO_API_KEY en el worker.',
  clave:
    'Kapso rechazó la clave (KAPSO_API_KEY). Con la clave rechazada el bot tampoco puede mandar mensajes.',
  forma: 'Kapso devolvió una respuesta que no entendemos: puede que haya cambiado el formato.',
}

/** Sin esto, un monitor que no puede mirar quedaría callado igual que uno que no encuentra nada. */
function blindAlert(reason: BlindReason, now: Date): OpsAlert {
  return {
    key: `kapso-health:${artDateOf(now)}`,
    subject: 'No pudimos revisar los números de WhatsApp',
    lines: [
      BLIND_LINE[reason],
      'Mientras tanto no nos enteramos si se cae el número de algún complejo.',
    ],
  }
}

/** Menos de 5 por segundo: el límite de Kapso para el health es 5/s y 60/min por proyecto. */
const HEALTH_PAUSE_MS = 250

/**
 * Tantos timeouts o errores de red seguidos son Kapso caído o la red del worker:
 * con 10 s por timeout, seguir solo estira el tick. El próximo tick reintenta.
 */
const MAX_NETWORK_FAILS = 3

/**
 * Hasta dónde una lectura caída confirma a la anterior: tres ticks de 5 min, así
 * uno o dos en el medio que no pudieron mirar (error o red) no la pierden.
 */
const SUSPICION_WINDOW_MS = 15 * 60_000

type NumberToCheck = Awaited<ReturnType<typeof listNumbersToCheck>>[number]

async function listNumbersToCheck(db: Db) {
  return db
    .select({
      tenantId: whatsappConnections.tenantId,
      tenantName: tenants.name,
      phoneNumberId: whatsappConnections.phoneNumberId,
      status: whatsappConnections.status,
      enabled: whatsappConnections.enabled,
    })
    .from(whatsappConnections)
    .innerJoin(tenants, eq(tenants.id, whatsappConnections.tenantId))
}

/** Sin migración: la sospecha es una clave más de `ops_alerts`, que ya purga a los 90 días. */
function suspicionKey(n: NumberToCheck): string {
  return `wa-sospecha:${n.tenantId}:${n.phoneNumberId}`
}

/**
 * Una sola lectura caída no alcanza para avisar ni para desconectar: puede ser un
 * corte de segundos de Meta, y con `disconnected` la ingesta descarta los
 * entrantes. La primera deja la sospecha y la confirma la siguiente dentro de la
 * ventana. Un `disconnected` ya se había confirmado.
 */
async function isDownConfirmed(db: Db, n: NumberToCheck, now: Date): Promise<boolean> {
  if (n.status === 'disconnected') return true
  const key = suspicionKey(n)
  const [prev] = await db
    .select({ at: opsAlerts.createdAt })
    .from(opsAlerts)
    .where(eq(opsAlerts.key, key))
  await db
    .insert(opsAlerts)
    .values({ key, createdAt: now })
    .onConflictDoUpdate({ target: opsAlerts.key, set: { createdAt: now } })
  return prev !== undefined && now.getTime() - prev.at.getTime() <= SUSPICION_WINDOW_MS
}

async function clearSuspicion(db: Db, n: NumberToCheck): Promise<void> {
  await db.delete(opsAlerts).where(eq(opsAlerts.key, suspicionKey(n)))
}

/**
 * Un `degraded` (nombre visible sin aprobar, negocio sin verificar) dura días y
 * no es accionable: loguearlo en cada tick son 288 líneas por día y por número.
 * Una por día; `ops_alerts` ya purga a los 90 días.
 */
async function claimDegradedLog(db: Db, n: NumberToCheck, now: Date): Promise<boolean> {
  const claimed = await db
    .insert(opsAlerts)
    .values({ key: `wa-degradado:${n.tenantId}:${n.phoneNumberId}:${artDateOf(now)}` })
    .onConflictDoNothing()
    .returning({ key: opsAlerts.key })
  return claimed.length > 0
}

/**
 * Consulta la salud de cada número con TurnoGol Plus (con el asistente prendido
 * o no: un número caído es un bot mudo el día que lo prendan) y arma los mails.
 * Además mueve el estado de la conexión: caído por desconexión, acceso o 404 →
 * `disconnected`; un `disconnected` que vuelve a dar sano → `connected`. Caído
 * cuenta recién con dos lecturas seguidas (`isDownConfirmed`).
 *
 * Un error de Kapso no es un número caído: se loguea y el próximo tick reintenta.
 * Las excepciones son la clave rechazada y una respuesta ilegible, que dejan al
 * monitor ciego para todos los números: cortan el tick y avisan una vez por día.
 * Un 429 o `MAX_NETWORK_FAILS` errores de red seguidos cortan sin mail.
 */
async function checkNumbersHealth(db: Db, now: Date): Promise<OpsAlert[]> {
  const all = await listNumbersToCheck(db)
  const plus = await Promise.all(all.map((n) => isFeatureEnabled(BOT_FEATURE_FLAG, n.tenantId)))
  const numbers = all.filter((_, i) => plus[i])
  if (numbers.length === 0) return []
  if (!process.env.KAPSO_API_KEY) return [blindAlert('sin_clave', now)]

  const alerts: OpsAlert[] = []
  let networkFails = 0
  for (const [i, n] of numbers.entries()) {
    if (i > 0) await new Promise((r) => setTimeout(r, HEALTH_PAUSE_MS))
    const log = { module: 'super-admin', tenantId: n.tenantId, phoneNumberId: n.phoneNumberId }
    let health: KapsoNumberHealth | null
    try {
      health = await getKapsoPhoneNumberHealth(n.phoneNumberId)
      // Un 404 del health es "Kapso ya no lo tiene" solo si el número tampoco
      // aparece. Si aparece, cambió la API: desconectar callaría a todos los bots.
      if (!health && (await getKapsoPhoneNumber(n.phoneNumberId))) {
        return [...alerts, blindAlert('forma', now)]
      }
    } catch (err) {
      if (!(err instanceof KapsoPlatformError)) throw err
      if (err.status === 401 || err.status === 403) return [...alerts, blindAlert('clave', now)]
      if (err.status >= 200 && err.status < 300) return [...alerts, blindAlert('forma', now)]
      logger.warn('whatsapp: falló la consulta de salud a Kapso', {
        ...log,
        status: err.status,
        error: err.message,
      })
      networkFails = err.status === 0 ? networkFails + 1 : 0
      // 429: el límite es por proyecto, seguir solo suma rechazos. El próximo tick sigue.
      if (err.status === 429 || networkFails === MAX_NETWORK_FAILS) {
        logger.warn('whatsapp: se corta la revisión de los números hasta el próximo tick', {
          module: 'super-admin',
          status: err.status,
          unchecked: numbers.length - i - 1,
        })
        return alerts
      }
      continue
    }
    networkFails = 0

    const verdict = classifyNumberHealth(health)
    if (verdict.kind === 'unknown') logger.warn('whatsapp: Kapso no pudo revisar el número', log)
    // Aparte: si falla la base con este número, el resto del tick sigue. El mail
    // va antes que la escritura del estado: si esa falla, sale igual.
    try {
      if (verdict.kind === 'degraded' && (await claimDegradedLog(db, n, now))) {
        logger.info('whatsapp: número degradado', { ...log, failing: health?.failingChecks })
      }
      if (verdict.kind === 'down') {
        if (!(await isDownConfirmed(db, n, now))) {
          logger.info('whatsapp: número caído, se confirma en el próximo tick', {
            ...log,
            cause: verdict.cause,
          })
          continue
        }
        alerts.push(numberDownAlert(n, verdict.cause, now))
      }
      await syncConnectionStatus(db, n, verdict, log)
    } catch (err) {
      logger.error('whatsapp: no se pudo guardar el estado del número', {
        ...log,
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }
  return alerts
}

/**
 * Caído (ya confirmado) por desconexión, acceso o 404 → `disconnected`; un
 * `disconnected` que vuelve a dar sano → `connected`. `n.status` es la foto del
 * principio del tick: el CAS de cada lado es el que evita pisar una reconexión
 * del dueño.
 */
async function syncConnectionStatus(
  db: Db,
  n: NumberToCheck,
  verdict: NumberVerdict,
  log: Record<string, unknown>,
): Promise<void> {
  if (verdict.kind === 'down') {
    const { cause } = verdict
    if (
      n.status === 'connected' &&
      isDisconnectCause(cause) &&
      (await markWhatsappDisconnected(db, n, cause))
    ) {
      logger.warn('whatsapp: número caído, se marca desconectado', { ...log, cause })
      // Si el dueño reconecta enseguida, una lectura vieja del cache de Kapso
      // (3 min) tiene que volver a confirmarse antes de desconectarlo de nuevo.
      await clearSuspicion(db, n)
    }
    return
  }
  if (verdict.kind === 'unknown') return
  await clearSuspicion(db, n)
  if (n.status === 'disconnected' && (await restoreWhatsappConnection(db, n))) {
    logger.info('whatsapp: el número volvió, se marca conectado', log)
  }
}

/**
 * Un tick del cron. `db` es el pool worker: tablas cross-tenant y `ops_alerts` deny-all.
 * `anchor` existe para los tests: fijan uno propio y no dependen del plan vigente.
 */
export async function runWhatsappOpsAlerts(
  db: Db,
  now: Date = new Date(),
  anchor: Date = KAPSO_PLAN.cycleAnchor,
): Promise<void> {
  const link = { path: '/super-admin/whatsapp', label: 'Abrir el monitor del bot' }
  const [cycleTotal, backlog, botErrorPaused] = await Promise.all([
    getCycleMessageTotal(db, now, anchor),
    countInboundBacklog(db, BACKLOG_ALERT_MINUTES),
    countBotErrorPaused(db),
  ])
  // 100% y 80% en el mismo tick ya se resolvieron en `pickOpsAlerts`: un solo mail.
  await sendOpsAlerts(db, pickOpsAlerts({ now, cycleTotal, backlog, botErrorPaused, anchor }), link)
  // Lo que deja de llegar: no hay mensaje guardado que lo cuente.
  const [silent, rejections] = await Promise.all([
    silentWithFlag(db, now),
    countSignatureRejectionMinutes(db, SIGNATURE_WINDOW_MINUTES),
  ])
  await sendOpsAlerts(
    db,
    [...pickSilenceAlerts(silent, now), ...pickSignatureAlerts(rejections, now)],
    link,
  )
  // Después de las de conteo: si Kapso tarda o falla, esas ya salieron.
  await sendOpsAlerts(db, await checkNumbersHealth(db, now), link)
}
