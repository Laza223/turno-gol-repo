import { redirect } from 'next/navigation'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { listPlayerBookings } from '@/modules/bookings/booking.player-list'
import { getCancellationPreview } from '@/modules/bookings/cancellation-preview'
import { lastMinuteCancelText } from '@/modules/bookings/late-cancel'
import { absoluteUrl } from '@/lib/seo/metadata'
import { isRivalEnabled } from '@/modules/rival/rival.flags'
import { buildDirectionsHref } from '@/lib/booking/directions'
import { buildGroupShareHref, buildGroupShareText } from '@/lib/booking/group-share'
import { depositPayState } from '@/lib/booking/hold'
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

  // ENS-2: consecuencia concreta de cancelar AHORA, calculada server-side con
  // la misma política que cancelByPlayer (getCancellationPreview reusa
  // decideAdminRefund) — no se le pide al front que reconstruya el umbral.
  // Un solo `now` para todo el batch, aislado en nowMs() (mismo patrón que
  // artToday() más arriba: react-compiler no marca "impuro" un Date.now()
  // envuelto en su propia función).
  const now = nowMs()
  const pageBookings: MisReservasBookingRow[] = rawRows.map((r) => {
    const preview = getCancellationPreview({
      depositStatus: r.deposit_status,
      depositAmountCents: r.deposit_amount,
      bookingStartUtcMs: new Date(r.starts_at).getTime(),
      policyHours: r.cancellation_policy_hours,
      nowMs: now,
      // Los turnos de abonado (type 'fixed') quedan fuera de la escalera.
      lateCancelHours: r.type === 'fixed' ? 0 : r.late_cancel_hours,
      lateCancelCount: r.late_cancel_count,
    })
    // Instante físico (`ends_at`), no la fecha: un turno de hoy que ya terminó no se cancela.
    const ended = new Date(r.ends_at).getTime() <= now
    const address = [r.tenant_address, r.tenant_city]
      .map((part) => part.trim())
      .filter(Boolean)
      .join(', ')
    return {
      id: r.id,
      date: r.date,
      starts_on: r.starts_on,
      time_start: r.time_start,
      time_end: r.time_end,
      type: r.type,
      status: r.status,
      // El complejo oculta sus precios: el monto no viaja al browser.
      price_snapshot: r.hide_prices ? null : r.price_snapshot,
      court_name: r.court_name,
      court_format: r.court_format,
      tenant_name: r.tenant_name,
      tenant_slug: r.tenant_slug,
      address,
      directions_href: buildDirectionsHref({
        address: r.tenant_address,
        city: r.tenant_city,
        province: r.tenant_province,
        latitude: r.tenant_latitude == null ? null : Number(r.tenant_latitude),
        longitude: r.tenant_longitude == null ? null : Number(r.tenant_longitude),
        locationIsApproximate: r.tenant_location_approximate,
      }),
      // El mismo mensaje de la vuelta de la reserva (sin montos). Solo de un turno confirmado
      // que todavía no terminó: avisarle al grupo de un turno pasado no sirve.
      share_href:
        r.status === 'confirmed' && !ended
          ? buildGroupShareHref(
              buildGroupShareText({
                tenantName: r.tenant_name,
                courtName: r.court_name,
                courtFormat: r.court_format,
                // Día físico: el mensaje del grupo dice cuándo se juega, no el día operativo del complejo.
                date: r.starts_on,
                timeStart: r.time_start,
                timeEnd: r.time_end,
                address: r.tenant_address,
                city: r.tenant_city,
                complexUrl: absoluteUrl(`/${r.tenant_slug}`),
              }),
            )
          : null,
      ended,
      canceled_by: r.canceled_by,
      has_review: r.has_review,
      cancellation_outcome: preview.kind,
      deposit_amount: preview.kind === 'no_deposit' ? 0 : preview.amountCents,
      late_cancel:
        preview.kind === 'no_deposit' && preview.lateCancel
          ? { ...preview.lateCancel, hours: r.late_cancel_hours }
          : null,
      // Una advertencia por vez: si ya aplica la penalidad tardía o se pierde la seña, ese texto
      // manda y este no se suma.
      last_minute_text:
        (preview.kind === 'no_deposit' && preview.lateCancel) || preview.kind === 'no_refund'
          ? null
          : lastMinuteCancelText({ startsAtMs: new Date(r.starts_at).getTime(), nowMs: now }),
      deposit_status: r.deposit_status,
      // La misma regla que /pendiente: ofrecer un botón que la acción rechaza manda al jugador a
      // /error o, con MercadoPago caído, a /pendiente en loop.
      pay_deposit: depositPayState(
        {
          status: r.status,
          depositAmount: r.deposit_amount,
          mpReady: r.mp_ready,
          inProcess: r.in_process,
          createdAt: r.created_at,
        },
        now,
      ),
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
