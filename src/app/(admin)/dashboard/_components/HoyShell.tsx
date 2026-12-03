'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import dynamic from 'next/dynamic'
import { useMutationRefresh } from '@/hooks/use-mutation-refresh'
import {
  CourtBoard,
  EarlierUnpaidBanner,
  type EarlierBooking,
} from '@/components/dashboard/CourtBoard'
import type { RenderCanteenDialog, SlotPanelActions } from '@/components/booking/slot-panel/actions'
import type {
  CreateTabForBooking,
  ListCanteenCatalog,
  SellTicketForBooking,
} from '@/app/(admin)/grilla/_components/BookingCanteenDialog'
import { useNowMsAfterHydration } from '@/hooks/use-now'
import { toast } from '@/hooks/use-toast'
import { rowDisplayName } from '@/lib/dashboard/day-bookings'
import { buildCourtBoard, type BoardBooking } from '@/lib/dashboard/today-board'
import { refreshKeepingCharges } from '@/components/booking/slot-panel/unconfirmed-charges'
import type { SettlementRow } from '@/modules/settlements/settlement.types'
import { CobrarVariosDialog } from './CobrarVariosDialog'
import { HoyChargeModal, type HoyCourt } from './HoyChargeModal'

// Se carga recién al abrir "Cantina" desde el cobro de un turno (mismo patrón que `GrillaView`).
const BookingCanteenDialog = dynamic(
  () =>
    import('@/app/(admin)/grilla/_components/BookingCanteenDialog').then(
      (m) => m.BookingCanteenDialog,
    ),
  { ssr: false },
)

/** Cada cuánto se refresca Hoy solo. Sin esto "Terminó hace N min" y "ahora" quedan
 *  viejos y no aparecen las reservas online que entraron mientras la pantalla
 *  estaba abierta, que en el mostrador es la pantalla que se deja prendida todo el día. */
const AUTO_REFRESH_MS = 60_000

/** Cada cuánto se recalcula qué turno empezó o terminó (sin volver al servidor). */
const CLOCK_TICK_MS = 30_000

/** Lo que el servidor le confirmó a este modal sobre cómo se cerró el turno. */
type ExitProof = {
  /** El saldado que lo cubrió: sale de la lista sin haber recibido un cobro suyo. */
  settlement?: SettlementRow
  /** Lo dado por perdido, en centavos (0 al deshacerlo). */
  writtenOffCents?: number
  /** Un cobro de acá cubrió todo lo que se veía faltar. */
  paidInFull?: boolean
}

/**
 * La última versión vista del turno abierto. Las pruebas valen para esa versión:
 * cuando el servidor vuelve a mandar el turno (por ejemplo, tras "Deshacer
 * saldado") se descartan y desde ahí vale lo que llegó.
 */
type LastSeen = ExitProof & {
  booking: BoardBooking
  /** Si era de la lista de días anteriores, su día escrito: "ayer", "dom 29 de noviembre". */
  earlierDayLabel?: string
}

/**
 * El tablero de Hoy con su modal de cobro. Es el dueño del turno abierto y del
 * reloj, y va POR ENCIMA de las listas: un `router.refresh()` reemplaza los
 * datos que llegan por props pero conserva el estado de este componente, así
 * que el modal no se desmonta a mitad de un cobro cuando la pantalla se revalida.
 *
 * El modal lee el turno de la lista COMPLETA del día y no del tablero: un turno
 * que se termina de pagar deja su cancha pero el modal sigue abierto mostrando
 * "Cobrado ✓" y el siguiente para cobrar. Si el turno de hoy desaparece de la
 * lista (se canceló o se pasó a otro día), el modal se cierra solo.
 *
 * Los turnos no cobrados de días anteriores llegan en otra lista que solo trae
 * los que DEBEN: el que se termina de pagar sale de ella, pero también el que otro
 * puesto saldó o dio por perdido. Irse de la lista no prueba que se cobró. Por eso
 * se guarda la última versión vista del turno abierto junto con lo que el servidor
 * le confirmó a este modal: si era de esa lista y se fue, el modal no se cierra y
 * muestra "Cobrado ✓" (un cobro de acá cubrió todo), "Saldado" o "No pagó"; sin
 * ninguna de esas pruebas avisa que no sabe cómo se cerró. Si el último cobro se
 * rechazó, en cambio, se cierra avisando el motivo.
 */
export function HoyShell({
  bookings,
  earlier,
  courts,
  daySlots,
  dayIsClosed,
  canManageCourts,
  serverNowMs,
  cancellationPolicyHours,
  lateCancelHours = 0,
  actions,
  canteen,
}: {
  /** Todos los turnos del día (todas las canchas), con sus instantes físicos. */
  bookings: BoardBooking[]
  /** Turnos ya terminados y no cobrados de días anteriores (los más recientes primero). */
  earlier: { bookings: EarlierBooking[]; count: number; pendingCents: number }
  courts: HoyCourt[]
  daySlots: string[]
  dayIsClosed: boolean
  canManageCourts: boolean
  /** La hora con la que el servidor armó esta respuesta: el reloj nunca va por detrás. */
  serverNowMs: number
  /** Horas de anticipación de la política de cancelación, para el aviso de seña del modal. */
  cancellationPolicyHours: number
  lateCancelHours?: number
  actions: SlotPanelActions
  /**
   * La cantina de un turno: desde el modal de cobro se puede anotar un consumo al
   * turno y se cobra junto con la cancha (docs/decisions/2026-11-17-consumos-
   * anotados-al-turno.md). Sin esto el modal no ofrece "Cantina".
   */
  canteen?: {
    listCatalogAction: ListCanteenCatalog
    sellTicketAction: SellTicketForBooking
    createTabAction: CreateTabForBooking
  }
}) {
  const refresh = useMutationRefresh()
  const [isRefreshing, startRefresh] = useTransition()
  const [openId, setOpenId] = useState<string | null>(null)
  // "Cobrar los N": las tarjetas de los turnos en rojo, en un diálogo aparte.
  const [manyOpen, setManyOpen] = useState(false)
  const rejection = useChargeRejection(bookings, earlier.bookings)
  const [lastSeen, setLastSeen] = useState<LastSeen | null>(null)

  // Antes de hidratar el hook devuelve 0, y entre ticks su valor puede ir por
  // detrás de la hora del servidor recién llegada: el máximo nunca retrocede.
  const clockMs = useNowMsAfterHydration(CLOCK_TICK_MS)
  const nowMs = Math.max(clockMs, serverNowMs)

  const board = useMemo(() => buildCourtBoard(bookings, courts, nowMs), [bookings, courts, nowMs])

  const today = openId ? bookings.find((b) => b.id === openId) : undefined
  const past = openId && !today ? earlier.bookings.find((b) => b.id === openId) : undefined
  const fresh = today ?? past ?? null
  if (fresh && fresh !== lastSeen?.booking) {
    setLastSeen({ booking: fresh, earlierDayLabel: past?.dayLabel })
  }
  const gone = fresh
    ? null
    : goneEarlier({
        openId,
        lastSeen,
        earlierComplete: earlier.count <= earlier.bookings.length,
        rejectedId: rejection.bookingId,
      })
  const openBooking = fresh ?? gone?.booking ?? null
  // El turno abierto de hoy dejó de existir (se canceló, se reprogramó a otro
  // día): se cierra el modal en vez de dejarlo mostrando un turno fantasma.
  if (openId && !openBooking) setOpenId(null)
  /** Anota una prueba en el turno abierto, si es uno de los que alcanza. */
  const noteExit = (bookingIds: readonly string[], proof: ExitProof) =>
    setLastSeen((prev) =>
      prev && bookingIds.includes(prev.booking.id) ? { ...prev, ...proof } : prev,
    )

  // El siguiente para cobrar, en el orden en que se ven las listas: primero lo
  // de hoy (lo que terminó, después lo que se juega) y después lo de días
  // anteriores. Así cobrar cinco turnos seguidos no obliga a cerrar el modal.
  const nextBooking = [...board.queue.now.map((item) => item.booking), ...earlier.bookings].find(
    (b) => b.id !== openId,
  )
  const next = nextBooking
    ? {
        name: rowDisplayName(nextBooking),
        courtName: courts.find((c) => c.id === nextBooking.courtId)?.name ?? '',
        onOpen: () => setOpenId(nextBooking.id),
      }
    : undefined

  // El diálogo de cantina del turno: una Server Component no puede pasar un componente
  // por prop, así que la fábrica se arma acá, del lado del cliente.
  const renderCanteenDialog: RenderCanteenDialog | undefined = canteen
    ? ({ canNoteConsumo, ...args }) => (
        <BookingCanteenDialog
          {...args}
          listCatalogAction={canteen.listCatalogAction}
          sellTicketAction={canteen.sellTicketAction}
          createTabAction={canNoteConsumo ? canteen.createTabAction : undefined}
        />
      )
    : undefined

  // Con un modal abierto NO se refresca: revalidar por debajo de alguien que está
  // tipeando un monto le cambia el saldo a mitad de cobro.
  const paused = openId !== null || manyOpen
  useEffect(() => {
    if (paused) return
    // Con un cobro guardado el refresco espera una comprobación: si en el medio se
    // abrió un modal, ya no corre.
    let live = true
    const refreshIfVisible = () => {
      // Sin red NO: si el pedido RSC falla, Next cae a una navegación dura y el
      // mostrador se quedaría con la página de error del navegador en vez de la
      // última pantalla buena.
      if (document.visibilityState === 'visible' && navigator.onLine !== false)
        refreshKeepingCharges(() => {
          if (live) refresh()
        })
    }
    const id = setInterval(refreshIfVisible, AUTO_REFRESH_MS)
    // Al volver a la pestaña también: puede haber estado horas en segundo plano.
    document.addEventListener('visibilitychange', refreshIfVisible)
    return () => {
      live = false
      clearInterval(id)
      document.removeEventListener('visibilitychange', refreshIfVisible)
    }
  }, [paused, refresh])

  // Mientras la pantalla se refresca (por ejemplo, tras cerrar un cobro que se
  // cortó por la red) todavía muestra el saldo viejo: abrir un turno ahora
  // cobraría contra un saldo que ya no es el real.
  const openUnlessRefreshing = (id: string) => {
    if (!isRefreshing) setOpenId(id)
  }

  return (
    <div className="space-y-3 lg:space-y-4">
      <CourtBoard
        board={board}
        courts={courts}
        nowMs={nowMs}
        dayIsClosed={dayIsClosed}
        canManageCourts={canManageCourts}
        onOpenBooking={openUnlessRefreshing}
        onChargeMany={() => !isRefreshing && setManyOpen(true)}
      />

      {earlier.count > 0 && (
        <EarlierUnpaidBanner
          bookings={earlier.bookings}
          count={earlier.count}
          pendingCents={earlier.pendingCents}
          courts={courts}
          onOpenBooking={openUnlessRefreshing}
        />
      )}

      {manyOpen && (
        <CobrarVariosDialog
          bookings={bookings}
          courts={courts}
          nowMs={nowMs}
          actions={actions}
          onMutated={() => startRefresh(() => refresh())}
          onOpenBooking={openUnlessRefreshing}
          onClose={() => setManyOpen(false)}
        />
      )}

      {openBooking && (
        <HoyChargeModal
          booking={openBooking}
          courtName={courts.find((c) => c.id === openBooking.courtId)?.name ?? ''}
          courts={courts}
          dayBookings={bookings}
          daySlots={daySlots}
          nowMs={nowMs}
          isRefreshing={isRefreshing}
          actions={actions}
          // En Hoy el modal no ofrece "Marcar ausente" (pedido del dueño, 2026-09-25): se
          // anota desde la Grilla. La cantina volvió el 2026-11-17, pero ya no como una
          // segunda caja: "Anotar al turno" deja el consumo en la cuenta de este turno
          // y el cobro lo suma (docs/decisions/2026-11-17-consumos-anotados-al-turno.md).
          renderCanteenDialog={renderCanteenDialog}
          allowNoShow={false}
          // Fuera de la lista del día es de un día anterior (o lo era al saldarse).
          allowBookingChanges={Boolean(today)}
          next={
            next && {
              ...next,
              onOpen: () => {
                rejection.dismiss()
                next.onOpen()
              },
            }
          }
          onClose={() => {
            rejection.dismiss()
            setOpenId(null)
          }}
          onMutated={() => {
            rejection.dismiss()
            startRefresh(() => refresh())
          }}
          onChargeRejected={(bookingId, reason) => {
            rejection.record(bookingId, reason)
            startRefresh(() => refresh())
          }}
          cancellationPolicyHours={cancellationPolicyHours}
          lateCancelHours={lateCancelHours}
          unconfirmedExitDay={gone?.unconfirmedDay}
          onPaidInFull={(id) => noteExit([id], { paidInFull: true })}
          onWrittenOff={(id, writtenOffCents) => noteExit([id], { writtenOffCents })}
          // Un mes o pack puede no cubrir el turno abierto: solo cuenta si lo cubrió.
          onSettled={({ settlement, coveredBookingIds }) =>
            noteExit(coveredBookingIds, { settlement })
          }
        />
      )}
    </div>
  )
}

/**
 * El último cobro que el servidor rechazó. Mientras valga, que ese turno salga de
 * la lista NO significa que se haya cobrado. Si ya no está en ninguna lista, el
 * modal se cierra solo y el motivo, que estaba adentro, se muestra en un aviso
 * (`reason` en `null`: ya salió como aviso). Quien cierra el modal o pasa a otro ya
 * leyó el motivo (`dismiss`): que el turno salga de la lista más tarde no tiene que
 * volver a avisarlo.
 */
function useChargeRejection(
  bookings: readonly { id: string }[],
  earlierBookings: readonly { id: string }[],
) {
  const [rejection, setRejection] = useState<{ bookingId: string; reason: string | null } | null>(
    null,
  )
  const isGone =
    rejection !== null &&
    ![...bookings, ...earlierBookings].some((b) => b.id === rejection.bookingId)
  useEffect(() => {
    if (isGone && rejection?.reason) toast({ title: rejection.reason, variant: 'destructive' })
  }, [isGone, rejection])
  return {
    bookingId: rejection?.bookingId ?? null,
    record: (bookingId: string, reason: string | null) => setRejection({ bookingId, reason }),
    dismiss: () => setRejection(null),
  }
}

/** El turno abierto que ya no está en ninguna lista, tal como lo muestra el modal. */
type GoneBooking = {
  booking: BoardBooking
  /** Solo sin ninguna prueba de cómo se cerró: su día, para mandar a mirarlo. */
  unconfirmedDay?: string
}

/**
 * El turno abierto de un día anterior que se fue de su lista. Si la lista no entra
 * entera (hay más de los que se traen), pudo haberse corrido afuera sin cerrarse;
 * y si su último cobro se rechazó, se fue por otro motivo. En esos casos, y en los
 * turnos de hoy, devuelve `null` y el modal se cierra.
 */
function goneEarlier({
  openId,
  lastSeen,
  earlierComplete,
  rejectedId,
}: {
  openId: string | null
  lastSeen: LastSeen | null
  earlierComplete: boolean
  rejectedId: string | null
}): GoneBooking | null {
  if (!openId || !lastSeen || lastSeen.booking.id !== openId) return null
  const { earlierDayLabel } = lastSeen
  if (!earlierDayLabel || !earlierComplete || rejectedId === openId) return null
  return goneCopy(lastSeen, earlierDayLabel)
}

/** El turno como se vio la última vez, ya sin saldo y con lo que se sabe de su cierre. */
function goneCopy(
  { booking, settlement, writtenOffCents = 0, paidInFull }: LastSeen,
  dayLabel: string,
): GoneBooking {
  const closed = { ...booking, pending: 0 }
  // Saldado: con los mismos campos que trae un turno saldado del servidor. Lo
  // cobrado del turno no cambia.
  if (settlement) {
    return {
      booking: {
        ...closed,
        settlementId: settlement.id,
        settlementKind: settlement.kind,
        settlementOrigin: settlement.paymentOrigin,
      },
    }
  }
  // Dado por perdido: sin saldo, pero lo que falta NO se cobró.
  if (writtenOffCents > 0) return { booking: { ...closed, writtenOff: writtenOffCents } }
  if (paidInFull) {
    const totalPaid = (booking.totalPaid ?? 0) + (booking.pending ?? 0)
    return { booking: { ...closed, totalPaid } }
  }
  // Sin saldo solo para que no ofrezca cobrarlo: el modal no muestra su plata.
  return { booking: closed, unconfirmedDay: dayLabel }
}
