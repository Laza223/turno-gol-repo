import { redirect } from 'next/navigation'
import { sql } from 'drizzle-orm'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { withPlayerContext } from '@/shared/db/client'
import { getCancellationPreview } from '@/modules/bookings/cancellation-preview'
import { lastMinuteCancelText } from '@/modules/bookings/late-cancel'
import { DEFAULT_CANCELLATION_HOURS_BEFORE, LATE_CANCEL_WINDOW_DAYS } from '@/shared/constants'
import { absoluteUrl } from '@/lib/seo/metadata'
import { isRivalEnabled } from '@/modules/rival/rival.flags'
import { buildDirectionsHref } from '@/lib/booking/directions'
import { buildGroupShareHref, buildGroupShareText } from '@/lib/booking/group-share'
import { depositPayState } from '@/lib/booking/hold'
import { retryDepositPaymentAction } from '@/app/(public)/[slug]/reservar/actions'
import { MisReservasView, type MisReservasBookingRow } from './MisReservasView'
import { cancelMyBookingAction } from './actions'
import { refundContactFor } from './refund-contact'
import { UPCOMING_PLAYABLE_STATUSES } from './upcoming-count'
import { RefundDialogProvider } from './RefundDialogProvider'

function artToday(): string {
  return new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10)
}

function nowMs(): number {
  return Date.now()
}

/**
 * Fila cruda de la query — además de lo que necesita MisReservasBookingRow,
 * trae los insumos para calcular la consecuencia de cancelar AHORA (ENS-2):
 * `starts_at` es el instante físico (TIMESTAMPTZ) que usa `cancelByPlayer`
 * como fuente de verdad, no una reconstrucción a mano de date+time_start.
 */
type RawMisReservasRow = {
  id: string
  date: string
  time_start: string
  time_end: string
  type: string
  status: string
  price_snapshot: number
  hide_prices: boolean
  court_name: string
  tenant_name: string
  tenant_slug: string
  tenant_phone: string
  tenant_whatsapp: string | null
  tenant_email: string
  has_review: boolean
  deposit_status: string
  deposit_amount: number
  starts_at: string
  /** Inicio del hold de la seña (`holdAllowsRetry`). */
  created_at: string
  /** MercadoPago del complejo conectado (booleano en SQL: el token no sale de la base). */
  mp_ready: boolean
  /** Hay un pago de seña `in_process`: ofrecer otro invitaría a un doble cobro. */
  in_process: boolean
  /** Día calendario ART en que arranca el turno (≠ `date` si el complejo cierra pasada la medianoche). */
  starts_on: string
  ends_at: string
  canceled_by: 'player' | 'admin' | 'system' | null
  court_format: number
  tenant_address: string
  tenant_city: string
  tenant_latitude: string | null
  tenant_longitude: string | null
  tenant_location_approximate: boolean
  tenant_province: string
  cancellation_policy_hours: number
  /** `settings.late_cancel_hours`; 0 = penalidad apagada. */
  late_cancel_hours: number
  /** Cancelaciones tardías del jugador en este complejo, últimos 60 días. */
  late_cancel_count: number
  /** `null` = no hay devolución en juego. Ver `refundContactFor`. */
  refund_status: 'approved' | 'pending' | null
  /** Medio de la MISMA fila que dio `refund_status`. */
  refund_method: 'mercadopago' | 'cash' | 'transfer' | 'other' | null
  refund_processed_at: Date | string | null
  /**
   * Total de reservas de ESTE tab (mismo WHERE/tabCond que la lista), via
   * `COUNT(*) OVER()` — la misma fila lo trae sin pagar una segunda pasada por
   * la tabla. Alimenta el Pager compartido en modo total.
   */
  total: number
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
  const here = searchParams.tab === 'historial' ? '/mis-reservas?tab=historial' : '/mis-reservas'
  if (!user || user.type !== 'player') redirect(`/ingresar?next=${encodeURIComponent(here)}`)
  await requireAcceptedTerms(user.playerId, here)

  const rivalEnabled = await isRivalEnabled().catch(() => false)
  const today = artToday()
  const tab = searchParams.tab === 'historial' ? 'historial' : 'proximos'
  const page = parsePage(searchParams.pagina)

  // B10 — el corte próximos/historial vivía en JS sobre un `LIMIT 200` global.
  // Como el orden es `date DESC`, esas 200 SIEMPRE contenían todo lo futuro y lo
  // que se perdía era la cola del HISTORIAL: un jugador de años no podía llegar
  // a sus reservas más viejas, y nada en pantalla lo decía. Ahora el corte está
  // en SQL y cada tab pagina por su lado.
  // El corte era SOLO por fecha de calendario, nunca por estado: una reserva de
  // HOY ya jugada (`completed`, badge "Jugada") o expirada sin pagar seguía en
  // "Próximos", mezclada con turnos realmente futuros, hasta que cambiaba el día
  // (🟡 QA 2026-08-13). Peor: el contador "Tenés N turnos por jugar" de arriba ya
  // filtraba por `UPCOMING_PLAYABLE_STATUSES`, así que la lista contradecía a su
  // propio encabezado. Se reusa la MISMA constante para que las dos cosas no
  // puedan volver a divergir; las dos condiciones siguen siendo una partición
  // exacta (ninguna reserva se pierde ni aparece en las dos tabs).
  const playableStatuses = sql.join(
    UPCOMING_PLAYABLE_STATUSES.map((s) => sql`${s}::booking_status`),
    sql`, `,
  )
  const tabCond =
    tab === 'proximos'
      ? // `OR b.ends_at > now()`: con `closes_next_day`, el turno de 00:00 del día operativo de ayer
        // se está jugando ahora y sigue siendo de Próximos aunque `date` ya sea ayer.
        sql`AND (b.date >= ${today}::date OR b.ends_at > now()) AND b.status IN (${playableStatuses})`
      : sql`AND ((b.date < ${today}::date AND b.ends_at <= now()) OR b.status NOT IN (${playableStatuses}))`

  // Próximos: la que se juega primero arriba (la próxima, la que el jugador viene a ver). Un turno
  // de hoy que ya terminó va al final: no es "la próxima", solo sigue ahí hasta que cambie el día.
  // Historial: la más reciente arriba.
  const orderBy =
    tab === 'proximos'
      ? sql`ORDER BY (b.ends_at <= now()) ASC, b.date ASC, b.starts_at ASC, b.id ASC`
      : sql`ORDER BY b.date DESC, b.starts_at DESC, b.id ASC`

  const { rows, upcoming } = await withPlayerContext(user.playerId, async (tx) => {
    const paged = await tx.execute(sql`
      SELECT b.id, b.date::text, b.time_start::text, b.time_end::text,
             b.type, b.status, b.price_snapshot,
             b.deposit_status, b.deposit_amount, b.starts_at, b.ends_at, b.created_at,
             (t.mp_access_token IS NOT NULL AND t.mp_disconnected_at IS NULL) AS mp_ready,
             EXISTS (SELECT 1 FROM payments ip
                      WHERE ip.booking_id = b.id AND ip.status = 'in_process') AS in_process,
             (b.starts_at AT TIME ZONE 'America/Argentina/Buenos_Aires')::date::text AS starts_on,
             b.canceled_by::text AS canceled_by,
             c.name AS court_name, c.format AS court_format, t.name AS tenant_name, t.slug AS tenant_slug,
             t.address AS tenant_address, t.city AS tenant_city, t.province AS tenant_province,
             t.latitude AS tenant_latitude, t.longitude AS tenant_longitude,
             t.location_is_approximate AS tenant_location_approximate,
             t.phone AS tenant_phone, t.whatsapp AS tenant_whatsapp, t.email AS tenant_email,
             COALESCE((t.settings->'cancellation_policy'->>'hours_before')::int, ${DEFAULT_CANCELLATION_HOURS_BEFORE}::int) AS cancellation_policy_hours,
             COALESCE((t.settings->>'late_cancel_hours')::int, 0) AS late_cancel_hours,
             (SELECT count(*)::int FROM bookings lb
               WHERE lb.player_id = b.player_id AND lb.tenant_id = b.tenant_id
                 AND lb.canceled_late
                 AND lb.canceled_at >= now() - make_interval(days => ${LATE_CANCEL_WINDOW_DAYS}::int)
             ) AS late_cancel_count,
             COALESCE((t.settings->>'hide_public_prices')::boolean, false) AS hide_prices,
             EXISTS (SELECT 1 FROM reviews r WHERE r.booking_id = b.id) AS has_review,
             -- Estado REAL de la devolución. deposit_status no sirve: dice
             -- 'refunded' desde la transacción que cancela, antes de que la
             -- plata se mueva, y después la fila queda congelada por el trigger
             -- de la migración 070. Se prefiere la pendiente sobre la saldada:
             -- si algo quedó sin devolver, eso es lo que el jugador tiene que
             -- ver. Lo lee gracias a la policy de la migración 079.
             -- Método y fecha viajan con el estado —una sola pasada por la
             -- misma fila— porque el texto que ve el jugador depende de por
             -- dónde volvió la plata: decirle "MercadoPago ya la procesó"
             -- cuando el complejo se la dio en mano es mandarlo a mirar la app
             -- equivocada.
             (SELECT pr.status FROM payments pr
               WHERE pr.booking_id = b.id AND pr.type = 'refund'
                 AND pr.status IN ('approved', 'pending')
               ORDER BY (pr.status = 'pending') DESC, pr.created_at ASC
               LIMIT 1) AS refund_status,
             (SELECT pr.method::text FROM payments pr
               WHERE pr.booking_id = b.id AND pr.type = 'refund'
                 AND pr.status IN ('approved', 'pending')
               ORDER BY (pr.status = 'pending') DESC, pr.created_at ASC
               LIMIT 1) AS refund_method,
             (SELECT pr.processed_at FROM payments pr
               WHERE pr.booking_id = b.id AND pr.type = 'refund'
                 AND pr.status IN ('approved', 'pending')
               ORDER BY (pr.status = 'pending') DESC, pr.created_at ASC
               LIMIT 1) AS refund_processed_at,
             -- Ventana sobre el mismo WHERE/tabCond, ANTES del LIMIT: el total
             -- real del tab sale en la misma pasada, sin una segunda query ni
             -- el viejo truco de pedir una fila de más para detectar "hay más".
             COUNT(*) OVER()::int AS total
      FROM bookings b
      JOIN courts c ON c.id = b.court_id
      JOIN tenants t ON t.id = b.tenant_id
      WHERE b.player_id = ${user.playerId}
        ${tabCond}
      -- id como desempate: dos reservas con el mismo date+starts_at (dos
      -- canchas del mismo complejo, por ejemplo) sin un orden estable movían
      -- filas entre páginas contiguas.
      ${orderBy}
      LIMIT ${MIS_RESERVAS_PAGE_SIZE} OFFSET ${page * MIS_RESERVAS_PAGE_SIZE}
    `)
    // "Tenés N turnos por jugar" ya no se puede derivar de las filas en
    // pantalla: parado en Historial no hay ninguna próxima a la vista. Los
    // estados salen de `UPCOMING_PLAYABLE_STATUSES` en vez de repetirse acá,
    // para que agregar uno no deje los dos caminos diciendo cosas distintas —
    // y `mis-reservas-pagination.test.ts` compara las dos rutas, con control
    // negativo corrido.
    const counted = await tx.execute<{ n: string | number }>(sql`
      SELECT COUNT(*) AS n
      FROM bookings b
      WHERE b.player_id = ${user.playerId}
        AND b.ends_at > now()
        AND b.status IN (${sql.join(
          UPCOMING_PLAYABLE_STATUSES.map((s) => sql`${s}::booking_status`),
          sql`, `,
        )})
    `)
    return { rows: paged, upcoming: Number([...counted][0]?.n ?? 0) }
  })

  const rawRows = rows as unknown as RawMisReservasRow[]
  // El total viaja en cada fila (misma ventana) — con página vacía (fuera de
  // rango) no hay fila de la que leerlo, ahí no hay nada que paginar.
  const total = rawRows[0]?.total ?? 0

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
