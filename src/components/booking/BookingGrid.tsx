'use client'

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { ChecksIcon, XIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { computeArtNow, useArtNow } from '@/hooks/use-art-now'
import { useNowMs, useNowMsAfterHydration } from '@/hooks/use-now'
import { useBookingRealtime } from '@/hooks/use-booking-realtime'
import { useDismissibleHint } from '@/hooks/use-dismissible-hint'
import { useOfflineBannerDelay } from '@/hooks/use-offline-banner-delay'
import { useRealtimePulse } from '@/hooks/use-realtime-pulse'
import {
  handleBookingArrival,
  useNewBookingAlerts,
  type NewBookingAlert,
} from '@/hooks/use-new-booking-alerts'
import { useGridLayout } from '@/hooks/use-grid-layout'
import { useNowLine } from '@/hooks/use-now-line'
import { useGridActions } from '@/hooks/use-grid-actions'
import { GridHeaderBar } from './grid/GridHeaderBar'
import { cn } from '@/lib/utils'
import { FirstBookingHint } from './grid/FirstBookingHint'
import { GridScroller } from './grid/GridScroller'
import { GridOverlays } from './grid/GridOverlays'
import { GridDragGhost } from './grid/GridDragGhost'
import { NewBookingAlerts } from './grid/NewBookingAlerts'
import { useOpenChargeIds, useOpenSettlementIds } from './slot-panel/unconfirmed-charges'
import { BookingMoveDialog, type MoveRequest } from './BookingMoveDialog'
import { useGridDrag } from '@/hooks/use-grid-drag'
import { isDraggableBooking, slotRange, type DragTarget } from '@/lib/booking/grid-drag'
import { slotGates } from './slot-panel/slot-gates'
import { ClosedDayEmptyState, GridOfflineBanner, NoCourtsEmptyState } from './grid/GridEmptyStates'
import { moveGridFocus } from './grid/grid-keyboard-nav'
import type { RenderChargeModal, SlotPanelActions } from './slot-panel/actions'
import { addDays, sumPendingCents, type GridBooking } from '@/lib/booking/grid-cells'
import { alertDisplayName } from '@/lib/booking/new-booking-alert'
import { operatingTodayOf } from '@/lib/booking/operating-today'
import type { CourtRow } from '@/modules/courts/court.types'
import type { OpeningHours } from '@/modules/tenants/tenant.types'
import type {
  CheckSlotAvailabilityAction,
  CreateAbonadoAction,
  CreateBookingAction,
  CreateDayBlockAction,
  CreateMultiDateEventAction,
  SearchBookingPlayersAction,
} from './create-modal/types'

// Re-export GridBooking so BookingCard (and others) can import it from here.
export type { GridBooking } from '@/lib/booking/grid-cells'

const HINT_STORAGE_KEY = 'tg-hint-grilla-primera-reserva'

const LABEL_DAYS: Record<string, string> = {
  mon: 'Lun',
  tue: 'Mar',
  wed: 'Mié',
  thu: 'Jue',
  fri: 'Vie',
  sat: 'Sáb',
  sun: 'Dom',
}

/** "Lun 24 de septiembre": el título del día que ve la Grilla y su aria-label. */
function gridDateHeading(date: string, dayKey: string): { dateLabel: string; dayLabel: string } {
  const dateLabel = new Date(`${date}T12:00:00Z`).toLocaleDateString('es-AR', {
    day: 'numeric',
    month: 'long',
    timeZone: 'America/Argentina/Buenos_Aires',
  })
  return { dateLabel, dayLabel: LABEL_DAYS[dayKey] ?? '' }
}

type Props = {
  courts: CourtRow[]
  initialBookings: GridBooking[]
  date: string
  tenantId: string
  openingHours: OpeningHours
  closedDates: string[]
  closesNextDay: boolean
  /** Reenviada al BookingFormModal cargado por dynamic import (ver el comentario ahí). */
  action: CreateBookingAction
  /** Reenviada al BookingFormModal (Turno fijo → `createAbonadoAction`). */
  createAbonadoAction: CreateAbonadoAction
  /** Reenviada al BookingFormModal (Evento en varias fechas). */
  createMultiDateEventAction?: CreateMultiDateEventAction
  /** Reenviada al BookingFormModal (Bloquear todo el día). */
  createDayBlockAction?: CreateDayBlockAction
  /** Reenviada al BookingFormModal — opcional, ver el comentario ahí. */
  checkAvailabilityAction?: CheckSlotAvailabilityAction
  /** Reenviada al BookingFormModal — opcional, ver el comentario ahí. */
  searchPlayersAction?: SearchBookingPlayersAction
  /**
   * Acciones del panel lateral del turno (Fase 3). Opcional: sin ellas el panel
   * abre igual y muestra el detalle, sólo que sin botones — es el modo en el
   * que corren las stories, que no pueden importar Server Actions.
   */
  slotPanelActions?: SlotPanelActions
  /** El modal de cobro de Hoy (paso 3) — ver `RenderChargeModal`. Sin esto, tocar un turno no abre nada. */
  renderChargeModal?: RenderChargeModal
  /**
   * El diálogo de la placa para historias. Se inyecta (como los dos anteriores)
   * porque vive bajo `@/app`; se monta solo mientras está abierto. Sin esto el
   * botón de la barra no aparece.
   */
  renderStoryDialog?: (args: { onClose: () => void }) => ReactNode
  /**
   * "Cobrar los N": las tarjetas de los turnos en rojo de hoy. Se inyecta (como
   * los anteriores) porque vive bajo `@/app`; se monta solo mientras está abierto.
   */
  renderChargeMany?: (args: {
    bookings: GridBooking[]
    courts: CourtRow[]
    nowMs: number
    onMutated: () => void
    onOpenBooking: (bookingId: string) => void
    onClose: () => void
    /** "Elegir turnos": cierra y prende "Saldar varios". Solo si se puede saldar. */
    onPickMany?: () => void
  }) => ReactNode
  actions?: React.ReactNode
  /**
   * Turnos manejados por fuera (la demo en memoria): se pintan estos y el hook
   * de Realtime queda apagado (sin canal, sin `/api/bookings`, sin polling).
   */
  controlledBookings?: GridBooking[]
  /** Cambiar de día sin `router.push` (la demo en memoria). Llega a la barra. */
  onNavigateDate?: (date: string) => void
}

export function BookingGrid({
  courts,
  initialBookings,
  date,
  tenantId,
  openingHours,
  closedDates,
  closesNextDay,
  action,
  createAbonadoAction,
  createMultiDateEventAction,
  createDayBlockAction,
  checkAvailabilityAction,
  searchPlayersAction,
  slotPanelActions,
  renderChargeModal,
  renderStoryDialog,
  renderChargeMany,
  actions,
  controlledBookings,
  onNavigateDate,
}: Props) {
  // #29: artNow se auto-refresca cada minuto para que isSlotPast no quede
  // congelado en una grilla abierta sin recargar.
  const artNow = useArtNow()
  // Reloj del modal de cobro (paso 3, docs/decisions/
  // 2026-09-24-navegacion-panel.md): 30s alcanza para "Terminó hace N min".
  const nowMs = useNowMs(30_000)
  // Reloj de lo que PINTA la matriz ("¿terminó?" decide el rojo de la celda y
  // la cuenta del chip): 0 en el servidor y durante la hidratación, igual que
  // `artNow`. Con `nowMs` el servidor contaba con SU hora y el cliente con la
  // suya, y cruzar el fin de un turno entre los dos renders rompía la
  // hidratación del chip y de cada celda del borde.
  const paintNowMs = useNowMsAfterHydration(30_000)

  const { dismissed: hintDismissed, dismiss: dismissHint } = useDismissibleHint(HINT_STORAGE_KEY)

  const realtime = useBookingRealtime({
    tenantId,
    date,
    initialBookings,
    enabled: controlledBookings === undefined,
    onArrival: handleBookingArrival,
  })
  const { status, refetch } = realtime
  const bookings = controlledBookings ?? realtime.bookings

  // Del lado del cliente, sobre `bookings` (no `initialBookings`): calcularlo en
  // el server dejaría el número congelado y contradiciendo la grilla apenas
  // entra un cobro por Realtime. Cero queries nuevas — `pending` ya viaja en
  // cada `GridBooking` (ver grilla/page.tsx y /api/bookings).
  const pendingSummary = useMemo(
    () => sumPendingCents(bookings, paintNowMs),
    [bookings, paintNowMs],
  )

  // El chip "N sin cobrar" dejó de ser texto muerto: encenderlo le pone un
  // anillo rojo a los turnos que deben plata, que en una matriz de 7 canchas
  // por 14 horas ya no se encuentran solo por el color. Es el ÚNICO anillo de
  // la grilla: la celda "No cobrado" no lo lleva sola.
  const [highlightPending, setHighlightPending] = useState(false)
  const [storyOpen, setStoryOpen] = useState(false)
  const [batchSelecting, setBatchSelecting] = useState(false)
  const [selectedBatchIds, setSelectedBatchIds] = useState<Set<string>>(() => new Set())
  const [batchDialogOpen, setBatchDialogOpen] = useState(false)

  const canBatchSettle = Boolean(slotPanelActions?.settleBookingsBatchAction)

  const toggleBatchMode = useCallback(() => {
    if (batchSelecting) {
      setSelectedBatchIds(new Set())
      setBatchDialogOpen(false)
    }
    setBatchSelecting(!batchSelecting)
  }, [batchSelecting])

  const toggleBatchBooking = useCallback((bookingId: string) => {
    setSelectedBatchIds((prev) => {
      const next = new Set(prev)
      if (next.has(bookingId)) next.delete(bookingId)
      else next.add(bookingId)
      return next
    })
  }, [])

  // Un turno tildado antes de que su cobro (o el saldado de su turno fijo) quedara en duda sale de la selección.
  const openChargeIds = useOpenChargeIds()
  const openSettlementIds = useOpenSettlementIds()
  const selectedBatchBookings = useMemo(
    () =>
      bookings.filter(
        (b) =>
          selectedBatchIds.has(b.id) &&
          !(openChargeIds.has(b.id) && (b.pending ?? 0) > 0) &&
          // El reintento del saldado de su turno fijo podría cobrarlo de nuevo.
          !(b.abonadoId && openSettlementIds.has(b.abonadoId) && (b.pending ?? 0) > 0) &&
          !b.status.startsWith('canceled') &&
          b.type !== 'block' &&
          b.type !== 'tournament' &&
          b.status !== 'no_show',
      ),
    [bookings, selectedBatchIds, openChargeIds, openSettlementIds],
  )
  const [manyOpen, setManyOpen] = useState(false)
  // "Hoy" es el día operativo vigente: en un complejo que cierra pasada la
  // medianoche, a la 01:00 el día que se juega sigue siendo el de ayer.
  const today = operatingTodayOf(artNow, openingHours, closesNextDay)
  const tomorrow = today ? addDays(today, 1) : ''
  const viewingTonight = today !== '' && date === today

  const showOfflineBanner = useOfflineBannerDelay(status)

  const {
    dayKey,
    closedToday,
    slots,
    cells,
    openHhmm,
    isSlotPast,
    collapsedCount,
    visibleSlots,
    hasBand,
    rowOffset,
    rowHeightRem,
    setShowMorning,
  } = useGridLayout({
    openingHours,
    date,
    courts,
    bookings,
    closedDates,
    closesNextDay,
    artNow,
  })

  const {
    selectedSlot,
    setSelectedSlot,
    detailBookingId,
    setDetailBookingId,
    isNavPending,
    closeDetail: handleDetailClose,
    handleSlotMutated,
    navigateToDate,
    handleSlotClick,
    handleBookingSuccess,
  } = useGridActions({ courts, date, refetch, onNavigateDate })

  const { pulseIds, lastArrival } = useRealtimePulse(bookings, courts)
  const { nowRowIndex, nowFraction, gridScrollRef, nowLineRef } = useNowLine({
    artNow,
    date,
    visibleSlots,
    openHhmm,
    closesNextDay,
  })

  // El panel se alimenta de `bookings` (la lista viva), no de un snapshot al
  // abrir: si entra un cobro por Realtime mientras el panel está abierto, el
  // saldo que muestra se actualiza solo en vez de quedar mintiendo.
  //
  // El modal queda abierto entre cobros, así que se cierra solo cuando el turno
  // deja de estar activo en este día: la carga inicial trae solo estados
  // activos, pero Realtime y `/api/bookings` también traen los cancelados y
  // los que se reprogramaron a otro día. Un bloqueo liberado se borra.
  const detailBooking = useMemo(() => {
    if (!detailBookingId) return null
    const found = bookings.find((b) => b.id === detailBookingId)
    if (!found || found.date !== date || found.status.startsWith('canceled')) return null
    return found
  }, [detailBookingId, bookings, date])

  const courtNameById = useMemo(() => new Map(courts.map((c) => [c.id, c.name])), [courts])

  // Cartel de reserva nueva y marca "Nuevo" (decisión del dueño, 2026-12-06).
  // Abrir el turno, por el camino que sea, lo da por visto.
  const {
    alerts: newAlerts,
    unseenIds: unseenNewIds,
    dismiss: dismissNewAlert,
    markSeen,
  } = useNewBookingAlerts()
  useEffect(() => {
    if (detailBookingId) markSeen(detailBookingId)
  }, [detailBookingId, markSeen])
  // El canal no trae el nombre del jugador; el reconcile lo completa en `bookings`.
  const alertsWithNames = useMemo(
    () =>
      newAlerts.map((a) => {
        const found = bookings.find((b) => b.id === a.id)
        return found ? { ...a, name: alertDisplayName(found) } : a
      }),
    [newAlerts, bookings],
  )
  const viewAlert = useCallback(
    (alert: NewBookingAlert) => {
      if (alert.date === date) {
        setDetailBookingId(alert.id)
        return
      }
      // Otro día: se va a ese día y el turno queda marcado "Nuevo" hasta abrirlo.
      dismissNewAlert(alert.id)
      navigateToDate(alert.date)
    },
    [date, setDetailBookingId, dismissNewAlert, navigateToDate],
  )

  // Mover arrastrando: soltar sobre un hueco libre abre la confirmación. Solo
  // con las acciones de reprogramar inyectadas (stories y tests viejos no
  // arrastran) — es el mismo gate que el botón "Reprogramar" del panel.
  const [moveRequest, setMoveRequest] = useState<MoveRequest | null>(null)
  const listRescheduleSlots = slotPanelActions?.listRescheduleSlotsAction
  const rescheduleBooking = slotPanelActions?.rescheduleBookingAction

  const canDragBooking = useCallback(
    (booking: GridBooking, slotTime: string) =>
      isDraggableBooking(booking, {
        canReschedule: slotGates({
          booking,
          hasEnded: false,
          actions: slotPanelActions,
          hasCourts: courts.length > 0,
          hasCanteen: false,
        }).canReschedule,
        started: isSlotPast(slotTime),
      }),
    [slotPanelActions, courts.length, isSlotPast],
  )

  const handleDropBooking = useCallback(
    (booking: GridBooking, target: DragTarget) => {
      const range = slotRange(slots, target.slotTime)
      const to = courtNameById.get(target.courtId)
      if (!range || !to) return
      setMoveRequest({
        booking,
        fromCourtName: courtNameById.get(booking.courtId) ?? 'Cancha',
        toCourtId: target.courtId,
        toCourtName: to,
        date,
        ...range,
      })
    },
    [slots, courtNameById, date],
  )

  const { drag, onCardPointerDown } = useGridDrag({
    scrollRef: gridScrollRef,
    courts,
    visibleSlots,
    cells,
    isSlotPast,
    onDrop: handleDropBooking,
  })

  const handleGridKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) =>
      moveGridFocus(e, { cols: courts.length, rows: visibleSlots.length }),
    [courts.length, visibleSlots.length],
  )

  const { dateLabel, dayLabel } = useMemo(() => gridDateHeading(date, dayKey), [date, dayKey])

  // La tira de "sin cobrar" del celular (GridHeaderBar) ocupa el lugar de arriba.
  const hasPendingStrip = !!pendingSummary && pendingSummary.count > 0

  const showFirstHint =
    !hintDismissed && !closedToday && courts.length > 0 && slots.length > 0 && bookings.length === 0

  return (
    <div className="space-y-4 flex-1 flex flex-col min-h-0 h-full">
      {/* Anuncio accesible de reservas nuevas por Realtime (MASTER §10). */}
      <p aria-live="polite" role="status" className="sr-only">
        {lastArrival}
      </p>

      <GridHeaderBar
        date={date}
        dateLabel={`${dayLabel} ${dateLabel}`}
        today={today}
        resolveToday={() => operatingTodayOf(computeArtNow(), openingHours, closesNextDay)}
        onNavigate={navigateToDate}
        pendingSummary={pendingSummary}
        highlightPending={highlightPending}
        onToggleHighlight={() => setHighlightPending((v) => !v)}
        onOpenStory={renderStoryDialog ? () => setStoryOpen(true) : undefined}
        batchSelecting={batchSelecting}
        onToggleBatchSelect={canBatchSettle ? toggleBatchMode : undefined}
        onOpenChargeMany={renderChargeMany && viewingTonight ? () => setManyOpen(true) : undefined}
      />

      {showOfflineBanner && <GridOfflineBanner />}

      {actions}

      <NewBookingAlerts
        alerts={alertsWithNames}
        courtNameById={courtNameById}
        today={today}
        tomorrow={tomorrow}
        onView={viewAlert}
        onDismiss={dismissNewAlert}
      />

      {courts.length === 0 && <NoCourtsEmptyState />}

      {closedToday && courts.length > 0 && <ClosedDayEmptyState />}

      {courts.length > 0 && !closedToday && (
        <div
          className={cn(
            'flex-1 flex flex-col min-h-0 space-y-4',
            // Celular: la matriz pega contra la barra de arriba (o contra la tira
            // de cobros, que ya se subió sola), sin los 16 px del main.
            !hasPendingStrip && !showOfflineBanner && !actions && 'max-lg:-mt-4',
          )}
        >
          {showFirstHint && <FirstBookingHint onDismiss={dismissHint} />}

          <GridScroller
            courts={courts}
            slots={slots}
            visibleSlots={visibleSlots}
            cells={cells}
            collapsedCount={collapsedCount}
            hasBand={hasBand}
            rowOffset={rowOffset}
            rowHeightRem={rowHeightRem}
            nowRowIndex={nowRowIndex}
            nowFraction={nowFraction}
            nowLineRef={nowLineRef}
            isNavPending={isNavPending}
            nowMs={paintNowMs}
            highlightPending={highlightPending}
            gridScrollRef={gridScrollRef}
            ariaLabel={`Grilla de turnos del ${dayLabel} ${dateLabel}`}
            isSlotPast={isSlotPast}
            pulseIds={pulseIds}
            unseenIds={unseenNewIds}
            detailBookingId={detailBookingId}
            onDetailChange={setDetailBookingId}
            onSlotClick={handleSlotClick}
            onGridKeyDown={handleGridKeyDown}
            onExpandMorning={() => setShowMorning(true)}
            canDrag={listRescheduleSlots && rescheduleBooking ? canDragBooking : undefined}
            draggingId={drag?.booking.id ?? null}
            dropTarget={drag?.target ?? null}
            onDragPointerDown={onCardPointerDown}
            batchSelecting={batchSelecting}
            selectedBatchIds={selectedBatchIds}
            onToggleBatchSelect={toggleBatchBooking}
          />
        </div>
      )}

      {batchSelecting && (
        <div
          role="region"
          aria-label="Selección múltiple para saldar"
          className="sticky bottom-3 z-30 mx-auto flex w-full max-w-2xl flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 shadow-lg"
        >
          <p className="text-sm font-medium text-foreground tabular-nums">
            {selectedBatchBookings.length === 0
              ? 'Tocá en la grilla los turnos que querés saldar juntos.'
              : selectedBatchBookings.length === 1
                ? '1 turno seleccionado'
                : `${selectedBatchBookings.length} turnos seleccionados`}
          </p>
          {/* En el celu los tres botones no entran en un renglón (a 390 px "Saldar seleccionados"
              se salía de la pantalla): baja solo y ocupa todo el ancho. */}
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            {selectedBatchBookings.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelectedBatchIds(new Set())}
              >
                Limpiar
              </Button>
            )}
            <Button type="button" variant="outline" size="sm" onClick={toggleBatchMode}>
              <XIcon aria-hidden />
              Salir
            </Button>
            {/* Abre el saldado: verde con el ícono en círculo (rediseño de botones 2026-12-03). */}
            <Button
              type="button"
              size="sm"
              className="grow sm:grow-0"
              disabled={selectedBatchBookings.length === 0}
              onClick={() => setBatchDialogOpen(true)}
            >
              <ChecksIcon aria-hidden />
              Saldar seleccionados
            </Button>
          </div>
        </div>
      )}

      <GridOverlays
        selectedSlot={selectedSlot}
        onCloseModal={() => setSelectedSlot(null)}
        onBookingSuccess={handleBookingSuccess}
        bookings={bookings}
        daySlots={slots}
        isSlotPast={isSlotPast}
        createBookingAction={action}
        createAbonadoAction={createAbonadoAction}
        createMultiDateEventAction={createMultiDateEventAction}
        createDayBlockAction={createDayBlockAction}
        checkAvailabilityAction={checkAvailabilityAction}
        searchPlayersAction={searchPlayersAction}
        detailBooking={detailBooking}
        courtName={
          detailBooking ? (courtNameById.get(detailBooking.courtId) ?? 'Cancha') : 'Cancha'
        }
        onCloseDetail={handleDetailClose}
        onMutated={handleSlotMutated}
        hasEnded={detailBooking ? isSlotPast(detailBooking.timeEnd) : false}
        courts={courts}
        slotPanelActions={slotPanelActions}
        nowMs={nowMs}
        batchSettlementOpen={batchDialogOpen}
        batchSettlementBookings={selectedBatchBookings}
        onCloseBatchSettlement={() => setBatchDialogOpen(false)}
        onBatchSettlementSuccess={() => {
          setBatchDialogOpen(false)
          setBatchSelecting(false)
          setSelectedBatchIds(new Set())
          void refetch()
        }}
        onBatchSettlementStale={() => void refetch()}
        renderChargeModal={renderChargeModal}
      />

      {drag && (
        <GridDragGhost
          drag={drag}
          targetLabel={
            drag.target
              ? `${courtNameById.get(drag.target.courtId) ?? 'Cancha'} · ${drag.target.slotTime}`
              : null
          }
        />
      )}

      {moveRequest && listRescheduleSlots && rescheduleBooking && (
        <BookingMoveDialog
          request={moveRequest}
          listSlotsAction={listRescheduleSlots}
          rescheduleAction={rescheduleBooking}
          onClose={() => setMoveRequest(null)}
          onSuccess={() => {
            setMoveRequest(null)
            handleSlotMutated()
          }}
        />
      )}

      {storyOpen && renderStoryDialog?.({ onClose: () => setStoryOpen(false) })}

      {manyOpen &&
        renderChargeMany?.({
          bookings,
          courts,
          nowMs,
          onMutated: () => void refetch(),
          onOpenBooking: setDetailBookingId,
          onClose: () => setManyOpen(false),
          onPickMany: canBatchSettle
            ? () => {
                setManyOpen(false)
                if (!batchSelecting) toggleBatchMode()
              }
            : undefined,
        })}
    </div>
  )
}
