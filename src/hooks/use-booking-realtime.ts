'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js'
import type { createClient as CreateSupabaseClient } from '@/lib/supabase/client'
import type { GridBooking } from '@/components/booking/BookingGrid'
import type {
  BookingStatus,
  BookingType,
  DepositStatus,
  PaymentMethodValue,
} from '@/modules/bookings/booking.types'
import type {
  AbonadoBillingMode,
  SettlementKind,
  SettlementPaymentOrigin,
} from '@/modules/settlements/settlement.types'

import type { MatchCallBadge } from '@/modules/match-calls/match-call.types'

export type RealtimeStatus = 'CONNECTING' | 'SUBSCRIBED' | 'OFFLINE'

type RawRow = Record<string, unknown>

type ApiResponse = {
  data: Array<{
    id: string
    court_id: string
    date: unknown
    time_start: string
    time_end: string
    status: string
    type: string
    tournament_id: string | null
    guest_name: string | null
    player: { first_name: string; last_name: string } | null
    price_snapshot: number
    payment_method: PaymentMethodValue | null
    deposit_status: DepositStatus
    deposit_amount: number
    created_by_staff?: string | null
    total_paid: number
    pending: number
    written_off?: number
    created_at: string
    starts_at: string
    ends_at: string
    abonado_id: string | null
    abonado_billing_mode: AbonadoBillingMode | null
    settlement_id: string | null
    settlement_kind: SettlementKind | null
    settlement_origin: SettlementPaymentOrigin | null
    settlement_amount: number | null
    match_call?: MatchCallBadge | null
  }>
}

/** `starts_at`/`ends_at` de un payload crudo (Realtime o fixture), a ms o `null`. */
function toMsOrNull(v: unknown): number | null {
  if (typeof v !== 'string') return null
  const ms = new Date(v).getTime()
  return Number.isFinite(ms) ? ms : null
}

function normalizeRealtimeRow(row: RawRow): GridBooking {
  const dateVal = row['date']
  const dateStr = typeof dateVal === 'string' ? dateVal.slice(0, 10) : ''
  return {
    id: row['id'] as string,
    courtId: row['court_id'] as string,
    date: dateStr,
    timeStart: (row['time_start'] as string).slice(0, 5),
    timeEnd: (row['time_end'] as string).slice(0, 5),
    status: row['status'] as BookingStatus,
    type: row['type'] as BookingType,
    tournamentId: (row['tournament_id'] as string | null) ?? null,
    guestName: (row['guest_name'] as string | null) ?? null,
    playerFirstName: null,
    playerLastName: null,
    priceSnapshot: row['price_snapshot'] as number,
    paymentMethod: (row['payment_method'] as PaymentMethodValue | null) ?? null,
    depositStatus: (row['deposit_status'] as DepositStatus | null) ?? null,
    depositAmount: (row['deposit_amount'] as number | null) ?? null,
    // B15: created_at SÍ viaja en el payload de postgres_changes (replica la
    // fila completa de `bookings`) — a diferencia de totalPaid/pending de acá
    // abajo, que dependen de `cash_flows` y por eso quedan en null.
    createdAt: row['created_at'] as string | undefined,
    // Si el payload no trae la columna queda `undefined` (desconocido), nunca
    // `null`: `null` significa "no lo cargó el staff" y dispararía el cartel.
    createdByStaff:
      'created_by_staff' in row ? ((row['created_by_staff'] as string | null) ?? null) : undefined,
    // Realtime replica `bookings`, y los cobros de mostrador viven en
    // `cash_flows`: el saldo real no viaja en este payload. Se deja en null a
    // propósito (la alarma "sin cobrar" no se dispara con datos incompletos) y
    // lo completa el reconcile contra /api/bookings, que ya está agendado para
    // todo INSERT/UPDATE por el mismo motivo que faltan los nombres del jugador.
    totalPaid: null,
    pending: null,
    writtenOff: null,
    // A diferencia de lo anterior, SÍ vienen: son columnas de `bookings`, y el
    // canal replica la fila completa. Si algún payload viejo no los trae,
    // quedan en null y el modal cae a su fallback (sin el renglón "cuándo").
    startsAtMs: toMsOrNull(row['starts_at']),
    endsAtMs: toMsOrNull(row['ends_at']),
    // Columnas de `bookings`: viajan en el payload. El detalle del acuerdo
    // (tipo, origen, monto) vive en `booking_settlements` y lo completa el reconcile.
    abonadoId: (row['abonado_id'] as string | null) ?? null,
    settlementId: (row['settlement_id'] as string | null) ?? null,
  }
}

/**
 * Arrastra el saldo que ya conocíamos al aplicar un evento de Realtime.
 *
 * `cash_flows` no replica por este canal (la publicación es de `bookings`), así
 * que el payload NUNCA puede traer cuánto se cobró. Sin este arrastre, cualquier
 * UPDATE del turno borraría el saldo hasta que llegue el reconcile ~400ms
 * después: la alarma de "terminado sin cobrar" desaparecería y volvería sola, y
 * un parpadeo así se lee como "ya está resuelto".
 *
 * Arrastrar es además lo correcto, no un parche: si los cobros no cambiaron (y
 * no pudieron cambiar, porque un cobro no emite en este canal), el saldo previo
 * sigue siendo el vigente.
 */
function carryMoney(next: GridBooking, prev: GridBooking | undefined): GridBooking {
  if (!prev) return next
  const sameSettlement = (next.settlementId ?? null) === (prev.settlementId ?? null)
  return {
    ...next,
    totalPaid: prev.totalPaid ?? null,
    // Un turno recién saldado no debe nada, sin esperar al reconcile.
    pending: next.settlementId ? 0 : (prev.pending ?? null),
    writtenOff: prev.writtenOff ?? null,
    // B15: un UPDATE de Realtime SÍ trae created_at (replica la fila completa),
    // pero por las dudas de que algún payload venga incompleto, no dejamos que
    // un `next.createdAt` ausente borre el que ya teníamos y tire abajo el
    // contador de hold a mitad de cuenta regresiva.
    createdAt: next.createdAt ?? prev.createdAt ?? null,
    startsAtMs: next.startsAtMs ?? prev.startsAtMs ?? null,
    endsAtMs: next.endsAtMs ?? prev.endsAtMs ?? null,
    abonadoId: next.abonadoId ?? prev.abonadoId ?? null,
    abonadoBillingMode: prev.abonadoBillingMode ?? null,
    settlementKind: sameSettlement ? (prev.settlementKind ?? null) : null,
    settlementOrigin: sameSettlement ? (prev.settlementOrigin ?? null) : null,
    settlementAmount: sameSettlement ? (prev.settlementAmount ?? null) : null,
    // El aviso no viaja por este canal. Si el turno se canceló o se movió ya no vale: lo confirma
    // el reconcile, y mientras tanto no se muestra.
    matchCall:
      next.status === 'confirmed' && next.startsAtMs === prev.startsAtMs
        ? (prev.matchCall ?? null)
        : null,
  }
}

function normalizeApiRow(row: ApiResponse['data'][number]): GridBooking {
  const dateVal = row.date
  const dateStr =
    dateVal instanceof Date
      ? dateVal.toISOString().slice(0, 10)
      : typeof dateVal === 'string'
        ? dateVal.slice(0, 10)
        : ''
  return {
    id: row.id,
    courtId: row.court_id,
    date: dateStr,
    timeStart: row.time_start.slice(0, 5),
    timeEnd: row.time_end.slice(0, 5),
    status: row.status as BookingStatus,
    type: row.type as BookingType,
    tournamentId: row.tournament_id ?? null,
    guestName: row.guest_name,
    playerFirstName: row.player?.first_name ?? null,
    playerLastName: row.player?.last_name ?? null,
    priceSnapshot: row.price_snapshot,
    paymentMethod: row.payment_method ?? null,
    depositStatus: row.deposit_status ?? null,
    depositAmount: row.deposit_amount ?? null,
    createdAt: row.created_at,
    createdByStaff: row.created_by_staff === undefined ? undefined : row.created_by_staff,
    totalPaid: row.total_paid ?? null,
    pending: row.pending ?? null,
    writtenOff: row.written_off ?? null,
    startsAtMs: toMsOrNull(row.starts_at),
    endsAtMs: toMsOrNull(row.ends_at),
    abonadoId: row.abonado_id ?? null,
    abonadoBillingMode: row.abonado_billing_mode ?? null,
    settlementId: row.settlement_id ?? null,
    settlementKind: row.settlement_kind ?? null,
    settlementOrigin: row.settlement_origin ?? null,
    settlementAmount: row.settlement_amount ?? null,
    matchCall: row.match_call ?? null,
  }
}

export function useBookingRealtime(opts: {
  tenantId: string
  /** Día operativo; en la vista por semana, el primer día del rango. */
  date: string
  /** Último día del rango (vista por semana). Sin esto, el hook sigue un solo día. */
  dateTo?: string
  /** Solo los turnos de esta cancha (vista por semana). Sin esto, todas. */
  courtId?: string
  initialBookings: GridBooking[]
  /**
   * `false`: no abre el canal de Supabase, no carga su cliente, no pide
   * `/api/bookings` (ni al montar, ni en `refetch`, ni por polling). Para quien
   * maneja los turnos por fuera (la demo en memoria). Default `true`.
   */
  enabled?: boolean
  /**
   * Cada alta o cambio de un turno que llega por el canal, de CUALQUIER día y
   * cancha (antes del filtro de rango): el cartel de reserva nueva avisa también
   * de las que caen en otro día. Solo eventos del canal: el polling de respaldo
   * no avisa.
   */
  onArrival?: (booking: GridBooking, event: 'INSERT' | 'UPDATE') => void
}): { bookings: GridBooking[]; status: RealtimeStatus; refetch: () => Promise<void> } {
  const { date, dateTo = opts.date, courtId, enabled = true } = opts
  // En una ref: el callback cambia en cada render y no tiene que reabrir el canal.
  const onArrivalRef = useRef(opts.onArrival)
  useEffect(() => {
    onArrivalRef.current = opts.onArrival
  })
  const [bookings, setBookings] = useState<GridBooking[]>(opts.initialBookings)
  // Apagado no hay canal que esperar: "conectado" evita el aviso de sin conexión.
  const [status, setStatus] = useState<RealtimeStatus>(enabled ? 'CONNECTING' : 'SUBSCRIBED')
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const moneyPollRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const reconcileRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const fetchAbortRef = useRef<AbortController | null>(null)
  // ¿Hace falta un catch-up al (re)suscribirse? Arranca en false porque
  // `initialBookings` sale del render de servidor de hace un instante; se
  // enciende cuando el canal se cae, que es cuando de verdad se pueden haber
  // perdido eventos.
  const needsCatchUpRef = useRef(false)

  const fetchFromApi = useCallback(async () => {
    if (!enabled) return
    fetchAbortRef.current?.abort()
    const controller = new AbortController()
    fetchAbortRef.current = controller
    try {
      const range = dateTo !== date ? `&date_to=${dateTo}` : ''
      const court = courtId ? `&court_id=${courtId}` : ''
      const res = await fetch(`/api/bookings?date=${date}${range}${court}&limit=200`, {
        signal: controller.signal,
      })
      if (!res.ok || controller.signal.aborted) return
      const json = (await res.json()) as ApiResponse
      if (controller.signal.aborted) return
      setBookings(json.data.map((row) => normalizeApiRow(row)))
    } catch {
      // AbortError or transient failure — retry on next tick
    } finally {
      if (fetchAbortRef.current === controller) fetchAbortRef.current = null
    }
  }, [date, dateTo, courtId, enabled])

  // Debounced authoritative refetch: collapses rapid INSERT/UPDATE bursts into
  // one round-trip so player names (absent from the realtime payload) get backfilled.
  const scheduleReconcile = useCallback(() => {
    if (reconcileRef.current) clearTimeout(reconcileRef.current)
    reconcileRef.current = setTimeout(() => void fetchFromApi(), 400)
  }, [fetchFromApi])

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    let teardown: (() => void) | undefined

    void (async () => {
      let createClient: typeof CreateSupabaseClient
      try {
        ;({ createClient } = await import('@/lib/supabase/client'))
      } catch {
        if (cancelled) return
        setStatus('OFFLINE')
        needsCatchUpRef.current = true
        if (!pollRef.current) {
          pollRef.current = setInterval(() => void fetchFromApi(), 30_000)
        }
        return
      }
      if (cancelled) return
      const supabase = createClient()
      const channel = supabase
        .channel(`bookings:${opts.tenantId}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'bookings' },
          (payload: RealtimePostgresChangesPayload<RawRow>) => {
            if (cancelled) return
            const newRow = payload.new as RawRow
            const oldRow = payload.old as RawRow

            const newDate =
              typeof newRow['date'] === 'string' ? (newRow['date'] as string).slice(0, 10) : null
            const oldDate =
              typeof oldRow['date'] === 'string' ? (oldRow['date'] as string).slice(0, 10) : null

            if (
              (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') &&
              newRow['id'] &&
              onArrivalRef.current
            ) {
              onArrivalRef.current(normalizeRealtimeRow(newRow), payload.eventType)
            }

            // YYYY-MM-DD compara bien como texto: el rango es [date, dateTo].
            const inRange = (d: string | null) => d !== null && d >= date && d <= dateTo
            if (!inRange(newDate) && !inRange(oldDate)) return
            if (courtId && newRow['court_id'] !== courtId && oldRow['court_id'] !== courtId) return

            if (payload.eventType === 'DELETE') {
              const deletedId = (oldRow['id'] as string | undefined) ?? ''
              setBookings((prev) => prev.filter((b) => b.id !== deletedId))
            } else if (payload.eventType === 'INSERT') {
              if (!newRow['id']) return
              const normalized = normalizeRealtimeRow(newRow)
              setBookings((prev) => {
                const idx = prev.findIndex((b) => b.id === normalized.id)
                if (idx >= 0) {
                  const next = [...prev]
                  next[idx] = carryMoney(normalized, prev[idx])
                  return next
                }
                return [...prev, normalized]
              })
              // Names absent from realtime payload — backfill via authoritative fetch
              scheduleReconcile()
            } else if (payload.eventType === 'UPDATE') {
              if (!newRow['id']) return
              const normalized = normalizeRealtimeRow(newRow)
              setBookings((prev) => {
                const idx = prev.findIndex((b) => b.id === normalized.id)
                if (idx >= 0) {
                  const next = [...prev]
                  next[idx] = carryMoney(normalized, prev[idx])
                  return next
                }
                return prev
              })
              // Names absent from realtime payload — backfill via authoritative fetch
              scheduleReconcile()
            }
          },
        )
        .subscribe((s) => {
          if (cancelled) return
          if (s === 'SUBSCRIBED') {
            setStatus('SUBSCRIBED')
            if (pollRef.current) {
              clearInterval(pollRef.current)
              pollRef.current = null
            }
            // Catch up on any events missed while OFFLINE (Supabase does not
            // guarantee an event queue) — pero SOLO si el canal se cayó antes.
            //
            // Antes esto corría en todo SUBSCRIBED, incluido el primero de cada
            // montaje. Ahí re-pedía el día entero —la query más pesada de la
            // grilla, más la cadena de auth del endpoint— para reemplazar datos
            // que el SSR acababa de traer: cada visita a la grilla cargaba los
            // mismos turnos dos veces. Lo único que cubría era la micro-ventana
            // entre el snapshot del render y la suscripción, y el reconcile de
            // 30s de acá abajo, que arranca en este mismo bloque, la cierra igual.
            if (needsCatchUpRef.current) {
              needsCatchUpRef.current = false
              void fetchFromApi()
            }
            // Reconcile periódico incluso CONECTADO (hallazgo de la revisión de
            // Fase 3 T7). El canal escucha `bookings`, pero cobrar un turno sólo
            // inserta en `cash_flows` — no hay ningún UPDATE de `bookings` que
            // emita. Peor: el trigger `enforce_booking_invariants_fn` PROHÍBE
            // cualquier UPDATE sobre un turno terminal, así que ni siquiera se
            // puede tocar `updated_at` como no-op para forzar el evento (y
            // `completed` es justo el estado del turno que dispara la alarma
            // "sin cobrar"). Sin esto, la grilla de la OTRA tablet se queda con
            // la alarma en rojo para siempre después de que alguien cobró — una
            // alarma que miente entrena al staff a ignorarlas.
            if (!moneyPollRef.current) {
              moneyPollRef.current = setInterval(() => void fetchFromApi(), 30_000)
            }
          } else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED') {
            setStatus('OFFLINE')
            // Desde acá sí se pueden perder eventos: el próximo SUBSCRIBED tiene
            // que traer el día entero de nuevo.
            needsCatchUpRef.current = true
            if (!pollRef.current) {
              pollRef.current = setInterval(() => void fetchFromApi(), 30_000)
            }
          }
        })
      teardown = () => {
        void supabase.removeChannel(channel)
      }
    })()

    return () => {
      cancelled = true
      teardown?.()
      fetchAbortRef.current?.abort()
      fetchAbortRef.current = null
      if (pollRef.current) {
        clearInterval(pollRef.current)
        pollRef.current = null
      }
      if (moneyPollRef.current) {
        clearInterval(moneyPollRef.current)
        moneyPollRef.current = null
      }
      if (reconcileRef.current) {
        clearTimeout(reconcileRef.current)
        reconcileRef.current = null
      }
    }
  }, [opts.tenantId, date, dateTo, courtId, enabled, fetchFromApi, scheduleReconcile])

  return { bookings, status, refetch: fetchFromApi }
}
