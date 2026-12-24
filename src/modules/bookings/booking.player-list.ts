import { sql } from 'drizzle-orm'
import { withPlayerContext } from '@/shared/db/client'
import { DEFAULT_CANCELLATION_HOURS_BEFORE, LATE_CANCEL_WINDOW_DAYS } from '@/shared/constants'

/**
 * ENS-1: "Tenés N turnos por jugar" filtraba solo por fecha (>= hoy) y
 * contaba reservas canceladas/expiradas/jugadas como si fueran turnos
 * pendientes (mis-reservas/page.tsx). Solo cuentan las que TODAVÍA van a
 * jugarse: `confirmed` (turno firme) y `pending_payment` (esperando seña,
 * todavía puede confirmarse). Enums con una sola L (`canceled_*`, CLAUDE.md).
 *
 * B10 — desde que la lista se pagina por tab en SQL, el número ya no se puede
 * derivar de las filas en pantalla (parado en Historial no hay ninguna próxima
 * a la vista). Lo cuenta una query aparte, y por eso el vocabulario vive acá
 * EXPORTADO: la query lo interpola en vez de repetir la lista de enums. Un
 * estado nuevo se agrega en un solo lugar o los dos caminos divergen en
 * silencio, que es la clase que ya nos mordió con el total de plata en calle.
 */
export const UPCOMING_PLAYABLE_STATUSES = ['confirmed', 'pending_payment'] as const

/**
 * Fila cruda de la query — además de lo que necesita MisReservasBookingRow,
 * trae los insumos para calcular la consecuencia de cancelar AHORA (ENS-2):
 * `starts_at` es el instante físico (TIMESTAMPTZ) que usa `cancelByPlayer`
 * como fuente de verdad, no una reconstrucción a mano de date+time_start.
 */
type PlayerBookingListRow = {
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

export type PlayerBookingTab = 'proximos' | 'historial'

export type PlayerBookingsPage = {
  rows: PlayerBookingListRow[]
  /** Total de reservas de la pestaña pedida (todas las páginas); 0 si la página queda fuera de rango. */
  total: number
  /** Turnos por jugar del jugador, sin importar la pestaña. */
  upcoming: number
}

/**
 * Las reservas del jugador, una pestaña y una página a la vez. Siempre filtra por `player_id`
 * (explícito, además de la policy `player_own_bookings_select`: la segunda barrera). `today` es el
 * día ART que decide el corte, lo pone el llamador. `page` es 0-based.
 */
export async function listPlayerBookings(input: {
  playerId: string
  tab: PlayerBookingTab
  page: number
  pageSize: number
  today: string
}): Promise<PlayerBookingsPage> {
  const { playerId, tab, page, pageSize, today } = input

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

  const { rows, upcoming } = await withPlayerContext(playerId, async (tx) => {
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
      WHERE b.player_id = ${playerId}
        ${tabCond}
      -- id como desempate: dos reservas con el mismo date+starts_at (dos
      -- canchas del mismo complejo, por ejemplo) sin un orden estable movían
      -- filas entre páginas contiguas.
      ${orderBy}
      LIMIT ${pageSize} OFFSET ${page * pageSize}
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
      WHERE b.player_id = ${playerId}
        AND b.ends_at > now()
        AND b.status IN (${sql.join(
          UPCOMING_PLAYABLE_STATUSES.map((s) => sql`${s}::booking_status`),
          sql`, `,
        )})
    `)
    return { rows: paged, upcoming: Number([...counted][0]?.n ?? 0) }
  })

  const pageRows = rows as unknown as PlayerBookingListRow[]
  // El total viaja en cada fila (misma ventana) — con página vacía (fuera de
  // rango) no hay fila de la que leerlo, ahí no hay nada que paginar.
  return { rows: pageRows, total: pageRows[0]?.total ?? 0, upcoming }
}

export type NextPlayerBooking = {
  id: string
  startsOn: string
  time: string
  status: (typeof UPCOMING_PLAYABLE_STATUSES)[number]
  venue: string
  court: string
  format: number
}

/**
 * La reserva que sigue (la que se está jugando cuenta hasta que termina, como en /mis-reservas),
 * sin precios ni información de contacto.
 */
export async function nextPlayerBooking(playerId: string): Promise<NextPlayerBooking | null> {
  return withPlayerContext(playerId, async (tx) => {
    const rows = await tx.execute<NextPlayerBooking>(sql`
      SELECT b.id, (b.starts_at AT TIME ZONE 'America/Argentina/Buenos_Aires')::date::text AS "startsOn",
      b.time_start::text AS time, b.status, t.name AS venue, c.name AS court, c.format
      FROM bookings b
      JOIN courts c ON c.id=b.court_id
      JOIN tenants t ON t.id=b.tenant_id
      WHERE b.player_id=${playerId} AND b.ends_at > now()
      AND b.status IN (${sql.join(
        UPCOMING_PLAYABLE_STATUSES.map((status) => sql`${status}::booking_status`),
        sql`, `,
      )})
      ORDER BY b.starts_at,b.id LIMIT 1
      `)
    return rows[0] ?? null
  })
}
