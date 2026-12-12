import type { ReactNode } from 'react'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { sql } from 'drizzle-orm'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { withPlayerContext } from '@/shared/db/client'
import { isUuid } from '@/shared/validation/primitives'
import { holdExpiresAtIso } from '@/lib/booking/hold'
import { buildIngresarForReservaHref } from '@/lib/booking/reserve-url'
import { absoluteUrl } from '@/lib/seo/metadata'
import { captureException } from '@/lib/sentry'
import {
  canCreateAnyMatchday,
  isMatchdayEnabled,
  isRivalEnabled,
} from '@/modules/rival/rival.flags'
import { getBookingBridge } from '@/modules/rival/matchday.service'
import { buildMatchdayInviteMessage } from '@/modules/rival/matchday-share'
import { isInRivalStartWindow } from '@/modules/rival/rival-window'
import { CELEBRATED_COOKIE } from '@/lib/booking/celebrate'
import PaymentStatusWatcher from '@/components/booking/PaymentStatusWatcher'
import { ReservaNotFound } from '../ReservaNotFound'
import { BookingSuccessCard, type ConfirmedBooking } from './BookingSuccessCard'
import { groupShareHrefFor } from './group-share-href'
import { RivalBridge } from './RivalBridge'

type Props = { params: Promise<{ bookingId: string }> }

export const dynamic = 'force-dynamic'

type BookingRow = {
  status: string
  tenantId: string
  startsAt: string
  createdAt: Date
  depositAmount: number
  depositStatus: string
  priceSnapshot: number
  hidePrices: boolean
  courtName: string
  courtFormat: number
  tenantName: string
  tenantSlug: string
  address: string
  city: string
  province: string
  latitude: string | null
  longitude: string | null
  locationIsApproximate: boolean
  coverUrl: string | null
  logoUrl: string | null
  timeStart: string
  timeEnd: string
  date: string
  startsOn: string
}

async function loadBooking(bookingId: string, playerId: string): Promise<BookingRow | null> {
  return withPlayerContext(playerId, async (tx) => {
    const rows = (await tx.execute(sql`
      SELECT b.status, b.created_at AS "createdAt",
             b.tenant_id AS "tenantId",
             b.starts_at AS "startsAt",
             b.deposit_amount AS "depositAmount",
             b.deposit_status AS "depositStatus",
             b.price_snapshot AS "priceSnapshot",
             b.date::text AS date,
             (b.starts_at AT TIME ZONE 'America/Argentina/Buenos_Aires')::date::text AS "startsOn",
             b.time_start::text AS "timeStart",
             b.time_end::text AS "timeEnd",
             c.name AS "courtName",
             c.format AS "courtFormat",
             t.name AS "tenantName",
             t.slug AS "tenantSlug",
             t.address AS "address",
             t.city AS "city",
             t.province AS "province",
             t.latitude AS "latitude",
             t.longitude AS "longitude",
             t.location_is_approximate AS "locationIsApproximate",
             t.cover_url AS "coverUrl",
             t.logo_url AS "logoUrl",
             COALESCE((t.settings ->> 'hide_public_prices')::boolean, false) AS "hidePrices"
      FROM bookings b
      JOIN courts c ON c.id = b.court_id
      JOIN tenants t ON t.id = b.tenant_id
      WHERE b.id = ${bookingId} LIMIT 1
    `)) as unknown as BookingRow[]
    return rows[0] ?? null
  })
}

export default async function ReservaExitoPage(props: Props) {
  const params = await props.params
  const user = await extractAuthUser()
  // Sin sesión (MercadoPago puede devolver al jugador en otro navegador): ingresar y volver acá.
  // Con un id que no es UUID no hay a dónde volver: ingresar a secas.
  if (!user || user.type !== 'player') {
    redirect(
      isUuid(params.bookingId)
        ? buildIngresarForReservaHref(params.bookingId, 'exito')
        : '/ingresar',
    )
  }

  // Guard de formato antes del SQL crudo: un id no-UUID rompía el cast en
  // Postgres y tumbaba la página con "Algo salió mal" en vez del estado
  // "no encontramos tu reserva". Mismo patrón que verificar/page.tsx.
  const booking = isUuid(params.bookingId)
    ? await loadBooking(params.bookingId, user.playerId)
    : null

  if (!booking) return <ReservaNotFound />

  // Player returned from MP before webhook landed — hand off to watcher
  if (booking.status !== 'confirmed') {
    return (
      <PaymentStatusWatcher
        bookingId={params.bookingId}
        initialStatus={booking.status}
        expiresAt={holdExpiresAtIso(booking.createdAt)}
        tenantSlug={booking.tenantSlug}
        date={booking.date}
      />
    )
  }

  const rivalEnabled = await isRivalEnabled().catch(() => false)
  const celebrated = (await cookies()).get(CELEBRATED_COOKIE)?.value === params.bookingId
  const complexUrl = absoluteUrl(`/${booking.tenantSlug}`)
  const confirmed: ConfirmedBooking = {
    tenantName: booking.tenantName,
    tenantSlug: booking.tenantSlug,
    courtName: booking.courtName,
    courtFormat: booking.courtFormat,
    address: booking.address,
    city: booking.city,
    province: booking.province,
    latitude: booking.latitude == null ? null : Number(booking.latitude),
    longitude: booking.longitude == null ? null : Number(booking.longitude),
    locationIsApproximate: booking.locationIsApproximate,
    startsOn: booking.startsOn,
    timeStart: booking.timeStart,
    timeEnd: booking.timeEnd,
    priceSnapshot: booking.priceSnapshot,
    depositAmount: booking.depositAmount,
    depositStatus: booking.depositStatus,
    hidePrices: booking.hidePrices,
    imageUrl: booking.coverUrl ?? booking.logoUrl ?? null,
  }
  const rivalAction = rivalEnabled
    ? await rivalBridgeFor({
        playerId: user.playerId,
        email: user.email,
        bookingId: params.bookingId,
        tenantId: booking.tenantId,
        startsAt: new Date(booking.startsAt),
        startsOn: booking.startsOn,
        groupShareHref: groupShareHrefFor(confirmed, complexUrl),
      })
    : undefined

  return (
    <BookingSuccessCard
      bookingId={params.bookingId}
      complexUrl={complexUrl}
      rivalEnabled={rivalEnabled}
      celebrated={celebrated}
      booking={confirmed}
      {...(rivalAction ? { primaryAction: rivalAction } : {})}
    />
  )
}

/**
 * El puente de RIVAL Fase 1 (`RivalBridge`), o `undefined` para dejar la pantalla como sin él: con
 * la lista vacía, para quien no puede armar, con un turno fuera de la ventana de RIVAL sin
 * partido, o si la lectura falla (la reserva confirmada nunca se cae por RIVAL).
 */
async function rivalBridgeFor(b: {
  playerId: string
  email: string
  bookingId: string
  tenantId: string
  startsAt: Date
  startsOn: string
  groupShareHref: string
}): Promise<ReactNode | undefined> {
  try {
    if (!(await isMatchdayEnabled())) return undefined
    const bridge = await getBookingBridge(b.playerId, canCreateAnyMatchday(b.email), {
      id: b.bookingId,
      tenantId: b.tenantId,
      startsAt: b.startsAt,
    })
    if (!bridge) return undefined
    // Sin partido, "Armar partido" solo si se puede armar sobre este turno (igual que hoy).
    if (
      bridge.kind === 'none' &&
      (b.startsAt.getTime() <= Date.now() || !isInRivalStartWindow(b.startsOn))
    ) {
      return undefined
    }
    const inviteMessage =
      bridge.kind === 'matchday'
        ? buildMatchdayInviteMessage(bridge.match, absoluteUrl(`/rival/p/${bridge.match.code}`))
        : null
    return (
      <RivalBridge
        bridge={bridge}
        bookingId={b.bookingId}
        groupShareHref={b.groupShareHref}
        inviteMessage={inviteMessage}
      />
    )
  } catch (err) {
    captureException(err, { tags: { module: 'rival-bridge' } })
    return undefined
  }
}
