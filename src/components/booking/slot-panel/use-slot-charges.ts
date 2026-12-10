'use client'

import { useEffect, useState, useTransition } from 'react'
import * as Sentry from '@sentry/nextjs'
import { newChargeLine, type ChargeLine } from '@/components/admin/SplitPaymentFields'
import type { MethodKey } from '@/lib/payment-method'
import { toast } from '@/hooks/use-toast'
import { formatArs } from '@/lib/format'
import type { GridBooking } from '@/lib/booking/grid-cells'
import type { BookingConsumo } from '@/modules/canteen/canteen.types'
import { chargeMode } from './charge-copy'
import type { QuickChargePlan } from './quick-charge'
import type { BookingChargeEntry } from './actions'
import type { ChargeInput, SlotPanelActions } from './actions'
import { rowDisplayName } from '@/lib/dashboard/day-bookings'
import {
  isChangedBalanceRejection,
  isUncheckedKeyRejection,
  type ActionResult,
} from '@/shared/types/action-result'
import {
  getChargeAttempt,
  hasOpenSettlement,
  hasOtherAttempts,
  refreshKeepingCharges,
  setChargeAttempt,
  useChargeAttempt,
  useHasOpenSettlement,
  type ChargeAttempt,
  type ConsumoLeg,
} from './unconfirmed-charges'

const NO_CONSUMOS: BookingConsumo[] = []
const NO_HISTORY: BookingChargeEntry[] = []

/**
 * Estado y handlers de "cobrar" del panel del turno: las líneas de pago, el
 * cobro sin resolver, el error y las tres mutaciones (cobrar, marcar ausente,
 * deshacerlo). Extraído de `BookingSlotPanel` para bajarlo de tamaño.
 *
 * `resetLastId` llega inyectada porque el reset por cambio de turno vive en
 * el orquestador (toca también `noShowOpen`/`canteenOpen`/`rescheduleOpen`,
 * que este hook no conoce) — acá sólo se dispara el MISMO `setLastId(null)`
 * que antes vivía inline al final de cada mutación exitosa, para forzar un
 * estado limpio en el próximo render aunque `booking.id` no haya cambiado.
 */
export function useSlotCharges({
  booking,
  hasEnded,
  actions,
  notifyMutated,
  resetLastId,
  onRejected,
  onPaidInFull,
  onWrittenOff,
  withConsumos = false,
  withHistory = false,
}: {
  booking: GridBooking | null
  hasEnded: boolean
  actions: SlotPanelActions | undefined
  /**
   * `discarded`: no se anotó nada (se descartó, o rechazaron un reintento porque el
   * saldo ya era otro), así que puede que los datos en pantalla no cambien.
   */
  notifyMutated: (discarded?: boolean) => void
  /** Algo se resolvió: quien llama deja su formulario como nuevo. */
  resetLastId?: () => void
  /**
   * El servidor rechazó el cobro (del turno o de un consumo anotado) y ese cobro no
   * entró, con el mismo mensaje que queda en pantalla. El caso que importa: el
   * sistema dio el turno por jugado con el modal abierto, y sin refrescar cada
   * reintento vuelve a salir por el camino viejo y a fallar. No se llama cuando
   * rechazan un reintento sin mirar la key: ahí no se sabe si entró. `null`: el
   * motivo ya salió como aviso (reintento con el saldo cambiado), no repetirlo.
   */
  onRejected?: (reason: string | null) => void
  /**
   * El servidor confirmó un cobro de al menos lo que se veía faltar del turno al
   * mandarlo (los consumos anotados no cuentan: son de cantina). No garantiza que
   * no quede saldo (otro puesto pudo subir el precio): si queda, el refresco trae
   * el turno debiendo y quien escucha tiene que descartar este aviso. Corre antes
   * de `notifyMutated`.
   */
  onPaidInFull?: (bookingId: string) => void
  /**
   * Un cobro con "No los van a pagar" (G9, docs/planning/2026-12-06-grilla-compu/)
   * anotó el resto como "No pagó" (`cents` > 0), o se deshizo desde el aviso (0).
   * Corre antes de `notifyMutated`.
   */
  onWrittenOff?: (bookingId: string, cents: number) => void
  /**
   * Solo el modal de cobro de Hoy suma los consumos anotados al cobro de "Todo junto".
   * Los demás (la tarjeta de "Cobrar varios", el cobro de /reservas/[id]) comparten
   * este hook pero no los muestran: sin esta marca cada tarjeta leería los consumos
   * del servidor para nada.
   */
  withConsumos?: boolean
  /**
   * Caja Rápida (docs/decisions/2026-12-04-caja-rapida.md): trae los pagos ya
   * registrados del turno para mostrarlos con su × de anular. Solo el bloque de la
   * Caja Rápida los muestra; sin esta marca no se pide nada.
   */
  withHistory?: boolean
}) {
  const [isPending, startTransition] = useTransition()
  // El error queda atado al turno: al pasar a otro se va solo, sin que quien llama
  // tenga que limpiarlo durante el render.
  const [errorState, setErrorState] = useState<{
    bookingId: string | null
    message: string
  } | null>(null)
  const currentBookingId = booking?.id ?? null
  const error = errorState?.bookingId === currentBookingId ? errorState.message : null
  function setError(message: string | null) {
    setErrorState(message === null ? null : { bookingId: currentBookingId, message })
  }
  const [lines, setLines] = useState<ChargeLine[]>([])

  const mode = booking ? chargeMode(booking, hasEnded) : null
  const pending = booking?.pending ?? 0
  /**
   * El cobro de este turno que salió y todavía no se resolvió (`unconfirmed-charges`),
   * lo haya mandado esta pantalla u otra. R3 de la revisión del PR #326: la clave
   * sobrevive a un corte a propósito (si el cobro entró, otra clave lo cobraría dos
   * veces), pero mientras sobrevive cualquier OTRO cobro igual viajaría con ella y el
   * servidor lo tomaría por reintento (aviso verde y plata que no entra). Por eso lo
   * único que se puede mandar es ESE mismo, o descartarlo a sabiendas. Un reintento
   * rechazado sin mirar la clave (`rejectUncheckedKey`) no resuelve la duda: sigue,
   * con el motivo.
   *
   * Sin `mode` ni cantina por cobrar (`openForConsumos`) no hay dónde reintentar: no
   * traba nada.
   */
  const stored = useChargeAttempt(booking?.id ?? null)
  // Turno al que todavía se le puede cobrar algo: la cancha (`mode`) o, en la Caja
  // Rápida, lo anotado de cantina aunque la cancha ya esté paga.
  const openForConsumos =
    withConsumos &&
    booking !== null &&
    booking.type !== 'block' &&
    booking.type !== 'tournament' &&
    !booking.settlementId &&
    (booking.status === 'confirmed' || booking.status === 'completed')
  const attempt = mode !== null || openForConsumos ? stored : null
  const retryCharge = attempt?.inDoubt ? attempt : null
  // Un saldado sin confirmar del turno fijo de este turno: su reintento puede cobrarlo,
  // así que acá no se cobra suelto. Sin plata que cobrar ni un cobro de la cancha por
  // reintentar (que `runCharge` no deja salir) no traba nada.
  const retriesCourt = retryCharge !== null && retryCharge.charges.length > 0
  const settlementOpen =
    useHasOpenSettlement(booking?.abonadoId) && ((mode !== null && pending > 0) || retriesCourt)
  // Con un envío anotado manda el registro: la duda y los botones habilitados salen
  // en el mismo render, y un envío salido de otra pantalla también traba esta.
  const isSending = attempt ? attempt.sending : isPending

  // ── Consumos anotados al turno (migr. 116, docs/decisions/2026-11-17-consumos-
  // anotados-al-turno.md). Se cobran JUNTO con el turno, pero son otro circuito de
  // plata (cantina, no `category='booking'`): primero se saldan los anotados con
  // `settleTab` y después corre la acción de cobro del turno de siempre, sin
  // tocarla. Cada pata es idempotente y verdadera por sí sola, así que si la
  // segunda falla el consumo queda cobrado y el turno sigue por cobrar.
  const consumosEnabled =
    withConsumos &&
    Boolean(
      actions?.listBookingConsumosAction && actions.settleTabAction && actions.cancelTabAction,
    )
  const listConsumos = consumosEnabled ? actions?.listBookingConsumosAction : undefined
  const bookingId = booking?.id ?? null
  const canCharge = mode !== null || openForConsumos
  const [consumosState, setConsumosState] = useState<{
    bookingId: string
    items: BookingConsumo[]
  } | null>(null)
  // El turno cuya primera lectura falló: sin esto un fallo (límite de pedidos, red) se
  // veía igual que "no hay anotados" y se cobraba solo la cancha sin avisar.
  const [consumosFailedFor, setConsumosFailedFor] = useState<string | null>(null)
  const [consumosTick, setConsumosTick] = useState(0)
  // El turno para el que se destildó "Cobrar con el turno": otro turno arranca tildado.
  const [leftOutFor, setLeftOutFor] = useState<string | null>(null)
  const includeConsumos = leftOutFor !== bookingId
  const consumos =
    consumosState && consumosState.bookingId === bookingId ? consumosState.items : NO_CONSUMOS

  // Hasta que llega la primera lectura de ESTE turno no se sabe si hay anotados: el botón de
  // cobrar espera, para no cobrar solo la cancha con las birras todavía en camino.
  const consumosLoaded = consumosState?.bookingId === bookingId
  const consumosAwaited = consumosEnabled && canCharge && bookingId !== null
  const consumosFailed = consumosAwaited && !consumosLoaded && consumosFailedFor === bookingId
  const consumosLoading = consumosAwaited && !consumosLoaded && consumosFailedFor !== bookingId

  useEffect(() => {
    if (!bookingId || !listConsumos || !canCharge) return
    let alive = true
    listConsumos({ bookingId })
      .then((res) => {
        if (!alive) return
        if (res.success) {
          setConsumosState({ bookingId, items: res.consumos })
          setConsumosFailedFor(null)
        } else {
          setConsumosFailedFor(bookingId)
        }
      })
      .catch((err: unknown) => {
        Sentry.captureException(err)
        if (alive) setConsumosFailedFor(bookingId)
      })
    return () => {
      alive = false
    }
  }, [bookingId, listConsumos, canCharge, consumosTick])

  // ── Historial de pagos del turno (Caja Rápida, migr. 125) ──────────────────────
  const listHistory = withHistory ? actions?.listBookingChargesAction : undefined
  const [historyState, setHistoryState] = useState<{
    bookingId: string
    items: BookingChargeEntry[]
  } | null>(null)
  const [historyFailedFor, setHistoryFailedFor] = useState<string | null>(null)
  const [historyTick, setHistoryTick] = useState(0)
  const history =
    historyState && historyState.bookingId === bookingId ? historyState.items : NO_HISTORY
  const historyLoaded = historyState?.bookingId === bookingId
  const historyFailed = Boolean(listHistory) && !historyLoaded && historyFailedFor === bookingId
  const historyLoading = Boolean(listHistory) && !historyLoaded && historyFailedFor !== bookingId

  useEffect(() => {
    if (!bookingId || !listHistory) return
    let alive = true
    listHistory({ bookingId })
      .then((res) => {
        if (!alive) return
        if (res.success) {
          setHistoryState({ bookingId, items: res.charges })
          setHistoryFailedFor(null)
        } else {
          setHistoryFailedFor(bookingId)
        }
      })
      .catch((err: unknown) => {
        Sentry.captureException(err)
        if (alive) setHistoryFailedFor(bookingId)
      })
    return () => {
      alive = false
    }
    // `booking?.pending` y `booking?.totalPaid`: un cobro desde otro puesto cambia el
    // saldo y la lista tiene que acompañar.
  }, [bookingId, listHistory, historyTick, booking?.pending, booking?.totalPaid])

  function reloadHistory() {
    setHistoryFailedFor(null)
    setHistoryTick((t) => t + 1)
  }

  /**
   * Anula UN pago (la × de la lista). Devuelve el `ActionResult` para el diálogo de
   * confirmación, que muestra el error. Con un cobro sin confirmar no se anula nada:
   * primero hay que resolver esa duda.
   */
  async function voidCharge(cashFlowId: string): Promise<ActionResult> {
    const voidAction = actions?.voidBookingChargeAction
    if (!booking || !voidAction) return { success: false, error: 'Acción no disponible.' }
    // Mira el registro entero, no `attempt`: con la cancha ya paga (`mode` null) un
    // cobro sin confirmar sigue ahí y su reintento podría caer sobre este pago.
    if (stored?.inDoubt || stored?.sending) {
      return { success: false, error: 'Primero resolvé el cobro que quedó sin confirmar.' }
    }
    const bookingId = booking.id
    try {
      const res = await voidAction({ bookingId, cashFlowId })
      if (!res.success) {
        reloadHistory()
        return { success: false, error: res.error }
      }
      toast({ title: `Pago anulado de ${formatArs(res.amount)}`, variant: 'success' })
      reloadHistory()
      resetLastId?.()
      notifyMutated()
      return { success: true }
    } catch (err) {
      Sentry.captureException(err)
      reloadHistory()
      return {
        success: false,
        error: 'No pudimos confirmar si se anuló. Mirá la lista de pagos y probá de nuevo.',
      }
    }
  }

  function reloadConsumos() {
    setConsumosFailedFor(null)
    setConsumosTick((t) => t + 1)
  }

  /**
   * Corre la mutación real (misma Server Action, mismo guard, mismo toast y
   * manejo de error en los tres modos) a partir de un array de cargos ya
   * validado. La usan `submitCharge` (con `lines`) y `submitPartialCharge`
   * (con el cargo armado en el momento, sin depender de `lines` porque
   * `setState` es async y todavía no se actualizó en el mismo click).
   *
   * El envío se anota ANTES de salir: si la pantalla se desmonta con el pedido en
   * camino, la clave ya quedó guardada. `retryOf` es el cobro en duda que se reenvía.
   */
  function runCharge(
    charges: ChargeInput[],
    total: number,
    legs: ConsumoLeg[] = [],
    owed = pending,
    retryOf?: ChargeAttempt,
    writeOffRest = retryOf?.writeOffRest ?? false,
  ) {
    const settleConsumo = actions?.settleTabAction
    if (!booking || !actions) return
    // Con el saldado en duda no sale ni el reintento de un cobro anterior: si ese no
    // había entrado y entra ahora, el saldado reintentado lo cobra de nuevo.
    if (charges.length > 0 && hasOpenSettlement(booking.abonadoId)) return
    // Un reintento sale aunque a la cancha ya no le falte nada: solo el servidor sabe si
    // había entrado. Si el turno sigue confirmado va como adelanto, que no lo da por jugado.
    const paidUpVia = booking.status === 'completed' ? 'settle' : 'advance'
    const via = mode ?? (retryOf ? paidUpVia : null)
    // Sin cancha que cobrar solo se puede saldar lo anotado (Caja Rápida).
    if (charges.length > 0 ? !via : legs.length === 0) return
    if (legs.length > 0 && !settleConsumo) return
    const bookingId = booking.id
    // Se lee del registro y no del render: dos toques antes de repintar no sacan dos.
    if (getChargeAttempt(bookingId) !== (retryOf ?? null)) return
    const isRetry = retryOf !== undefined
    const key = retryOf?.key ?? crypto.randomUUID()
    // Como `owed`: la foto del primer envío, no la de ahora.
    const paid = retryOf ? retryOf.paid : (booking.totalPaid ?? undefined)
    const legsTotal = legs.reduce((sum, l) => sum + l.total, 0)
    const sent: ChargeAttempt = {
      key,
      charges,
      total,
      legs,
      owed,
      paid,
      sending: true,
      inDoubt: isRetry,
      rejection: retryOf?.rejection ?? null,
      ...(writeOffRest ? { writeOffRest: true } : {}),
    }
    setChargeAttempt(bookingId, sent)
    // El aviso lo dibuja SlotChargeSection junto al botón de reintentar.
    const keepUnconfirmed = (rejection: string | null) => {
      setChargeAttempt(bookingId, { ...sent, sending: false, inDoubt: true, rejection })
      startTransition(() => setError(null))
    }
    startTransition(async () => {
      try {
        // 1. Los consumos anotados, antes que el turno. Si uno falla, el turno todavía
        // no se tocó: nada quedó a medias salvo los anotados que ya se saldaron.
        let settledCents = 0
        for (const leg of legs) {
          const legRes = await settleConsumo!({
            tabId: leg.tabId,
            charges: [{ amount: leg.total, method: leg.method }],
            clientIdempotencyKey: leg.key,
          })
          if (!legRes.success) {
            const message =
              settledCents > 0
                ? `Ya se cobró parte de lo anotado (${formatArs(settledCents)}). ${legRes.error}`
                : legRes.error
            // Sin `onRejected`: avisa "no se cobró" y refresca, y acá no se sabe.
            if (isRetry && isUncheckedKeyRejection(legRes)) {
              keepUnconfirmed(message)
              return
            }
            setChargeAttempt(bookingId, null)
            startTransition(() => {
              setError(message)
              reloadConsumos()
            })
            onRejected?.(message)
            return
          }
          settledCents += leg.total
        }

        // 2. El turno, por la acción de siempre. Si solo había cantina, ya está.
        if (charges.length === 0) {
          setChargeAttempt(bookingId, null)
          toast({ title: `Cobro registrado de ${formatArs(legsTotal)}`, variant: 'success' })
          setConsumosState({ bookingId, items: [] })
          reloadHistory()
          resetLastId?.()
          notifyMutated()
          return
        }
        // Un reintento dice además cómo estaba la plata al salir: la key no ve lo que se
        // cobró desde otro dispositivo en el medio.
        const input = {
          bookingId,
          charges,
          clientIdempotencyKey: key,
          ...(isRetry && { expectedPendingCents: owed, expectedPaidCents: paid }),
        }
        const res =
          via === 'settle'
            ? await actions.chargeDebtAction(input)
            : via === 'finish'
              ? await actions.completeAndChargeBookingAction(input)
              : await actions.addBookingChargeAction(input)
        // Sin `onRejected` (ni refresco): si el cobro había entrado, en Hoy el
        // turno saldría de la lista, el modal se cerraría solo y quedaría un aviso
        // de que falló.
        if (isRetry && isUncheckedKeyRejection(res)) {
          keepUnconfirmed(
            legsTotal > 0
              ? `Lo anotado ya quedó cobrado (${formatArs(legsTotal)}). ${res.error}`
              : res.error,
          )
          if (legsTotal > 0) reloadConsumos()
          return
        }
        setChargeAttempt(bookingId, null)
        if (isChangedBalanceRejection(res)) {
          announceChangedBalance(res.error, legsTotal)
          return
        }
        if (!res.success) {
          // Después del await, un set* suelto ya no es parte de la transición: se pintaba un
          // render antes de que `pending` bajara, con los controles todavía deshabilitados.
          const reason = ('error' in res && res.error) || 'No se pudo registrar el cobro.'
          const message =
            legsTotal > 0
              ? `Lo anotado ya quedó cobrado (${formatArs(legsTotal)}). Falta cobrar el turno: ${reason}`
              : reason
          startTransition(() => {
            setError(message)
            if (legsTotal > 0) reloadConsumos()
          })
          onRejected?.(message)
          return
        }
        // Con la cancha ya sin saldo (`mode` null) no queda resto para anotar.
        const rest = writeOffRest && mode ? owed - total : 0
        if (rest > 0) {
          await writeOffRestAfterCharge(bookingId, total, rest)
        } else {
          toast({
            title: `Cobro registrado de ${formatArs(total + legsTotal)}`,
            variant: 'success',
          })
        }
        reloadHistory()
        // Lo anotado ya está cobrado: no puede quedar en pantalla hasta la próxima lectura.
        if (legsTotal > 0) setConsumosState({ bookingId, items: [] })
        // La cancha quedó paga pero lo anotado sigue sin cobrar: la cuenta no cerró.
        const consumosLeft = legs.length === 0 && consumos.length > 0
        if (total >= owed && !consumosLeft) onPaidInFull?.(bookingId)
        resetLastId?.()
        notifyMutated()
      } catch (err) {
        Sentry.captureException(err)
        keepUnconfirmed(null)
      }
    })
  }

  /**
   * El reintento no se anotó porque lo que falta ya es otro: no queda nada en duda y
   * la pantalla está vieja. El motivo va como aviso y no adentro del formulario porque
   * al refrescar el turno puede salir de la lista o mostrarse cobrado, y nombra el
   * turno porque en "Cobrar varios" hay varios a la vista.
   */
  function announceChangedBalance(reason: string, legsTotal: number) {
    if (!booking) return
    toast({
      title:
        legsTotal > 0 ? `Lo anotado ya quedó cobrado (${formatArs(legsTotal)}). ${reason}` : reason,
      description: `${rowDisplayName(booking)} · ${booking.timeStart}`,
      variant: 'destructive',
    })
    if (legsTotal > 0) {
      setConsumosState(null)
      reloadConsumos()
    }
    resetLastId?.()
    if (onRejected) onRejected(null)
    else notifyMutated(true)
  }

  /**
   * El segundo paso de "No los van a pagar": el cobro ya entró y el resto se anota
   * como "No pagó", con el mismo `expectedPendingCents` que el "No pagó" del ⋯ (si el
   * saldo cambió en el medio, el servidor lo rechaza). Si falla, lo cobrado queda
   * y se avisa que el resto sigue debiendo: se puede repetir desde el ⋯.
   */
  async function writeOffRestAfterCharge(bookingId: string, charged: number, rest: number) {
    const writeOff = actions?.writeOffBookingAction
    const undoWriteOff = actions?.undoWriteOffAction
    let res: ActionResult<{ amount: number }>
    try {
      res = writeOff
        ? await writeOff({ bookingId, expectedPendingCents: rest })
        : { success: false, error: 'No está disponible.' }
    } catch (err) {
      Sentry.captureException(err)
      res = { success: false, error: 'Revisá tu conexión.' }
    }
    if (!res.success) {
      toast({ title: `Cobro registrado de ${formatArs(charged)}`, variant: 'success' })
      const reason = res.error
      startTransition(() =>
        setError(
          `Se cobró ${formatArs(charged)}, pero no pudimos anotar que no pagó ${formatArs(rest)} (${reason}). Sigue debiendo: si no lo van a pagar, usá "No pagó" en el ⋯.`,
        ),
      )
      return
    }
    const lost = res.amount
    toast({
      title: `Cobro registrado de ${formatArs(charged)} · No pagó ${formatArs(lost)}`,
      variant: 'success',
      ...(undoWriteOff
        ? {
            action: {
              label: 'Deshacer',
              onClick: () => {
                void undoWriteOff({ bookingId })
                  .then((r) => {
                    if (!r.success) {
                      toast({ title: r.error ?? 'No se pudo deshacer.', variant: 'destructive' })
                      return
                    }
                    toast({ title: 'Se deshizo el "No pagó"', variant: 'success' })
                    onWrittenOff?.(bookingId, 0)
                    notifyMutated()
                  })
                  .catch((err: unknown) => {
                    Sentry.captureException(err)
                    toast({ title: 'No se pudo deshacer.', variant: 'destructive' })
                  })
              },
            },
          }
        : {}),
    })
    onWrittenOff?.(bookingId, lost)
  }

  /**
   * Los consumos anotados que viajan con un cobro de "Todo junto", o `null` (con el
   * error ya puesto) si no se pueden cobrar así. Un solo medio de pago para todo, y
   * no "Otro": `settleTab` no lo admite, y partir el medio entre la cancha y la
   * cantina sería inventar a cuál de los dos le toca cada línea. Con el pago ya
   * dividido en varios medios los consumos no viajan (el modal lo muestra con la
   * casilla destildada) y quedan anotados para después.
   */
  function consumoLegsFor(charges: ChargeInput[]): ConsumoLeg[] | null {
    if (!consumosEnabled || !includeConsumos || consumos.length === 0) return []
    const first = charges[0]
    if (charges.length !== 1 || !first) return []
    const method = first.method
    if (method === 'other') {
      setError(
        'Los consumos no se cobran con "Otro". Elegí efectivo, transferencia o MercadoPago, o destildá "Cobrar con el turno".',
      )
      return null
    }
    return consumos.map((c) => ({
      tabId: c.tabId,
      total: c.totalAmount,
      key: crypto.randomUUID(),
      method,
    }))
  }

  /** Quita un consumo anotado por error: devuelve el stock (`cancelTab`). */
  function removeConsumo(tabId: string) {
    const cancelConsumo = actions?.cancelTabAction
    if (!cancelConsumo || attempt) return
    setError(null)
    startTransition(async () => {
      try {
        const res = await cancelConsumo({ tabId, reason: 'Se quitó del turno al cobrar' })
        startTransition(() => {
          if (!res.success) {
            setError(res.error)
            return
          }
          toast({ title: 'Consumo quitado del turno', variant: 'success' })
          reloadConsumos()
        })
      } catch (err) {
        Sentry.captureException(err)
        startTransition(() => setError('No se pudo quitar. Revisá tu conexión y probá de nuevo.'))
      }
    })
  }

  /**
   * Valida `lines` y cobra. Único caller manual de la mutación: el "Cobrar
   * todo en efectivo" de un toque se fue con D3 — ahora `lines[0]` SIEMPRE
   * arranca precargada con el pendiente, así que el botón de siempre ya manda
   * el monto completo salvo que el admin lo haya editado.
   */
  function submitCharge() {
    if (!booking || !actions || !mode || retryCharge || settlementOpen) return
    setError(null)

    const charges: ChargeInput[] = []
    for (const l of lines) {
      if (l.amountCents == null || l.amountCents <= 0) {
        setError('Todos los cobros deben tener un monto mayor a $0.')
        return
      }
      charges.push({ amount: l.amountCents, method: l.method })
    }
    if (charges.length === 0) {
      setError('Ingresá al menos una línea de cobro.')
      return
    }
    const total = charges.reduce((s, c) => s + c.amount, 0)
    if (total > pending) {
      setError(`El cobro total (${formatArs(total)}) supera lo pendiente (${formatArs(pending)}).`)
      return
    }
    // "Todo junto" es el único cobro que trae los consumos anotados (el equipo y el
    // jugador cobran solo cancha).
    const legs = consumoLegsFor(charges)
    if (legs === null) return
    runCharge(charges, total, legs)
  }

  /**
   * Cobra una PARTE de lo pendiente: la mitad (un equipo) o lo de un jugador.
   *
   * Mismo camino que `submitCharge` — misma Server Action, mismo guard,
   * mismo toast: lo único que cambia es el monto. El resto queda como saldo del
   * turno y aparece en Deudas hasta que lo paguen, que es exactamente el
   * control que pidió el mostrador.
   *
   * Tope defensivo contra lo pendiente: el backend ya lo valida y devolvería el
   * error, pero cobrar de más nunca puede depender de que el cliente calcule
   * bien. Con el turno casi saldado, "Pagó uno" cobra lo que queda y no más.
   */
  function submitPartialCharge(
    amountCents: number,
    method: MethodKey,
    team?: 1 | 2,
    /** "No los van a pagar" (G9): lo que falta después de este cobro se anota como "No pagó". */
    writeOffRest = false,
  ) {
    if (!booking || !mode || pending <= 0 || retryCharge || settlementOpen) return
    const amount = Math.min(amountCents, pending)
    if (amount <= 0) return
    setError(null)
    setLines([newChargeLine(amount, method, team)])
    runCharge(
      [{ amount, method, team }],
      amount,
      [],
      pending,
      undefined,
      writeOffRest && amount < pending,
    )
  }

  /**
   * El cobro de la Caja Rápida, ya planeado por `planQuickCharge`. Devuelve si sale
   * (para que el deslizable vuelva al principio cuando no). Los anotados viajan solo
   * cuando el plan cubre todo lo que falta, todos y enteros, con el mismo medio
   * (`quickMethod`: el elegido, que es el único dato si solo quedaba cantina).
   *
   * `writeOffRest`: "No los van a pagar" (G9). Solo con un pago parcial de un turno
   * que ya se jugó y sin cantina anotada: después del cobro, lo que falta se anota
   * como "No pagó".
   */
  function submitQuickCharge(
    plan: QuickChargePlan,
    quickMethod: MethodKey,
    writeOffRest = false,
  ): boolean {
    if (!booking || !actions || retryCharge || settlementOpen) return false
    if (plan.kind === 'blocked') {
      setError(plan.reason)
      return false
    }
    setError(null)
    const method = plan.charges[0]?.method
    let legs: ConsumoLeg[] = []
    if (plan.kind === 'full' && plan.withConsumos) {
      const legMethod = method ?? quickMethod
      if (legMethod === 'other') {
        setError('La cantina no se cobra con Otro. Elegí efectivo, transferencia o Mercado Pago.')
        return false
      }
      legs = consumos.map((c) => ({
        tabId: c.tabId,
        total: c.totalAmount,
        key: crypto.randomUUID(),
        method: legMethod,
      }))
      if (legs.length === 0 && plan.charges.length === 0) return false
    }
    const total = plan.charges.reduce((sum, c) => sum + c.amount, 0)
    if (total > pending) {
      setError(`El cobro (${formatArs(total)}) supera lo pendiente (${formatArs(pending)}).`)
      return false
    }
    const rest = writeOffRest && plan.kind === 'partial' && legs.length === 0
    runCharge(plan.charges, total, legs, pending, undefined, rest)
    return true
  }
  /** Reenvía el cobro que quedó sin confirmar: mismas líneas, misma key. */
  function retryUnconfirmedCharge() {
    if (!retryCharge || retryCharge.sending) return
    setError(null)
    const { charges, total, legs, owed } = retryCharge
    runCharge(charges, total, legs, owed, retryCharge)
  }

  /**
   * "Descartar" un reintento rechazado, sin saber si entró: clave nueva y todo
   * se relee, así lo próximo que se cobre parte del saldo real. Lo anotado se
   * olvida hasta la relectura (el botón de cobrar la espera).
   */
  function discardUnconfirmedCharge() {
    if (!booking || !retryCharge || retryCharge.sending) return
    const bookingId = booking.id
    const offline = () => setError('Sin conexión: descartalo cuando vuelva.')
    // Sin red no se puede releer el saldo, y el refresco recargaría la página.
    if (navigator.onLine === false) return offline()
    setError(null)
    const discard = () => {
      // Mientras se comprobaba la conexión pudo haberse reintentado.
      if (getChargeAttempt(bookingId) !== retryCharge) return
      setChargeAttempt(bookingId, null)
      setConsumosState(null)
      reloadConsumos()
      resetLastId?.()
      notifyMutated(true)
    }
    // Con otras dudas guardadas, esa recarga se las llevaría: antes, que el servidor conteste.
    if (hasOtherAttempts(bookingId)) refreshKeepingCharges(discard, offline)
    else discard()
  }

  async function confirmNoShow(): Promise<ActionResult> {
    if (!booking || !actions) return { success: false, error: 'Sin acciones disponibles.' }
    const bookingId = booking.id
    const res = await actions.markNoShowAction(bookingId)
    if (!res.success) return { success: false, error: res.error }
    const revert = actions.revertNoShowAction
    toast({
      title: 'Ausencia registrada',
      variant: 'success',
      ...(revert
        ? {
            action: {
              label: 'Deshacer',
              onClick: () => {
                // El panel pudo haberse cerrado: el fallo se avisa en otro toast,
                // no en el `error` del hook, que nadie estaría mirando.
                void revert(bookingId)
                  .then((r) => {
                    if (!r.success) {
                      toast({
                        title: r.error ?? 'No se pudo deshacer la ausencia.',
                        variant: 'destructive',
                      })
                      return
                    }
                    toast({ title: 'Ausencia deshecha', variant: 'success' })
                    notifyMutated()
                  })
                  .catch((err: unknown) => {
                    Sentry.captureException(err)
                    toast({ title: 'No se pudo deshacer la ausencia.', variant: 'destructive' })
                  })
              },
            },
          }
        : {}),
    })
    resetLastId?.()
    notifyMutated()
    return { success: true }
  }

  function revertNoShow() {
    if (!booking || !actions?.revertNoShowAction) return
    const bookingId = booking.id
    const revert = actions.revertNoShowAction
    setError(null)
    startTransition(async () => {
      const res = await revert(bookingId)
      // React 19: un set* después del await queda fuera de la transición y se
      // pinta con isPending todavía en true. Se re-envuelve.
      startTransition(() => {
        if (!res.success) {
          setError(res.error ?? 'No se pudo deshacer la ausencia.')
          return
        }
        toast({ title: 'Ausencia deshecha', variant: 'success' })
        resetLastId?.()
        notifyMutated()
      })
    })
  }

  return {
    isPending: isSending,
    /** Solo el envío salido de ESTA pantalla: es el que no la deja cerrar. */
    isSubmitting: isPending && isSending,
    error,
    setError,
    lines,
    setLines,
    mode,
    pending,
    submitCharge,
    submitPartialCharge,
    retryTotal: retryCharge
      ? retryCharge.total + retryCharge.legs.reduce((s, l) => s + l.total, 0)
      : null,
    /** Lo que el reintento además anota como "No pagó" (0 si nada). */
    retryWriteOffCents:
      retryCharge?.writeOffRest && mode ? Math.max(0, retryCharge.owed - retryCharge.total) : 0,
    retryRejection: retryCharge?.rejection ?? null,
    /** El turno es de un fijo con un saldado sin confirmar: no se cobra suelto. */
    settlementOpen,
    retryUnconfirmedCharge,
    discardUnconfirmedCharge,
    consumosEnabled,
    consumosLoading,
    consumosFailed,
    consumos,
    includeConsumos,
    setIncludeConsumos: (include: boolean) => setLeftOutFor(include ? null : bookingId),
    removeConsumo,
    reloadConsumos,
    history,
    historyLoading,
    historyFailed,
    reloadHistory,
    historyEnabled: Boolean(listHistory && actions?.voidBookingChargeAction),
    voidCharge,
    submitQuickCharge,
    confirmNoShow,
    revertNoShow,
  }
}
