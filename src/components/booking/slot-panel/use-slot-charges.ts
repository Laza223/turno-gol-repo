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
import type { ChargeInput, SlotPanelActions } from './actions'
import { rowDisplayName } from '@/lib/dashboard/day-bookings'
import {
  isChangedBalanceRejection,
  isUncheckedKeyRejection,
  type ActionResult,
} from '@/shared/types/action-result'
import {
  getChargeAttempt,
  hasOtherAttempts,
  refreshKeepingCharges,
  setChargeAttempt,
  useChargeAttempt,
  type ChargeAttempt,
  type ConsumoLeg,
} from './unconfirmed-charges'

const NO_CONSUMOS: BookingConsumo[] = []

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
  withConsumos = false,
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
   * Solo el modal de cobro de Hoy suma los consumos anotados al cobro de "Todo junto".
   * Los demás (la tarjeta de "Cobrar varios", el cobro de /reservas/[id]) comparten
   * este hook pero no los muestran: sin esta marca cada tarjeta leería los consumos
   * del servidor para nada.
   */
  withConsumos?: boolean
}) {
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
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
   * Sin `mode` no hay dónde reintentar (el turno ya no se cobra): no traba nada.
   */
  const stored = useChargeAttempt(booking?.id ?? null)
  const attempt = mode !== null ? stored : null
  const retryCharge = attempt?.inDoubt ? attempt : null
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
  const canCharge = mode !== null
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
  ) {
    const settleConsumo = actions?.settleTabAction
    if (!booking || !actions || !mode) return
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

        // 2. El turno, por la acción de siempre. Un reintento dice además cómo estaba la
        // plata al salir: la key no ve lo que se cobró desde otro dispositivo en el medio.
        const input = {
          bookingId,
          charges,
          clientIdempotencyKey: key,
          ...(isRetry && { expectedPendingCents: owed, expectedPaidCents: paid }),
        }
        const res =
          mode === 'settle'
            ? await actions.chargeDebtAction(input)
            : mode === 'finish'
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
        toast({ title: `Cobro registrado — ${formatArs(total + legsTotal)}`, variant: 'success' })
        // Lo anotado ya está cobrado: no puede quedar en pantalla hasta la próxima lectura.
        if (legsTotal > 0) setConsumosState({ bookingId, items: [] })
        if (total >= owed) onPaidInFull?.(bookingId)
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
    if (!booking || !actions || !mode || retryCharge) return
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
  function submitPartialCharge(amountCents: number, method: MethodKey, team?: 1 | 2) {
    if (!booking || !mode || pending <= 0 || retryCharge) return
    const amount = Math.min(amountCents, pending)
    if (amount <= 0) return
    setError(null)
    setLines([newChargeLine(amount, method, team)])
    runCharge([{ amount, method, team }], amount)
  }

  /**
   * Cobra las líneas de UN equipo del pago dividido (el "Cobrar" de su
   * bloque), sin tocar `lines`.
   *
   * Recibe N líneas y no una sola porque un equipo puede juntar la plata con
   * más de un medio (mitad efectivo, mitad transferencia): las manda en UN
   * solo llamado, que es lo que hace la Server Action atómica desde #326 —
   * dos llamados serían dos movimientos de caja que pueden quedar a medias.
   *
   * Por qué no reusa `submitPartialCharge`: ese reemplaza las líneas por una
   * sola, y si el cobro falla (red, caja cerrada) el admin se queda sin las
   * filas del otro equipo y con los montos que había corregido pisados. Acá
   * las filas sobreviven al error; si el cobro sale bien, el refresco del
   * turno las resincroniza solo.
   */
  function submitTeamCharge(teamLines: ChargeLine[], team?: 1 | 2) {
    if (!booking || !mode || retryCharge) return
    setError(null)
    const charges: ChargeInput[] = []
    for (const l of teamLines) {
      if (l.amountCents == null || l.amountCents <= 0) {
        setError('Todos los cobros deben tener un monto mayor a $0.')
        return
      }
      charges.push({ amount: l.amountCents, method: l.method, team: team ?? l.team })
    }
    if (charges.length === 0) {
      setError('Ingresá al menos una línea de cobro.')
      return
    }
    const total = charges.reduce((s, c) => s + c.amount, 0)
    if (total > pending) {
      setError(`El cobro (${formatArs(total)}) supera lo pendiente (${formatArs(pending)}).`)
      return
    }
    runCharge(charges, total)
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
    submitTeamCharge,
    retryTotal: retryCharge
      ? retryCharge.total + retryCharge.legs.reduce((s, l) => s + l.total, 0)
      : null,
    retryRejection: retryCharge?.rejection ?? null,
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
    confirmNoShow,
    revertNoShow,
  }
}
