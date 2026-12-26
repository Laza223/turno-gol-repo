import { redirect } from 'next/navigation'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { listPlayerBookings } from '@/modules/bookings/booking.player-list'
import { describePlayerBooking } from '@/modules/bookings/booking.player-card'
import { absoluteUrl } from '@/lib/seo/metadata'
import { captureException } from '@/lib/sentry'
import { getBookingMatch } from '@/modules/rival/matchday.service'
import { isMatchdayEnabled, isRivalEnabled } from '@/modules/rival/rival.flags'
import { buildGroupShareHref } from '@/lib/booking/group-share'
import { retryDepositPaymentAction } from '@/app/(public)/[slug]/reservar/actions'
import { MisReservasView, type MisReservasBookingRow } from './MisReservasView'
import { cancelMyBookingAction } from './actions'
import { refundContactFor } from './refund-contact'
import { RefundDialogProvider } from './RefundDialogProvider'

function artToday(): string {
  return new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10)
}

function nowMs(): number {
  return Date.now()
}

/** Reservas por página. Tarjetas grandes tipo ecommerce: 20 entran sin abrumar el scroll del celular. */
export const MIS_RESERVAS_PAGE_SIZE = 20

/** `?pagina=` es 1-based en la URL y 0-based adentro. Basura → página 1. */
function parsePage(raw: string | undefined): number {
  const n = Number.parseInt(raw ?? '', 10)
  return Number.isFinite(n) && n > 1 ? n - 1 : 0
}

/** El partido ya armado sobre la reserva, nuevo o de v1. Si no se puede leer, se ofrece armar. */
async function rivalMatchCode(playerId: string, bookingId: string): Promise<string | null> {
  try {
    const found = await getBookingMatch(playerId, bookingId)
    if (!found || (found.source === 'matchday' && !(await isMatchdayEnabled()))) return null
    return found.code
  } catch (err) {
    captureException(err, { tags: { module: 'rival-matchday', step: 'mis-reservas' } })
    return null
  }
}

export default async function MisReservasPage(props: {
  searchParams: Promise<{ tab?: string; pagina?: string }>
}) {
  const searchParams = await props.searchParams
  const user = await extractAuthUser()
  if (!user || user.type !== 'player')
    redirect(
      `/ingresar?next=${encodeURIComponent(
        searchParams.tab === 'historial' ? '/mis-reservas?tab=historial' : '/mis-reservas',
      )}`,
    )

  const rivalEnabled = await isRivalEnabled().catch(() => false)
  const today = artToday()
  const tab = searchParams.tab === 'historial' ? 'historial' : 'proximos'
  const page = parsePage(searchParams.pagina)

  // B10: el corte próximos/historial y la paginación viven en SQL (`listPlayerBookings`).
  const {
    rows: rawRows,
    total,
    upcoming,
  } = await listPlayerBookings({
    playerId: user.playerId,
    tab,
    page,
    pageSize: MIS_RESERVAS_PAGE_SIZE,
    today,
  })

  // ENS-2: la consecuencia de cancelar AHORA se calcula en el servidor
  // (`describePlayerBooking`, compartido con la app). Un solo `now` para todo el
  // batch, aislado en nowMs() (mismo patrón que artToday() más arriba:
  // react-compiler no marca "impuro" un Date.now() envuelto en su propia función).
  const now = nowMs()
  const pageBookings: MisReservasBookingRow[] = rawRows.map((r) => {
    const card = describePlayerBooking(r, {
      nowMs: now,
      complexUrl: absoluteUrl(`/${r.tenant_slug}`),
    })
    return {
      id: r.id,
      date: r.date,
      starts_on: r.starts_on,
      time_start: r.time_start,
      time_end: r.time_end,
      type: r.type,
      status: r.status,
      // El complejo oculta sus precios: el monto no viaja al browser.
      price_snapshot: card.priceCents,
      court_name: r.court_name,
      court_format: r.court_format,
      tenant_name: r.tenant_name,
      tenant_slug: r.tenant_slug,
      address: card.address,
      directions_href: card.directionsUrl,
      share_href: card.shareText === null ? null : buildGroupShareHref(card.shareText),
      ended: card.ended,
      canceled_by: r.canceled_by,
      has_review: r.has_review,
      cancellation_outcome: card.cancellationOutcome,
      deposit_amount: card.cancellationAmountCents,
      late_cancel: card.lateCancel,
      last_minute_text: card.lastMinuteText,
      deposit_status: r.deposit_status,
      pay_deposit: card.payState,
      refund: refundContactFor(r),
      cancellation_policy_hours: r.cancellation_policy_hours,
      tenant_contact: {
        whatsapp: r.tenant_whatsapp,
        phone: r.tenant_phone,
        email: r.tenant_email,
      },
    }
  })

  // Solo la próxima ofrece RIVAL: si ya tiene partido, se entra a ese.
  const next =
    tab === 'proximos' && page === 0
      ? pageBookings.find((b) => b.status === 'confirmed' && !b.ended)
      : undefined
  if (rivalEnabled && next) {
    next.rival_match_code = await rivalMatchCode(user.playerId, next.id)
  }

  return (
    // El provider envuelve la lista, no vive adentro de ella: la cancelación
    // revalida esta ruta y la tarjeta cancelada desaparece de "Próximos", así
    // que un diálogo montado adentro de la tarjeta se desmontaría con ella.
    <RefundDialogProvider>
      <MisReservasView
        bookings={pageBookings}
        tab={tab}
        today={today}
        page={page}
        total={total}
        pageSize={MIS_RESERVAS_PAGE_SIZE}
        upcomingCount={upcoming}
        cancelAction={cancelMyBookingAction}
        payDepositAction={retryDepositPaymentAction}
        rivalEnabled={rivalEnabled}
      />
    </RefundDialogProvider>
  )
}
