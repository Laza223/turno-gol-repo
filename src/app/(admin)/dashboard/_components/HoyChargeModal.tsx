'use client'

import type { ActionResult } from '@/shared/types/action-result'
import { useState } from 'react'
import { ArrowClockwiseIcon, ArrowLeftIcon, ArrowRightIcon } from '@phosphor-icons/react/ssr'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/notice'
import { DiscardRetry, SettlementInDoubtNotice } from '@/components/admin/UnconfirmedRetry'
import { toast } from '@/hooks/use-toast'
import { useSlotCharges } from '@/components/booking/slot-panel/use-slot-charges'
import { refreshKeepingCharges } from '@/components/booking/slot-panel/unconfirmed-charges'
import { ChargeSummary } from '@/components/booking/slot-panel/ChargeSummary'
import { PaymentsList } from '@/components/booking/slot-panel/PaymentsList'
import {
  QuickChargeCta,
  QuickChargeFields,
  QuickChargeRest,
  useQuickChargeForm,
} from '@/components/booking/slot-panel/QuickCharge'
import { withRestLost } from '@/components/booking/slot-panel/quick-charge'
import { retryChargeLabel } from '@/components/booking/slot-panel/charge-copy'
import { VoidChargeDialog } from '@/components/booking/slot-panel/VoidChargeDialog'
import { WriteOffConfirm } from '@/components/booking/slot-panel/WriteOffButton'
import { slotGates } from '@/components/booking/slot-panel/slot-gates'
import type { BookingChargeEntry, SlotPanelActions } from '@/components/booking/slot-panel/actions'
import { gridSlotVisual } from '@/lib/booking/slot-visual'
import { hasEndedAt, whenLabel } from '@/lib/dashboard/today-board'
import { rowDisplayName } from '@/lib/dashboard/day-bookings'
import type { GridBooking } from '@/lib/booking/grid-cells'
import type { SettlementOutcome } from '@/modules/settlements/settlement.types'
import type { CourtPricingData } from '@/modules/courts/court.types'
import { HoyChargeModalHeader } from './HoyChargeModalHeader'
import { HoyChargeModalMenu } from './HoyChargeModalMenu'
import { hasMenuItems, type HoyChargeMenuItems } from './hoy-charge-menu-items'
import { HoyChargeModalPaymentStatus } from './HoyChargeModalPaymentStatus'
import { HoyChargeModalDialogs } from './HoyChargeModalDialogs'
import { CanteenPicker, type CanteenPickerActions } from './CanteenPicker'
import type { AbonadoSettlementTarget } from '@/app/(admin)/abonados/AbonadoSettlementDialog'

/**
 * El turno que recibe el modal desde la Grilla no siempre trae los instantes
 * físicos (un evento de Realtime crudo puede no traerlos — ver
 * `use-booking-realtime.ts`): a diferencia de Hoy, que SIEMPRE los tiene
 * (`dashboard/page.tsx` los mapea desde `listDayGridBookings`), así que acá
 * quedan opcionales (mismo shape que `GridBooking`) y el modal cae a los
 * fallbacks documentados en cada uso.
 */
export type ChargeBooking = GridBooking

/** El siguiente turno para cobrar, para seguir sin cerrar el modal (solo Hoy). */
export type NextToCharge = { name: string; courtName: string; onOpen: () => void }

export type HoyCourt = {
  id: string
  name: string
  status: 'online' | 'offline'
  capacity: number
  pricing: CourtPricingData
}

/**
 * La Caja Rápida (docs/producto/caja-y-cantina.md): cobrar un turno en una
 * sola columna, sin pestañas ni scroll, en tres segundos en hora pico.
 *
 * De arriba abajo: la cabecera con el ⋯ (todas las excepciones: No pagó, saldar,
 * cancelar…), lo que falta cobrar en grande con "+ Cantina", los pagos ya registrados
 * con su × de anular, el bloque de cobro (atajos, monto, medio) y un solo botón verde
 * en el pie, arriba de "Siguiente para cobrar".
 *
 * Cobra por el hook de siempre (`useSlotCharges`) y las mismas Server Actions; comparte
 * con el panel de la Grilla las compuertas de qué se ofrece (`slotGates`).
 *
 * **Se queda abierto después de cobrar.** Los datos se refrescan solos (`onMutated`);
 * cuando ya no falta nada queda "Pagado" y, en Hoy, "Cobrar el siguiente". Mientras hay
 * un cobro en curso o los datos se están refrescando (`locked`), nada de cobro se puede
 * tocar: el segundo cobro nunca sale con el saldo viejo.
 *
 * Con un cobro sin confirmar se puede cerrar y pasar al siguiente: la duda queda
 * guardada con el turno (`unconfirmed-charges`). Lo que cambiaría el turno (no pagó,
 * cancelar, ausente, cantina, saldar, editar, anular) espera a que se resuelva.
 *
 * Las Server Actions llegan POR PROP, no por import: `'use server'` arrastra
 * `node:async_hooks` al bundle y rompe Storybook (mismo motivo que el panel).
 */
export function HoyChargeModal({
  booking,
  courtName,
  courts,
  dayBookings,
  daySlots,
  nowMs,
  isRefreshing,
  actions,
  canteen,
  allowNoShow = true,
  allowBookingChanges = true,
  next,
  onClose,
  onMutated,
  onChargeRejected,
  hasEnded: hasEndedFallback,
  cancellationPolicyHours = null,
  lateCancelHours = 0,
  onWrittenOff,
  onSettled,
  onPaidInFull,
  onChargeVoided,
  unconfirmedExitDay,
}: {
  booking: ChargeBooking
  courtName: string
  courts: HoyCourt[]
  /** Todas las reservas del día (todas las canchas): el diálogo de editar las necesita. */
  dayBookings: ChargeBooking[]
  daySlots: string[]
  nowMs: number
  /** Los datos se están refrescando tras una mutación. */
  isRefreshing: boolean
  actions: SlotPanelActions
  /** El catálogo y anotar al turno. Sin esto no hay "+ Cantina" (el complejo no vende). */
  canteen?: CanteenPickerActions
  /**
   * Ofrecer "Marcar ausente". La Grilla sí (es donde se anota); Hoy no: su modal
   * es solo para cobrar (pedido del dueño, 2026-09-25).
   */
  allowNoShow?: boolean
  /**
   * Ofrecer cancelar, editar y reprogramar. Hoy lo apaga en los turnos de días
   * anteriores: ahí el modal es para cobrar, y un turno que sale de esa lista por
   * otro motivo se leería como "Cobrado ✓". Además Editar necesita los turnos y
   * horarios de SU día, y Hoy solo trae los del día en curso.
   */
  allowBookingChanges?: boolean
  /** El siguiente para cobrar. Sin esto (la Grilla) no se ofrece seguir de largo. */
  next?: NextToCharge
  onClose: () => void
  /** Se cobró (o se movió/canceló): el shell tiene que refrescar la pantalla. */
  onMutated: () => void
  /**
   * El servidor rechazó el cobro: hay que refrescar, pero NO se cobró nada. Hoy lo
   * necesita aparte de `onMutated` para no leer como cobrado un turno que sale de
   * la lista. Sin esto (la Grilla) alcanza con refrescar.
   */
  onChargeRejected?: (bookingId: string, reason: string | null) => void
  /**
   * "¿Ya terminó?" cuando el turno no trae `endsAtMs` (Realtime crudo, ver
   * `ChargeBooking`). Hoy siempre trae el instante y este prop no hace falta;
   * la Grilla lo pasa ya calculado con `isSlotPast` (día operativo) como red
   * de contención — nunca se usa si `endsAtMs` está presente.
   */
  hasEnded?: boolean
  /**
   * Horas de anticipación de la política de cancelación del complejo, para el
   * aviso de seña de `SlotCancelDialog`. Opcional (default `null`): callers
   * viejos/stories que no la cablean siguen compilando, y el diálogo degrada
   * solo al texto genérico.
   */
  cancellationPolicyHours?: number | null
  lateCancelHours?: number
  /**
   * Se dio por perdido (o se deshizo, con 0). Hoy lo usa para que un turno de un
   * día anterior que se va de la lista no se lea como "Cobrado ✓".
   */
  onWrittenOff?: (bookingId: string, writtenOffCents: number) => void
  /**
   * Se marcó como saldado o se registró un mes / pack, con los turnos que cubrió. Hoy
   * lo usa para que un turno de un día anterior que se va de la lista no se lea como
   * "Cobrado ✓".
   */
  onSettled?: (outcome: SettlementOutcome) => void
  /**
   * El servidor confirmó un cobro de acá que cubrió todo lo que se veía faltar. Es
   * lo que le permite a Hoy decir "Cobrado ✓" de un turno que se fue de la lista.
   */
  onPaidInFull?: (bookingId: string) => void
  /**
   * Se anuló un pago del turno: Hoy tiene que olvidar que lo vio "Cobrado ✓" (el turno
   * vuelve a deber).
   */
  onChargeVoided?: (bookingId: string) => void
  /**
   * El turno se fue de los no cobrados sin que se sepa cómo (lo cerró otro puesto, o
   * se perdió una respuesta): se avisa, sin su plata ni acciones sobre él. Llega con
   * su día escrito ("ayer", "dom 29 de noviembre") para mandar a mirarlo.
   */
  unconfirmedExitDay?: string
}) {
  const exitUnconfirmed = unconfirmedExitDay !== undefined
  const hasEnded =
    typeof booking.endsAtMs === 'number'
      ? hasEndedAt({ endsAtMs: booking.endsAtMs }, nowMs)
      : (hasEndedFallback ?? false)
  const court = courts.find((c) => c.id === booking.courtId)

  const [view, setView] = useState<'charge' | 'canteen'>('charge')
  const [canteenBusy, setCanteenBusy] = useState(false)
  const [noShowOpen, setNoShowOpen] = useState(false)
  const [rescheduleOpen, setRescheduleOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [releaseBlockOpen, setReleaseBlockOpen] = useState(false)
  const [alreadySettledOpen, setAlreadySettledOpen] = useState(false)
  const [undoSettlementOpen, setUndoSettlementOpen] = useState(false)
  const [matchCallOpen, setMatchCallOpen] = useState(false)
  const [writeOffOpen, setWriteOffOpen] = useState(false)
  const [voidTarget, setVoidTarget] = useState<BookingChargeEntry | null>(null)
  const [abonadoTarget, setAbonadoTarget] = useState<AbonadoSettlementTarget | null>(null)
  const [loadingAbonado, setLoadingAbonado] = useState(false)
  const [settleIdempotencyKey, setSettleIdempotencyKey] = useState(() => crypto.randomUUID())

  // Estado limpio al cambiar de turno o tras una mutación exitosa: patrón "derived
  // state on prop change" (sin useEffect). `resetLastId` lo dispara el hook.
  const [lastId, setLastId] = useState<string | null>(null)

  const {
    isPending,
    isSubmitting,
    error,
    setError,
    mode,
    retryTotal,
    settlementOpen,
    retryWriteOffCents,
    retryRejection,
    retryUnconfirmedCharge,
    discardUnconfirmedCharge,
    consumosEnabled,
    consumosLoading,
    consumosFailed,
    consumos,
    removeConsumo,
    reloadConsumos,
    history,
    historyLoading,
    historyFailed,
    historyEnabled,
    reloadHistory,
    voidCharge,
    submitQuickCharge,
    confirmNoShow,
    revertNoShow,
  } = useSlotCharges({
    booking,
    hasEnded,
    actions,
    notifyMutated: onMutated,
    onRejected: (reason) => (onChargeRejected ? onChargeRejected(booking.id, reason) : onMutated()),
    resetLastId: () => setLastId(null),
    onPaidInFull,
    onWrittenOff,
    withConsumos: true,
    withHistory: true,
  })

  const canteenCents = consumos.reduce((sum, c) => sum + c.totalAmount, 0)
  const form = useQuickChargeForm({ booking, capacity: court?.capacity, canteenCents })

  if (booking.id !== lastId) {
    setLastId(booking.id)
    setSettleIdempotencyKey(crypto.randomUUID())
    setAbonadoTarget(null)
    setVoidTarget(null)
    setView('charge')
  }

  const locked = isPending || isRefreshing || loadingAbonado
  // Con un cobro sin confirmar tampoco se cambia el turno por otro lado.
  const turnLocked = locked || retryTotal !== null
  const awaitingRetry = retryTotal !== null

  const baseGates = slotGates({
    booking,
    hasEnded,
    actions,
    hasCourts: courts.length > 0,
    hasCanteen: Boolean(canteen),
  })
  const gates = {
    ...baseGates,
    canMarkNoShow: baseGates.canMarkNoShow && allowNoShow,
    canCancel: baseGates.canCancel && allowBookingChanges,
    canEdit: baseGates.canEdit && allowBookingChanges,
    canReschedule: baseGates.canReschedule && allowBookingChanges,
  }
  const visual = gridSlotVisual({ ...booking, ended: hasEnded })
  const name = rowDisplayName(booking)
  const cancha = form.canchaCents
  const falta = cancha + canteenCents
  // Un ausente nunca "Cobrado ✓": la seña capturada no es "se cobró todo", es
  // el único costo real de un no-show (veto de producto, CLAUDE.md).
  const settled =
    !exitUnconfirmed &&
    (Boolean(booking.settlementId) ||
      (typeof booking.pending === 'number' && falta === 0 && booking.priceSnapshot > 0)) &&
    booking.status !== 'no_show'
  const isTournament = booking.type === 'tournament'
  // Se jugó y no se cobró: el mismo rojo de "No cobrado" en la Grilla y en Hoy.
  const late = (hasEnded || booking.status === 'completed') && cancha > 0 && mode !== null
  const when = whenLabel(booking, hasEnded, nowMs)

  // Turno al que se le puede sumar cantina y cobrarla: confirmado o jugado, sin saldar.
  const openTurn =
    gates.isClientBooking &&
    !booking.settlementId &&
    (booking.status === 'confirmed' || booking.status === 'completed')
  const canAddCanteen = Boolean(canteen) && gates.canSellCanteen && consumosEnabled && openTurn
  // El bloque de cobro: hay cancha por cobrar, o quedó cantina anotada.
  const showCharge =
    !exitUnconfirmed &&
    !awaitingRetry &&
    !settlementOpen &&
    (mode !== null || (canteenCents > 0 && openTurn))

  // "Cobrar seña $X" (paso 3, docs/producto/reservas-y-grilla.md):
  // única puerta a `confirmDepositPaymentAction` desde que se retiran los
  // botones de las filas de /reservas.
  const canConfirmDeposit =
    booking.status === 'pending_payment' &&
    (booking.depositAmount ?? 0) > 0 &&
    Boolean(actions.confirmDepositPaymentAction)
  const canManageAbonado = Boolean(
    booking.abonadoId &&
    actions.settleAbonadoPeriodAction &&
    actions.getAbonadoBillingOverviewAction,
  )
  const canMarkAlreadySettled = Boolean(
    !booking.settlementId &&
    (booking.status === 'confirmed' || booking.status === 'completed') &&
    booking.type !== 'block' &&
    booking.type !== 'tournament' &&
    (mode !== null || booking.abonadoBillingMode === 'monthly' || cancha > 0) &&
    actions.settleBookingsBatchAction,
  )
  const canUndoSettlement = Boolean(
    booking.settlementId &&
    booking.settlementOrigin === 'already_settled' &&
    actions.voidSettlementAction &&
    actions.getSettlementVoidScopeAction,
  )
  const writeOffActions =
    gates.canWriteOff && actions.writeOffBookingAction && actions.undoWriteOffAction
      ? {
          writeOffBookingAction: actions.writeOffBookingAction,
          undoWriteOffAction: actions.undoWriteOffAction,
        }
      : null

  // "¿Y los $ X que faltan?" (G9): un pago de menos en un turno ya jugado. Sin cantina
  // anotada: el "No pagó" es de la cancha, y la cantina se salda entera o espera.
  const restCents = form.plan.kind === 'partial' ? cancha - form.plan.total : 0
  const offerRest = Boolean(writeOffActions) && mode !== null && canteenCents === 0 && restCents > 0
  const restLost = offerRest && form.rest === 'lost'
  const ctaPlan = restLost ? withRestLost(form.plan, restCents) : form.plan

  // Un turno de alguien que todavía no empezó: después no hay a quién buscar.
  const canSearchPlayers =
    Boolean(actions.matchCall) &&
    gates.isClientBooking &&
    booking.status === 'confirmed' &&
    typeof booking.startsAtMs === 'number' &&
    booking.startsAtMs > nowMs

  const menuItems: HoyChargeMenuItems = {
    matchCall: canSearchPlayers ? { onSelect: () => setMatchCallOpen(true) } : undefined,
    writeOff: writeOffActions && cancha > 0 ? { onSelect: () => setWriteOffOpen(true) } : undefined,
    markSettled: canMarkAlreadySettled
      ? { onSelect: () => setAlreadySettledOpen(true) }
      : undefined,
    undoSettled: canUndoSettlement ? { onSelect: () => setUndoSettlementOpen(true) } : undefined,
    manageAbonado: canManageAbonado ? { onSelect: () => void openManageAbonado() } : undefined,
    edit: gates.canEdit ? { onSelect: () => setEditOpen(true) } : undefined,
    reschedule: gates.canReschedule ? { onSelect: () => setRescheduleOpen(true) } : undefined,
    markNoShow: gates.canMarkNoShow ? { onSelect: () => setNoShowOpen(true) } : undefined,
    revertNoShow: gates.canRevertNoShow ? { onSelect: revertNoShow } : undefined,
    cancel: gates.canCancel ? { onSelect: () => setCancelOpen(true) } : undefined,
    releaseBlock: gates.canReleaseBlock ? { onSelect: () => setReleaseBlockOpen(true) } : undefined,
  }

  const deposit =
    (booking.depositStatus === 'paid' || booking.depositStatus === 'captured') &&
    (booking.depositAmount ?? 0) > 0
      ? { amount: booking.depositAmount ?? 0, method: booking.paymentMethod ?? null }
      : null

  // Salir con un cobro en duda: si hay camino al servidor se refresca, así el tablero
  // muestra si entró. El reintento queda guardado con el turno de todos modos.
  function closeModal() {
    if (retryTotal !== null) refreshKeepingCharges(onMutated)
    onClose()
  }

  // Pasar al siguiente es cerrar este y abrir otro.
  function goNext() {
    if (!next) return
    if (retryTotal !== null) refreshKeepingCharges(onMutated)
    next.onOpen()
  }

  function charge(): boolean {
    if (turnLocked || consumosLoading) return false
    form.noteSubmitted()
    return submitQuickCharge(form.plan, form.method, restLost)
  }

  async function onConfirmNoShow() {
    const res = await confirmNoShow()
    // Un ausente no tiene nada más para hacer acá: el "Deshacer" queda en el aviso.
    if (res.success) onClose()
    return res
  }

  async function onConfirmVoid(entry: BookingChargeEntry): Promise<ActionResult> {
    const res = await voidCharge(entry.id)
    if (res.success) onChargeVoided?.(booking.id)
    return res
  }

  async function openManageAbonado() {
    if (!booking.abonadoId || !actions.getAbonadoBillingOverviewAction || loadingAbonado) return
    setError(null)
    setLoadingAbonado(true)
    let res: Awaited<ReturnType<NonNullable<typeof actions.getAbonadoBillingOverviewAction>>>
    try {
      res = await actions.getAbonadoBillingOverviewAction(booking.abonadoId)
    } catch {
      setError('No pudimos abrir el abonado. Probá de nuevo.')
      return
    } finally {
      setLoadingAbonado(false)
    }
    if (!res.success) {
      setError(res.error)
      return
    }
    setAbonadoTarget({
      abonadoId: res.overview.abonadoId,
      contactName: res.overview.contactName,
      pricePerSession: res.overview.pricePerSession,
      billingMode: res.overview.billingMode,
      agreedAmount: res.overview.agreedAmount,
      coveredMonths: res.overview.coverage.coveredMonths,
      remainingPackSessions: res.overview.coverage.remainingPackSessions,
    })
  }

  async function onConfirmAlreadySettled(): Promise<ActionResult> {
    if (!actions.settleBookingsBatchAction) {
      return { success: false, error: 'Acción no disponible.' }
    }
    const res = await actions.settleBookingsBatchAction({
      bookingIds: [booking.id],
      paymentOrigin: 'already_settled',
      amount: 0,
      clientIdempotencyKey: settleIdempotencyKey,
    })
    if (!res.success) return { success: false, error: res.error }
    onSettled?.(res)
    setLastId(null)
    toast({ title: 'Anotado: ya lo pagó antes', variant: 'success' })
    onMutated()
    return { success: true }
  }

  async function onConfirmUndoSettlement(): Promise<ActionResult> {
    if (!actions.voidSettlementAction || !booking.settlementId) {
      return { success: false, error: 'Acción no disponible.' }
    }
    const res = await actions.voidSettlementAction({ settlementId: booking.settlementId })
    if (res.success) {
      setLastId(null)
      toast({ title: 'Saldado deshecho', variant: 'success' })
      onMutated()
    }
    return res
  }

  async function onConfirmReleaseBlock(): Promise<ActionResult> {
    if (!actions.releaseBlockAction) {
      return {
        success: false,
        error: 'No pudimos liberar el bloqueo. Recargá la pantalla y probá de nuevo.',
      }
    }
    const res = await actions.releaseBlockAction(booking.id)
    if (res.success) {
      // Sin onClose(): el bloqueo desaparece de `bookings` tras el DELETE, y el
      // caller (HoyShell/BookingGrid) cierra el modal solo cuando ya no lo encuentra.
      toast({ title: 'Bloqueo liberado', variant: 'success' })
      setLastId(null)
      onMutated()
    }
    return res
  }

  return (
    <>
      <Dialog
        open
        onOpenChange={(open) => {
          // No se cierra a la mitad de un cobro ni de una tanda de cantina: un cierre
          // por error dejaría el resultado sin mirar.
          if (!open && !(isSubmitting || isRefreshing || loadingAbonado || canteenBusy)) {
            closeModal()
          }
        }}
      >
        <DialogContent
          // Una columna de 480 px (Caja Rápida, 2026-12-04): sin equipos lado a lado.
          size="default"
          className="focus:outline-hidden md:max-h-[calc(100dvh-2rem)]"
          // Con mouse el foco va al monto: Enter cobra enseguida. Con el dedo arranca en
          // el diálogo (el campo abriría el teclado antes de que se lea nada).
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            const fine = window.matchMedia('(pointer: fine)').matches
            const amount = fine ? document.getElementById(`hoy-cobro-${booking.id}-monto`) : null
            if (amount instanceof HTMLInputElement) amount.focus()
            else if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus()
          }}
        >
          <HoyChargeModalHeader
            name={name}
            courtName={courtName}
            courtFormat={court && court.capacity >= 8 ? court.capacity / 2 : undefined}
            timeStart={booking.timeStart}
            timeEnd={booking.timeEnd}
            when={when}
            late={late}
            showBadge={!showCharge && !settled && !exitUnconfirmed && !awaitingRetry}
            visual={visual}
            menu={
              // Sin saber cómo se cerró el turno no se ofrece cambiarlo (se mira en la Grilla).
              view === 'charge' && !exitUnconfirmed && hasMenuItems(menuItems) ? (
                <HoyChargeModalMenu
                  items={menuItems}
                  disabled={turnLocked}
                  writeOffCents={cancha}
                  hasMatchCall={Boolean(booking.matchCall)}
                />
              ) : undefined
            }
          />

          <DialogBody className="gap-3">
            {view === 'canteen' && canteen ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <Button
                    type="button"
                    variant="link"
                    onClick={() => setView('charge')}
                    disabled={canteenBusy}
                    className="h-auto px-0"
                  >
                    <ArrowLeftIcon aria-hidden />
                    Volver al cobro
                  </Button>
                  <p className="text-sm font-semibold text-foreground">Sumar cantina</p>
                </div>
                <CanteenPicker
                  bookingId={booking.id}
                  actions={canteen}
                  onBusyChange={setCanteenBusy}
                  onDone={(noted) => {
                    setView('charge')
                    if (noted) reloadConsumos()
                  }}
                />
              </>
            ) : (
              <>
                {/* Un bloqueo o una hora de torneo no se cobran por turno: sin resumen. */}
                {!exitUnconfirmed && booking.type !== 'block' && !isTournament && (
                  <ChargeSummary
                    booking={booking}
                    canteenCents={canteenCents}
                    late={late}
                    onOpenCanteen={canAddCanteen ? () => setView('canteen') : undefined}
                    canteenDisabled={turnLocked}
                  />
                )}

                {!exitUnconfirmed && (historyEnabled || consumos.length > 0 || deposit) && (
                  <PaymentsList
                    deposit={deposit}
                    charges={history}
                    consumos={consumos}
                    loading={historyLoading}
                    failed={historyFailed}
                    onRetry={reloadHistory}
                    onVoid={historyEnabled ? setVoidTarget : undefined}
                    onRemoveConsumo={removeConsumo}
                    disabled={turnLocked}
                  />
                )}

                {consumosFailed && (
                  // "No hay anotados" y "no pudimos ver" no son lo mismo: sin este aviso un
                  // fallo de lectura cobraba solo la cancha y las birras quedaban sin cobrar.
                  <Notice
                    tone="warning"
                    role="status"
                    action={
                      <Button
                        type="button"
                        variant="link"
                        onClick={reloadConsumos}
                        disabled={locked}
                        className="shrink-0"
                      >
                        Reintentar
                      </Button>
                    }
                  >
                    No pudimos ver si hay cantina anotada.
                  </Notice>
                )}

                {showCharge && (
                  <QuickChargeFields
                    form={form}
                    disabled={turnLocked || consumosLoading}
                    idPrefix={`hoy-cobro-${booking.id}`}
                    onSubmit={() => void charge()}
                    slideOnly={restLost}
                  />
                )}

                {showCharge && offerRest && (
                  <QuickChargeRest
                    value={form.rest}
                    onChange={form.setRest}
                    restCents={restCents}
                    disabled={turnLocked || consumosLoading}
                  />
                )}

                {/* Con un reintento a la vista el motivo va siempre: el botón queda apagado. */}
                {settlementOpen && (!exitUnconfirmed || awaitingRetry) && (
                  <SettlementInDoubtNotice />
                )}

                {awaitingRetry && (
                  <>
                    <Notice tone="error" title={retryRejection ?? undefined}>
                      Se cortó la conexión y no sabemos si ese cobro entró. Reintentalo antes de
                      cobrar otra cosa: si ya había entrado, no se cobra dos veces.
                    </Notice>
                    {/* Reintenta el mismo cobro con la misma clave: no puede cobrar dos veces. */}
                    <Button
                      type="button"
                      onClick={retryUnconfirmedCharge}
                      disabled={locked || settlementOpen}
                      isLoading={isPending}
                      className="w-full"
                    >
                      {!isPending && <ArrowClockwiseIcon aria-hidden />}
                      {isPending ? 'Cobrando...' : retryChargeLabel(retryTotal, retryWriteOffCents)}
                    </Button>
                    <DiscardRetry disabled={locked} onDiscard={discardUnconfirmedCharge} />
                  </>
                )}

                {!showCharge && !awaitingRetry && (
                  <HoyChargeModalPaymentStatus
                    booking={booking}
                    locked={locked}
                    settled={settled}
                    unconfirmedExitDay={unconfirmedExitDay}
                    onClose={onClose}
                    next={next ? { ...next, onOpen: goNext } : undefined}
                    canConfirmDeposit={canConfirmDeposit}
                    confirmDepositPaymentAction={actions.confirmDepositPaymentAction}
                    onMutated={onMutated}
                    isTournament={isTournament}
                  />
                )}
              </>
            )}
          </DialogBody>

          {view === 'charge' && (
            // Sin nada adentro (sin cobro y sin siguiente) el pie no ocupa lugar.
            <DialogFooter className="[&:not(:has(>:not(:empty)))]:hidden">
              {error && <Notice tone="error">{error}</Notice>}
              {showCharge && (
                <QuickChargeCta
                  plan={ctaPlan}
                  isPending={isPending}
                  disabled={turnLocked || consumosLoading}
                  onConfirm={charge}
                  slide={restLost}
                />
              )}
              {next && !settled && !exitUnconfirmed && (
                <button
                  type="button"
                  onClick={goNext}
                  disabled={locked}
                  className="-mx-2 flex min-h-12 items-center justify-between gap-3 rounded-xl px-2 text-left text-sm transition-colors hover:bg-accent/50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 md:min-h-10"
                >
                  <span className="min-w-0 truncate text-muted-foreground">
                    Siguiente para cobrar:{' '}
                    <span className="font-medium text-foreground">
                      {next.name}
                      {next.courtName ? ` · ${next.courtName}` : ''}
                    </span>
                  </span>
                  <ArrowRightIcon aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
                </button>
              )}
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>

      {writeOffActions && (
        <WriteOffConfirm
          open={writeOffOpen}
          onOpenChange={setWriteOffOpen}
          bookingId={booking.id}
          pendingCents={cancha}
          paidCents={booking.totalPaid ?? 0}
          actions={writeOffActions}
          onDone={(cents) => {
            onWrittenOff?.(booking.id, cents)
            onMutated()
          }}
        />
      )}

      <VoidChargeDialog
        target={voidTarget}
        ended={booking.status === 'completed' || hasEnded}
        onClose={() => setVoidTarget(null)}
        onConfirm={onConfirmVoid}
      />

      <HoyChargeModalDialogs
        booking={booking}
        name={name}
        hasEnded={hasEnded}
        nowMs={nowMs}
        cancellationPolicyHours={cancellationPolicyHours}
        lateCancelHours={lateCancelHours}
        courts={courts}
        court={court}
        dayBookings={dayBookings}
        daySlots={daySlots}
        gates={gates}
        actions={actions}
        matchCallOpen={matchCallOpen}
        setMatchCallOpen={setMatchCallOpen}
        courtName={courtName}
        rescheduleOpen={rescheduleOpen}
        setRescheduleOpen={setRescheduleOpen}
        editOpen={editOpen}
        setEditOpen={setEditOpen}
        noShowOpen={noShowOpen}
        setNoShowOpen={setNoShowOpen}
        cancelOpen={cancelOpen}
        setCancelOpen={setCancelOpen}
        releaseBlockOpen={releaseBlockOpen}
        setReleaseBlockOpen={setReleaseBlockOpen}
        onMutated={onMutated}
        onSettled={onSettled}
        setLastId={setLastId}
        onConfirmNoShow={onConfirmNoShow}
        onConfirmReleaseBlock={onConfirmReleaseBlock}
        alreadySettledOpen={alreadySettledOpen}
        setAlreadySettledOpen={setAlreadySettledOpen}
        undoSettlementOpen={undoSettlementOpen}
        setUndoSettlementOpen={setUndoSettlementOpen}
        abonadoTarget={abonadoTarget}
        setAbonadoTarget={setAbonadoTarget}
        onConfirmAlreadySettled={onConfirmAlreadySettled}
        onConfirmUndoSettlement={onConfirmUndoSettlement}
      />
    </>
  )
}
