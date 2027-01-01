import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { retryDepositPaymentAction } from '@/app/(public)/[slug]/reservar/actions'
import { buildGroupShareHref } from '@/lib/booking/group-share'
import { absoluteUrl } from '@/lib/seo/metadata'
import { captureException } from '@/lib/sentry'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { describePlayerBooking } from '@/modules/bookings/booking.player-card'
import { listPlayerBookings } from '@/modules/bookings/booking.player-list'
import { getRivalCard } from '@/modules/rival/fijo.service'
import { getHome } from '@/modules/rival/hoy.service'
import type { Home, HomeBoardMatch } from '@/modules/rival/hoy.types'
import {
  getBookingMatchesMap,
  getNicknameDefault,
  type BookingMatchLink,
} from '@/modules/rival/matchday.service'
import { isRivalEnabled } from '@/modules/rival/rival.flags'
import { listMyMatches } from '@/modules/rival/rival.service'
import { listPlayed } from '@/modules/rival/safety.service'
import { listAppliedSearches } from '@/modules/rival/search.service'
import type { SearchListItem } from '@/modules/rival/search.types'
import type { PlayedMatch } from '@/modules/rival/safety.types'
import { cancelMyBookingAction } from '../mis-reservas/actions'
import { refundContactFor } from '../mis-reservas/refund-contact'
import { RefundDialogProvider } from '../mis-reservas/RefundDialogProvider'
import { acceptCardAndJoinAction, joinMatchdayAction } from '../rival/matchday-actions'
import { HOY_PAGE_SIZE, type HoyBookingRow } from './hoy-unified'
import { UnifiedHoyView } from './UnifiedHoyView'

export const metadata: Metadata = {
  title: 'Hoy · TurnoGol',
  robots: { index: false, follow: false },
}

const EMPTY_HOME: Home = {
  matches: [],
  canceled: [],
  pendingResult: null,
  booking: null,
  fijos: [],
}

function artToday(): string {
  return new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10)
}

function nowMs(): number {
  return Date.now()
}

function parsePage(raw: string | undefined): number {
  const n = Number.parseInt(raw ?? '', 10)
  return Number.isFinite(n) && n > 1 ? n - 1 : 0
}

/** Los partidos legacy v1 en los que el jugador sigue anotado con fecha futura (compatibilidad pasiva). */
async function passiveBoardMatches(playerId: string, now: Date): Promise<HomeBoardMatch[]> {
  try {
    return (await listMyMatches(playerId))
      .filter(
        (m) =>
          m.status === 'open' &&
          m.startsAt.getTime() > now.getTime() &&
          (m.isOrganizer || m.myStatus === 'confirmed' || m.myStatus === 'requested'),
      )
      .map((m) => ({
        id: m.id,
        startsAt: m.startsAt,
        tenantName: m.tenantName,
        confirmed: m.confirmedCount,
        capacity: m.capacity,
        pending: m.myStatus === 'requested',
      }))
  } catch (err) {
    captureException(err, { tags: { module: 'rival-hoy', step: 'board' } })
    return []
  }
}

/**
 * `/hoy`: agenda unificada del jugador en vidrio Nocturna (IA-RIVAL.md Fase 2).
 * Absorbe `/mis-reservas` y `/rival/hoy` en una sola vista con deduplicación estricta por
 * `booking_id`. Ver y cancelar reservas es libre sin aceptar términos (decisión 2026-12-13); las
 * acciones de escritura de RIVAL siguen exigiendo términos en cada Server Action.
 */
export default async function HoyPage(props?: {
  searchParams?: Promise<{ tab?: string; pagina?: string }>
}) {
  const searchParams = (await props?.searchParams) ?? {}
  const tab = searchParams.tab === 'historial' ? 'historial' : 'proximos'
  const page = parsePage(searchParams.pagina)

  const user = await extractAuthUser()
  if (!user || user.type !== 'player') {
    const next = tab === 'historial' ? '/hoy?tab=historial' : '/hoy'
    redirect(`/ingresar?next=${encodeURIComponent(next)}`)
  }

  const today = artToday()
  const now = new Date(nowMs())
  const rivalEnabled = await isRivalEnabled().catch(() => false)

  const [{ rows: rawRows, total, upcoming }, home, board, applied, played, card, nickname] =
    await Promise.all([
      listPlayerBookings({
        playerId: user.playerId,
        tab,
        page,
        pageSize: HOY_PAGE_SIZE,
        today,
      }),
      rivalEnabled && tab === 'proximos' && page === 0
        ? getHome(user.playerId).catch((err: unknown) => {
            captureException(err, { tags: { module: 'rival-hoy', step: 'home' } })
            return EMPTY_HOME
          })
        : Promise.resolve(EMPTY_HOME),
      rivalEnabled && tab === 'proximos' && page === 0
        ? passiveBoardMatches(user.playerId, now)
        : Promise.resolve<HomeBoardMatch[]>([]),
      rivalEnabled && tab === 'proximos' && page === 0
        ? listAppliedSearches(user.playerId).catch((err: unknown) => {
            captureException(err, { tags: { module: 'rival-hoy', step: 'applied' } })
            return [] as SearchListItem[]
          })
        : Promise.resolve<SearchListItem[]>([]),
      rivalEnabled && tab === 'historial' && page === 0
        ? listPlayed(user.playerId)
        : Promise.resolve<PlayedMatch[]>([]),
      rivalEnabled && tab === 'proximos' && page === 0
        ? getRivalCard(user.playerId).catch(() => null)
        : Promise.resolve(null),
      rivalEnabled && tab === 'proximos' && page === 0
        ? getNicknameDefault(user.playerId).catch(() => '')
        : Promise.resolve(''),
    ])

  // Batch `booking_id -> partido RIVAL` para deduplicar estrictamente sin N+1 queries.
  const bookingLinks: Record<string, BookingMatchLink> =
    rivalEnabled && rawRows.length > 0
      ? await getBookingMatchesMap(
          user.playerId,
          rawRows.map((r) => r.id),
        ).catch((err: unknown) => {
          captureException(err, { tags: { module: 'rival-hoy', step: 'booking-links' } })
          return {}
        })
      : {}

  const nowTs = now.getTime()
  const bookings: HoyBookingRow[] = rawRows.map((r) => {
    const cardDesc = describePlayerBooking(r, {
      nowMs: nowTs,
      complexUrl: absoluteUrl(`/${r.tenant_slug}`),
    })
    const link = bookingLinks[r.id]
    return {
      id: r.id,
      date: r.date,
      starts_on: r.starts_on,
      starts_at: r.starts_at,
      time_start: r.time_start,
      time_end: r.time_end,
      type: r.type,
      status: r.status,
      price_snapshot: cardDesc.priceCents,
      court_name: r.court_name,
      court_format: r.court_format,
      tenant_name: r.tenant_name,
      tenant_slug: r.tenant_slug,
      address: cardDesc.address,
      directions_href: cardDesc.directionsUrl,
      share_href: cardDesc.shareText === null ? null : buildGroupShareHref(cardDesc.shareText),
      rival_match_code: link?.code ?? null,
      rival_match_source: link?.source ?? null,
      ended: cardDesc.ended,
      canceled_by: r.canceled_by,
      has_review: r.has_review,
      cancellation_outcome: cardDesc.cancellationOutcome,
      deposit_amount: cardDesc.cancellationAmountCents,
      late_cancel: cardDesc.lateCancel,
      last_minute_text: cardDesc.lastMinuteText,
      deposit_status: r.deposit_status,
      pay_deposit: cardDesc.payState,
      refund: refundContactFor(r),
      cancellation_policy_hours: r.cancellation_policy_hours,
      tenant_contact: {
        whatsapp: r.tenant_whatsapp,
        phone: r.tenant_phone,
        email: r.tenant_email,
      },
    }
  })

  return (
    <RefundDialogProvider>
      <UnifiedHoyView
        bookings={bookings}
        home={home}
        board={board}
        applied={applied}
        played={played}
        tab={tab}
        today={today}
        now={now}
        page={page}
        totalBookings={total}
        pageSize={HOY_PAGE_SIZE}
        upcomingBookingsCount={upcoming}
        rivalEnabled={rivalEnabled}
        myName={card?.nickname ?? nickname}
        cancelAction={cancelMyBookingAction}
        payDepositAction={retryDepositPaymentAction}
        joinAction={joinMatchdayAction}
        acceptCardAndJoinAction={acceptCardAndJoinAction}
      />
    </RefundDialogProvider>
  )
}
