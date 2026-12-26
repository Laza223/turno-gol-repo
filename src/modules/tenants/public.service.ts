import { cache } from 'react'
import { and, eq, notInArray, sql } from 'drizzle-orm'
import { getDb, withTenantContext } from '@/shared/db/client'
import { bookings, courts, tenantSubscriptions } from '@/shared/db/schema'
import { DEFAULT_CANCELLATION_HOURS_BEFORE } from '@/shared/constants'
import { track, withSpan } from '@/shared/observability'
import {
  canTakeOnlineBookings,
  effectiveAllowOnlineBooking,
  publicBookingAdvanceDays,
  publicTenantStatus,
} from './tenant.lifecycle'
import { VISIBLE_TENANT_STATUSES } from './search.service'
import { arePublicPricesHidden, bookingMinAdvanceHours } from './tenant.utils'
import type { OpeningHours, TenantSettings } from './tenant.types'
import {
  bookableWeekDates,
  buildDayAvailability,
  buildWeekAvailability,
  generateSlots,
  groupBookingsByDate,
  getPriceForSlot,
  type AvailabilityResponse,
  type AvailabilityWeekBookingRow,
  type CourtPricingData,
  type GenerateSlotsParams,
  type PublicSlotStatus,
  type WeeklyAvailabilityResponse,
} from './public-availability'

// ─── Public types ─────────────────────────────────────────────────────────────

export type PublicTenant = {
  id: string
  slug: string
  name: string
  description: string | null
  logoUrl: string | null
  coverUrl: string | null
  address: string
  city: string
  province: string
  phone: string
  whatsapp: string | null
  openingHours: OpeningHours
  closedDates: string[]
  closesNextDay: boolean
  /** El estado para el público (`publicTenantStatus`), no siempre el de la fila. */
  status: string
  /** `false` = el super admin lo ocultó del buscador: la ficha abre por link, pero no se indexa. */
  marketplaceVisible: boolean
  /**
   * `tenant_subscriptions.current_period_end` — hasta cuándo llega el período
   * ya pagado. Se lee SOLO cuando la fila está en `canceled` (ya vencido, `status`
   * sale `trial_expired`); en cualquier otro estado es `null` porque no cambia ninguna decisión y no vale la query.
   * Lo consume `isPublicProfileVisible` (tenant.lifecycle.ts).
   */
  canceledPeriodEnd: Date | null
  timezone: string
  /**
   * Se lo armaron y el dueño todavía no cargó su horario o sus precios. Está cerrado por eso, no
   * porque no abra: mostrarlo "Cerrado" los siete días publicaría un horario que no eligió.
   */
  pendingSetup?: boolean
  allowOnlineBooking: boolean
  /** Si la reserva online pide seña HOY: `false` también con MP marcado como desconectado. */
  requiresDeposit: boolean
  depositPercentage: number
  /**
   * El complejo oculta sus precios al jugador (`settings.hide_public_prices`).
   * Las superficies públicas ya reciben los precios en `null` desde este
   * service; las que necesitan el monto real (checkout) lo usan solo para
   * decidir el flujo y no lo muestran.
   */
  hidePrices: boolean
  // Métodos de pago presencial que el complejo declara aceptar (settings).
  acceptsCash: boolean
  acceptsTransfer: boolean
  /**
   * Horas de anticipación con las que una cancelación todavía devuelve la seña
   * (`settings.cancellation_policy.hours_before`, o el default si el complejo no la fijó).
   * Es la misma regla que aplica `booking.cancellation.ts`; acá solo se dice, no se decide.
   */
  cancellationHoursBefore: number
  /** `settings.late_cancel_hours`: 0 = sin penalidad por cancelar a último momento (sin seña). */
  lateCancelHours?: number
  /**
   * Anticipación EFECTIVA, no la cruda de `settings`: un complejo `canceled`
   * la trae recortada para no vender turnos posteriores a su período pago
   * (`publicBookingAdvanceDays`). Todas las superficies públicas leen de acá
   * —la grilla, `/api/public/availability` y su variante semanal—, así que el
   * tope se aplica una vez y vale para todas.
   */
  bookingAdvanceDays: number
  /** Horas mínimas entre ahora y el inicio del turno (`bookingMinAdvanceHours`).
   *  0 = sin límite. Los turnos más cercanos salen `past` en todas las superficies. */
  bookingMinAdvanceHours: number
  // Interfaz pública estilo ATC: amenities + coordenadas (ya en la fila tenants).
  amenities: Record<string, boolean>
  latitude: number | null
  longitude: number | null
  /** El punto es el centro de la localidad (migr. 129): "Cómo llegar" usa la dirección. */
  locationIsApproximate?: boolean
}

// Tarjeta pública de cancha para el perfil del complejo.
export type PublicCourtCard = {
  id: string
  name: string
  surfaceType: string
  isCovered: boolean
  hasLighting: boolean
  format: number
  capacity: number
  photos: string[]
  fromPriceCents: number | null
}

// Tipos y lógica pura de disponibilidad: `public-availability.ts` (sin DB, la usa
// también la demo de venta en memoria). Se re-exportan para no cambiar imports.
export { generateSlots, getPriceForSlot }
export type {
  AvailabilityResponse,
  CourtPricingData,
  GenerateSlotsParams,
  PublicSlotStatus,
  WeeklyAvailabilityResponse,
}

// ─── DB queries ───────────────────────────────────────────────────────────────

/**
 * Slugs de los complejos públicos más activos (reservas creadas en los últimos
 * 60 días) para pre-generar sus perfiles en build (ISR de /[slug]). LEFT JOIN:
 * un complejo visible sin reservas recientes igual califica si sobran lugares.
 * Si bookings está vedada por RLS para el rol del build, los counts dan 0 y el
 * orden degrada a alfabético — sigue siendo un proxy válido de "visibles".
 * Fail-open: cualquier error (p. ej. build sin DB) devuelve [] y los perfiles
 * se generan on-demand.
 */
export async function listTopPublicTenantSlugs(limit = 50): Promise<string[]> {
  try {
    const db = getDb()
    const rows = await db.execute(sql`
      SELECT t.slug
      FROM tenants t
      LEFT JOIN bookings b
        ON b.tenant_id = t.id
       AND b.created_at >= now() - interval '60 days'
      WHERE t.status::text IN (${sql.join(
        VISIBLE_TENANT_STATUSES.map((st) => sql`${st}`),
        sql`, `,
      )})
        AND t.marketplace_visible = true
      GROUP BY t.id
      ORDER BY count(b.id) DESC, t.name ASC
      LIMIT ${limit}
    `)
    return (rows as unknown as { slug: string }[]).map((r) => r.slug)
  } catch {
    return []
  }
}

// tenants is a global table (no RLS) — no context needed (docs/tecnico/multi-tenancy-y-rls.md)
//
// Envuelto en `cache()` de React: dentro de un mismo render el slug se resuelve
// una sola vez por más que lo pidan el layout, `generateMetadata` y la page (que
// ya lo pedían dos veces antes de que existiera el layout). Todos los callers son
// request-scoped (pages, route handlers y la Server Action `trackProfileViewedAction`).
export const getPublicTenant = cache(_getPublicTenant)

async function _getPublicTenant(slug: string): Promise<PublicTenant | null> {
  const db = getDb()
  const row = await db.query.tenants.findFirst({
    where: (t, { eq: eqFn }) => eqFn(t.slug, slug),
    columns: {
      id: true,
      slug: true,
      name: true,
      description: true,
      logoUrl: true,
      coverUrl: true,
      address: true,
      city: true,
      province: true,
      phone: true,
      whatsapp: true,
      openingHours: true,
      closedDates: true,
      closesNextDay: true,
      status: true,
      marketplaceVisible: true,
      timezone: true,
      settings: true,
      amenities: true,
      latitude: true,
      longitude: true,
      locationIsApproximate: true,
      // Instante, no credencial: dice si la seña online se puede cobrar.
      mpDisconnectedAt: true,
      // NEVER: email, mpAccessToken, mpRefreshToken, mpUserId, mpPublicKey
    },
  })

  // Un borrador (migr. 127) no existe para el público: ni ficha "no disponible"
  // con su nombre, ni metadata. Cortarlo acá cubre a todos los callers (ficha,
  // layout, story, API) en vez de confiar en que cada uno mire el estado.
  if (!row || row.status === 'draft') return null

  const s = row.settings as TenantSettings
  const canceledPeriodEnd = await readCanceledPeriodEnd(row.id, row.status)
  const status = publicTenantStatus(row.status, canceledPeriodEnd)
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    logoUrl: row.logoUrl,
    coverUrl: row.coverUrl,
    address: row.address,
    city: row.city,
    province: row.province,
    phone: row.phone,
    whatsapp: row.whatsapp,
    openingHours: row.openingHours as OpeningHours,
    closedDates: (row.closedDates ?? []) as string[],
    closesNextDay: row.closesNextDay ?? false,
    status,
    marketplaceVisible: row.marketplaceVisible,
    canceledPeriodEnd,
    timezone: row.timezone,
    ...(s.pending_setup?.length ? { pendingSetup: true } : {}),
    // Plan no activo (`trial_expired`) → la ficha no ofrece reservar: muestra el contacto.
    allowOnlineBooking: effectiveAllowOnlineBooking({
      status,
      allowOnlineBookingSetting: (s.allow_online_booking ?? true) && !s.pending_setup?.length,
    }),
    // Con MP marcado como desconectado la reserva online entra sin seña
    // (decisión 2026-10-22, `depositUnpayable` en reservar/actions.ts): el
    // checkout y el bot no la pueden anunciar.
    requiresDeposit: (s.requires_deposit ?? false) && !row.mpDisconnectedAt,
    depositPercentage: s.deposit_percentage ?? 30,
    hidePrices: arePublicPricesHidden(s),
    acceptsCash: s.accepts_cash ?? true,
    acceptsTransfer: s.accepts_transfer ?? true,
    cancellationHoursBefore:
      s.cancellation_policy?.hours_before ?? DEFAULT_CANCELLATION_HOURS_BEFORE,
    lateCancelHours: s.late_cancel_hours ?? 0,
    bookingAdvanceDays: publicBookingAdvanceDays(
      s.booking_advance_days ?? 6,
      status,
      canceledPeriodEnd,
    ),
    bookingMinAdvanceHours: bookingMinAdvanceHours(s),
    amenities: (row.amenities ?? {}) as Record<string, boolean>,
    latitude: row.latitude == null ? null : Number(row.latitude),
    longitude: row.longitude == null ? null : Number(row.longitude),
    locationIsApproximate: row.locationIsApproximate,
  }
}

/**
 * Fin del período pago, solo para la baja voluntaria: `isPublicProfileVisible` y
 * `publicBookingAdvanceDays` lo necesitan únicamente cuando el estado es
 * `canceled`. Así el resto de las visitas públicas (o sea, casi todas) no paga
 * una transacción extra. `tenant_subscriptions` está aislada por RLS, de ahí el
 * `withTenantContext`.
 */
async function readCanceledPeriodEnd(tenantId: string, status: string): Promise<Date | null> {
  if (status !== 'canceled') return null
  return withTenantContext(tenantId, async (tx) =>
    tx
      .select({ currentPeriodEnd: tenantSubscriptions.currentPeriodEnd })
      .from(tenantSubscriptions)
      .where(eq(tenantSubscriptions.tenantId, tenantId))
      .limit(1)
      .then((r) => r[0]?.currentPeriodEnd ?? null),
  )
}

/**
 * Hasta cuántos días adelante puede el panel ofrecer la imagen de turnos libres,
 * con la misma regla que la ruta que la dibuja (`/api/public/story`): sin esto
 * ofrece un día —o un botón— que responde error. `null`: la ficha no muestra
 * horarios (plan no activo, suspendido, período pago vencido).
 */
export async function getStoryShareAdvanceDays(tenant: {
  id: string
  status: string
  settings: Pick<TenantSettings, 'booking_advance_days'>
}): Promise<number | null> {
  const periodEnd = await readCanceledPeriodEnd(tenant.id, tenant.status)
  if (!canTakeOnlineBookings(tenant.status, periodEnd)) return null
  return publicBookingAdvanceDays(
    tenant.settings.booking_advance_days ?? 6,
    tenant.status,
    periodEnd,
  )
}

/** Precio mínimo (centavos) entre todas las reglas/duraciones del pricing. */
function minPriceFromPricing(pricing: CourtPricingData): number | null {
  let min: number | null = null
  for (const rule of pricing.rules ?? []) {
    const value = rule.price
    if (typeof value === 'number' && (min === null || value < min)) min = value
  }
  return min
}

/**
 * Tarjetas de canchas del complejo (perfil público). Lee courts dentro de
 * withTenantContext (RLS-safe, igual que la grilla de disponibilidad).
 */
export async function getPublicCourtCards(tenant: PublicTenant): Promise<PublicCourtCard[]> {
  const rows = await withTenantContext(tenant.id, async (tx) =>
    tx
      .select({
        id: courts.id,
        name: courts.name,
        surfaceType: courts.surfaceType,
        isCovered: courts.isCovered,
        hasLighting: courts.hasLighting,
        format: courts.format,
        capacity: courts.capacity,
        photos: courts.photos,
        pricing: courts.pricing,
      })
      .from(courts)
      .where(and(eq(courts.tenantId, tenant.id), eq(courts.status, 'online'))),
  )
  return rows.map((c) => ({
    id: c.id,
    name: c.name,
    surfaceType: c.surfaceType,
    isCovered: c.isCovered,
    hasLighting: c.hasLighting,
    format: c.format,
    capacity: c.capacity,
    photos: (c.photos ?? []) as string[],
    fromPriceCents: tenant.hidePrices ? null : minPriceFromPricing(c.pricing as CourtPricingData),
  }))
}

/**
 * Con `tenant.hidePrices` los slots salen con `price: null`. `keepPrices` es
 * solo para el checkout, que necesita el precio real para calcular la seña y
 * elegir el flujo de pago, pero no lo muestra ni lo manda al browser.
 */
export async function getPublicAvailability(
  tenant: PublicTenant,
  dateStr: string, // YYYY-MM-DD
  opts: { keepPrices?: boolean } = {},
): Promise<AvailabilityResponse> {
  const hidePrices = tenant.hidePrices && !opts.keepPrices
  return withSpan('availability.public', 'http.server.availability', () =>
    getPublicAvailabilityImpl(tenant, dateStr, hidePrices),
  )
}

async function getPublicAvailabilityImpl(
  tenant: PublicTenant,
  dateStr: string, // YYYY-MM-DD
  hidePrices: boolean,
): Promise<AvailabilityResponse> {
  track.availability('availability.public.query', { tenantId: tenant.id, date: dateStr })

  const { courtsData, bookingsData } = await withTenantContext(tenant.id, async (tx) => {
    const courtsData = await tx
      .select({
        id: courts.id,
        name: courts.name,
        surfaceType: courts.surfaceType,
        isCovered: courts.isCovered,
        hasLighting: courts.hasLighting,
        format: courts.format,
        pricing: courts.pricing,
      })
      .from(courts)
      .where(and(eq(courts.tenantId, tenant.id), eq(courts.status, 'online')))

    const bookingsData = await tx
      .select({
        courtId: bookings.courtId,
        timeStart: bookings.timeStart,
        timeEnd: bookings.timeEnd,
        type: bookings.type,
        // status + createdAt entran para distinguir un hold vivo de una venta:
        // sin ellos los dos se ven igual y el slot sale 'occupied'.
        status: bookings.status,
        createdAt: bookings.createdAt,
      })
      .from(bookings)
      .where(
        and(
          eq(bookings.tenantId, tenant.id),
          sql`${bookings.date} = ${dateStr}::date`,
          notInArray(bookings.status, ['canceled_refunded', 'canceled_no_refund', 'expired']),
        ),
      )

    return { courtsData, bookingsData }
  })

  return buildDayAvailability({
    tenant,
    courts: courtsData,
    bookings: bookingsData,
    date: dateStr,
    nowMs: Date.now(),
    hidePrices,
  })
}

// ─── Weekly availability ──────────────────────────────────────────────────────

export async function getPublicWeeklyAvailability(
  tenant: PublicTenant,
  startDateStr: string,
): Promise<WeeklyAvailabilityResponse> {
  // Un solo instante para recortar la ventana y para marcar lo que ya pasó.
  const nowMs = Date.now()
  const dates = bookableWeekDates(tenant, startDateStr, nowMs)
  if (dates.length === 0) return { startDate: startDateStr, days: [] }
  const endDateStr = dates[dates.length - 1]!

  const { courtsData, bookingsByDate } = await withTenantContext(tenant.id, async (tx) => {
    const courtsData = await tx
      .select({
        id: courts.id,
        name: courts.name,
        surfaceType: courts.surfaceType,
        isCovered: courts.isCovered,
        hasLighting: courts.hasLighting,
        format: courts.format,
        pricing: courts.pricing,
      })
      .from(courts)
      .where(and(eq(courts.tenantId, tenant.id), eq(courts.status, 'online')))

    // B8: `created_at` sale como STRING por `tx.execute`, no como Date — el
    // tipo lo dice para que nadie le haga `.getTime()` directo (tabla en
    // `src/shared/db/client.ts`). `holdExpiresAtIso` acepta las dos formas.
    const rows = await tx.execute<AvailabilityWeekBookingRow & { createdAt: string }>(sql`
      SELECT court_id AS "courtId", date::text AS "date",
             time_start::text AS "timeStart", time_end::text AS "timeEnd",
             type::text AS "type", status::text AS "status",
             created_at AS "createdAt"
      FROM bookings
      WHERE tenant_id = ${tenant.id}::uuid
        AND date >= ${startDateStr}::date AND date <= ${endDateStr}::date
        AND status NOT IN ('canceled_refunded', 'canceled_no_refund', 'expired')
    `)
    return { courtsData, bookingsByDate: groupBookingsByDate(rows) }
  })

  return buildWeekAvailability({
    tenant,
    courts: courtsData,
    bookingsByDate,
    startDate: startDateStr,
    nowMs,
  })
}
