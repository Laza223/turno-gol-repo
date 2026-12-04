import { sql, type SQL } from 'drizzle-orm'
import { withDisposableWorkerDb, type Db } from '@/shared/db/client'
import { artDateOf, artDayRangeUtc } from '@/shared/time/art-date'
import { KAPSO_PLAN, kapsoCycleWindow, projectCycle } from './kapso-plan'
import { isInboundSilent, type OpeningHoursMap } from './whatsapp-silence'

/**
 * Monitor del bot de WhatsApp para el dueño (`/super-admin/whatsapp`) y base del
 * cron de alertas. Todo es conteo y timestamps: jamás cuerpos de mensaje,
 * teléfonos ni nombres de contactos (Ley 25.326).
 *
 * Lecturas cross-tenant con el pool worker (BYPASSRLS), por un cliente
 * descartable como el del dashboard. Las fechas van como literal y no como
 * parámetro por el mismo motivo que `getMrrCents` (dashboard.service.ts): con
 * `prepare: false` una query con parámetros puede quedar colgada en el pooler.
 */

/**
 * Precio de OpenAI gpt-6.2-sol en USD por millón de tokens (hasta 272K input):
 * input $2.00, cached input $0.10, output $10.00.
 */
const GPT_6_2_SOL_USD_PER_MTOK = { input: 2.0, cached: 0.1, output: 10.0 } as const

const DAY_MS = 24 * 3600_000
const MONTHLY_READ_TIMEOUT_MS = 10_000

type TokenCounts = { input: number; cached: number; output: number }

/** Gasto estimado del modelo a partir de los tokens guardados. */
export function tokensToUsd(t: TokenCounts): number {
  return (
    (t.input * GPT_6_2_SOL_USD_PER_MTOK.input +
      t.cached * GPT_6_2_SOL_USD_PER_MTOK.cached +
      t.output * GPT_6_2_SOL_USD_PER_MTOK.output) /
    1_000_000
  )
}

type MonthWindow = { ym: string; fromUtc: Date; toUtc: Date; daysInMonth: number }

/** Mes calendario en hora argentina que contiene a `now`: [fromUtc, toUtc). */
export function monthWindowArt(now: Date): MonthWindow {
  const ym = artDateOf(now).slice(0, 7)
  const [year, month] = ym.split('-').map(Number)
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const { fromUtc, toUtc } = artDayRangeUtc(
    `${ym}-01`,
    `${ym}-${String(daysInMonth).padStart(2, '0')}`,
  )
  return { ym, fromUtc, toUtc, daysInMonth }
}

/** Literal de instante: ver el comentario de arriba sobre los parámetros. */
function tsLiteral(d: Date): SQL {
  return sql.raw(`'${d.toISOString()}'::timestamptz`)
}

type Direction = 'inbound' | 'outbound' | 'owner'

type PausedByReason = Record<string, number>

export type WhatsappTenantHealth = {
  tenantId: string
  name: string
  slug: string
  displayPhoneNumber: string | null
  status: 'connected' | 'disconnected'
  enabled: boolean
  lastInboundAt: Date | null
  lastOutboundAt: Date | null
  /** Conectado y prendido, pero sin entrantes durante muchas horas con el complejo abierto. */
  silent: boolean
  /** Entrantes sin procesar de hace más de 2 min y menos de 6 h. */
  backlog: number
  pausedByReason: PausedByReason
  monthMessages: number
  monthUsd: number
  /** Reservas del mes nacidas en el bot, y cuántas ya tienen la seña pagada. */
  botBookings: number
  botBookingsDepositPaid: number
}

export type WhatsappMonitor = {
  /** Consumo del ciclo de facturación de Kapso en curso. El resto va por mes calendario. */
  kapso: {
    total: number
    byDirection: Record<Direction, number>
    planName: string
    limit: number
    /** Sin redondear: 0–100+. */
    pct: number
    projected: number
    /** Día ART en que se pasaría del cupo. */
    crossingDate: string | null
    cycleStartsAt: Date
    cycleResetsAt: Date
  }
  ai: { tokens: TokenCounts; costUsd: number; projectedUsd: number }
  tenants: WhatsappTenantHealth[]
}

type Rows<T> = T[]

function asDate(v: unknown): Date | null {
  if (v === null || v === undefined) return null
  return v instanceof Date ? v : new Date(String(v))
}

/**
 * Mensajes del ciclo de Kapso en curso (todas las direcciones): la aproximación
 * de su contador, casi siempre por debajo. No están los que llegan con el
 * asistente apagado o el número desconectado, lo que el complejo escribe en un
 * chat donde el jugador no escribió, las respuestas automáticas de WhatsApp
 * Business ni el template de derivación. Además, la purga semanal borra lo de
 * más de 30 días: en un ciclo de 31 puede comerse el primero sobre el final.
 */
export async function getCycleMessageTotal(
  db: Db,
  now: Date,
  anchor: Date = KAPSO_PLAN.cycleAnchor,
): Promise<number> {
  const w = kapsoCycleWindow(now, anchor)
  const rows = (await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM whatsapp_messages
    WHERE created_at >= ${tsLiteral(w.fromUtc)} AND created_at < ${tsLiteral(w.toUtc)}
  `)) as unknown as Rows<{ total: number }>
  return rows[0]?.total ?? 0
}

/** Entrantes sin procesar de hace más de `minMinutes` y menos de 6 h (la ventana de rescate). */
export async function countInboundBacklog(db: Db, minMinutes: number): Promise<number> {
  const rows = (await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM whatsapp_messages
    WHERE direction = 'inbound' AND processed_at IS NULL
      AND created_at < now() - ${sql.raw(`interval '${Math.floor(minMinutes)} minutes'`)}
      AND created_at > now() - interval '6 hours'
  `)) as unknown as Rows<{ total: number }>
  return rows[0]?.total ?? 0
}

export type SilentNumber = { tenantId: string; tenantName: string; lastInboundAt: Date | null }

/**
 * Números `connected` y `enabled` sin entrantes durante `SILENCE_ALERT_OPEN_HOURS`
 * horas de horario del complejo. El piso es la última vez que se tocó la conexión
 * (alta, reconexión o prendido): uno recién conectado no alerta de entrada.
 * El filtro por flag `whatsapp_bot` lo aplica el caller.
 */
export async function listSilentNumbers(db: Db, now: Date): Promise<SilentNumber[]> {
  const rows = (await db.execute(sql`
    SELECT c.tenant_id AS "tenantId", t.name AS "tenantName",
           t.opening_hours AS "openingHours", t.closes_next_day AS "closesNextDay",
           GREATEST(c.created_at, c.updated_at) AS floor,
           -- Mensajes y no chats.last_inbound_at: un chat que abrió el dueño no es un entrante.
           (SELECT MAX(m.created_at) FROM whatsapp_messages m
             WHERE m.tenant_id = c.tenant_id AND m.direction = 'inbound')
             AS "lastInboundAt"
    FROM whatsapp_connections c
    JOIN tenants t ON t.id = c.tenant_id
    WHERE c.status = 'connected' AND c.enabled
  `)) as unknown as Rows<{
    tenantId: string
    tenantName: string
    openingHours: OpeningHoursMap
    closesNextDay: boolean
    floor: unknown
    lastInboundAt: unknown
  }>
  const silent: SilentNumber[] = []
  for (const r of rows) {
    const lastInboundAt = asDate(r.lastInboundAt)
    const floor = asDate(r.floor)
    if (!floor) continue
    if (
      isInboundSilent({
        lastInboundAt,
        floor,
        now,
        openingHours: r.openingHours,
        closesNextDay: r.closesNextDay,
      })
    ) {
      silent.push({ tenantId: r.tenantId, tenantName: r.tenantName, lastInboundAt })
    }
  }
  return silent
}

/** Prefijo de las claves de `ops_alerts` con un rechazo de firma del webhook (una por minuto). */
export const SIGNATURE_REJECTION_PREFIX = 'wa-firma-rej:'

/** Minutos distintos con al menos un rechazo de firma en los últimos `windowMinutes`. */
export async function countSignatureRejectionMinutes(
  db: Db,
  windowMinutes: number,
): Promise<number> {
  const rows = (await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM ops_alerts
    WHERE key LIKE ${sql.raw(`'${SIGNATURE_REJECTION_PREFIX}%'`)}
      AND created_at > now() - ${sql.raw(`interval '${Math.floor(windowMinutes)} minutes'`)}
  `)) as unknown as Rows<{ total: number }>
  return rows[0]?.total ?? 0
}

/** Chats que el bot pausó por un error propio y siguen pausados. */
export async function countBotErrorPaused(db: Db): Promise<number> {
  const rows = (await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM whatsapp_chats
    WHERE pause_reason = 'bot_error' AND paused_until > now()
  `)) as unknown as Rows<{ total: number }>
  return rows[0]?.total ?? 0
}

async function readMonitor(db: Db, now: Date, anchor: Date): Promise<WhatsappMonitor> {
  const w = monthWindowArt(now)
  const from = tsLiteral(w.fromUtc)
  const to = tsLiteral(w.toUtc)
  const cycle = kapsoCycleWindow(now, anchor)

  const [conns, usage, cycleUsage, health, paused, bookings] = await Promise.all([
    db.execute(sql`
      SELECT c.tenant_id AS "tenantId", t.name, t.slug,
             c.display_phone_number AS "displayPhoneNumber", c.status, c.enabled,
             t.opening_hours AS "openingHours", t.closes_next_day AS "closesNextDay",
             GREATEST(c.created_at, c.updated_at) AS floor
      FROM whatsapp_connections c
      JOIN tenants t ON t.id = c.tenant_id
      ORDER BY t.name
    `),
    db.execute(sql`
      SELECT tenant_id AS "tenantId", direction,
             COUNT(*)::int AS messages,
             COALESCE(SUM(input_tokens), 0)::float8 AS input,
             COALESCE(SUM(cached_tokens), 0)::float8 AS cached,
             COALESCE(SUM(output_tokens), 0)::float8 AS output
      FROM whatsapp_messages
      WHERE created_at >= ${from} AND created_at < ${to}
      GROUP BY tenant_id, direction
    `),
    db.execute(sql`
      SELECT direction, COUNT(*)::int AS messages
      FROM whatsapp_messages
      WHERE created_at >= ${tsLiteral(cycle.fromUtc)} AND created_at < ${tsLiteral(cycle.toUtc)}
      GROUP BY direction
    `),
    db.execute(sql`
      SELECT tenant_id AS "tenantId",
             MAX(created_at) FILTER (WHERE direction = 'inbound') AS "lastInboundAt",
             MAX(created_at) FILTER (WHERE direction = 'outbound') AS "lastOutboundAt",
             COUNT(*) FILTER (
               WHERE direction = 'inbound' AND processed_at IS NULL
                 AND created_at < now() - interval '2 minutes'
                 AND created_at > now() - interval '6 hours'
             )::int AS backlog
      FROM whatsapp_messages
      GROUP BY tenant_id
    `),
    db.execute(sql`
      SELECT tenant_id AS "tenantId", pause_reason AS reason, COUNT(*)::int AS chats
      FROM whatsapp_chats
      WHERE paused_until > now() AND pause_reason IS NOT NULL
      GROUP BY tenant_id, pause_reason
    `),
    db.execute(sql`
      SELECT tenant_id AS "tenantId", COUNT(*)::int AS total,
             COUNT(*) FILTER (WHERE deposit_status IN ('paid', 'captured'))::int AS "depositPaid"
      FROM bookings
      WHERE whatsapp_chat_id IS NOT NULL AND created_at >= ${from} AND created_at < ${to}
      GROUP BY tenant_id
    `),
  ])

  const byDirection: Record<Direction, number> = { inbound: 0, outbound: 0, owner: 0 }
  for (const r of cycleUsage as unknown as Rows<{ direction: Direction; messages: number }>) {
    byDirection[r.direction] = r.messages
  }
  const tokens: TokenCounts = { input: 0, cached: 0, output: 0 }
  const perTenant = new Map<string, { messages: number; tokens: TokenCounts }>()
  for (const r of usage as unknown as Rows<{
    tenantId: string
    direction: Direction
    messages: number
    input: number
    cached: number
    output: number
  }>) {
    tokens.input += r.input
    tokens.cached += r.cached
    tokens.output += r.output
    const t = perTenant.get(r.tenantId) ?? {
      messages: 0,
      tokens: { input: 0, cached: 0, output: 0 },
    }
    t.messages += r.messages
    t.tokens.input += r.input
    t.tokens.cached += r.cached
    t.tokens.output += r.output
    perTenant.set(r.tenantId, t)
  }

  const healthBy = new Map(
    (
      health as unknown as Rows<{
        tenantId: string
        lastInboundAt: unknown
        lastOutboundAt: unknown
        backlog: number
      }>
    ).map((r) => [r.tenantId, r]),
  )
  const pausedBy = new Map<string, PausedByReason>()
  for (const r of paused as unknown as Rows<{ tenantId: string; reason: string; chats: number }>) {
    pausedBy.set(r.tenantId, { ...pausedBy.get(r.tenantId), [r.reason]: r.chats })
  }
  const bookingsBy = new Map(
    (bookings as unknown as Rows<{ tenantId: string; total: number; depositPaid: number }>).map(
      (r) => [r.tenantId, r],
    ),
  )

  const total = byDirection.inbound + byDirection.outbound + byDirection.owner
  const limit = KAPSO_PLAN.messagesPerCycle
  const { projected, crossingDate } = projectCycle({ total, limit, window: cycle, now })
  const costUsd = tokensToUsd(tokens)
  const elapsedDays = Math.max(1, (now.getTime() - w.fromUtc.getTime()) / DAY_MS)

  return {
    kapso: {
      total,
      byDirection,
      planName: KAPSO_PLAN.name,
      limit,
      pct: (total / limit) * 100,
      projected,
      crossingDate,
      cycleStartsAt: cycle.fromUtc,
      cycleResetsAt: cycle.toUtc,
    },
    ai: { tokens, costUsd, projectedUsd: (costUsd / elapsedDays) * w.daysInMonth },
    tenants: (
      conns as unknown as Rows<{
        tenantId: string
        name: string
        slug: string
        displayPhoneNumber: string | null
        status: 'connected' | 'disconnected'
        enabled: boolean
        openingHours: OpeningHoursMap
        closesNextDay: boolean
        floor: unknown
      }>
    ).map(({ openingHours, closesNextDay, floor, ...c }) => {
      const h = healthBy.get(c.tenantId)
      const lastInboundAt = asDate(h?.lastInboundAt)
      const floorAt = asDate(floor)
      const u = perTenant.get(c.tenantId)
      const b = bookingsBy.get(c.tenantId)
      return {
        ...c,
        lastInboundAt,
        silent:
          c.status === 'connected' &&
          c.enabled &&
          floorAt !== null &&
          isInboundSilent({ lastInboundAt, floor: floorAt, now, openingHours, closesNextDay }),
        lastOutboundAt: asDate(h?.lastOutboundAt),
        backlog: h?.backlog ?? 0,
        pausedByReason: pausedBy.get(c.tenantId) ?? {},
        monthMessages: u?.messages ?? 0,
        monthUsd: u ? tokensToUsd(u.tokens) : 0,
        botBookings: b?.total ?? 0,
        botBookingsDepositPaid: b?.depositPaid ?? 0,
      }
    }),
  }
}

/**
 * Foto del bot para la página del super-admin. Rechaza si no llega a leer a tiempo.
 * `anchor` existe para los tests: fijan uno propio y no dependen del plan vigente.
 */
export function getWhatsappMonitor(
  now: Date = new Date(),
  anchor: Date = KAPSO_PLAN.cycleAnchor,
): Promise<WhatsappMonitor> {
  return withDisposableWorkerDb(MONTHLY_READ_TIMEOUT_MS, (db) => readMonitor(db, now, anchor))
}
