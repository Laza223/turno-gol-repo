import type { ActionResult } from '@/shared/types/action-result'
import type { CancelReason } from '@/shared/cancel-reasons'
import type { ChargeLine } from '@/components/admin/SplitPaymentFields'
import type { GridBooking } from '@/lib/booking/grid-cells'
import type { CourtRow } from '@/modules/courts/court.types'
import type { BookingConsumo } from '@/modules/canteen/canteen.types'
import type {
  AbonadoBillingOverviewResult,
  SettleAbonadoPeriodInput,
  SettleBookingsBatchInput,
  SettlementActionResult,
  SettlementVoidScopeResult,
} from '@/modules/settlements/settlement.types'
import type { ListRescheduleSlots, RescheduleBooking } from '../BookingRescheduleDialog'

/**
 * El diálogo de cantina llega INYECTADO, no importado: reusa el `TicketPanel`
 * real de /caja/cantina, y un componente de `@/components` no puede importar de
 * `@/app` (regla de lint: o pertenece a la ruta, o es genérico). Vive en
 * `app/(admin)/grilla/_components/` y lo enchufa `GrillaView`.
 */
export type RenderCanteenDialog = (args: {
  open: boolean
  onOpenChange: (open: boolean) => void
  bookingId: string
  displayName: string | null
  /** Se anotó un consumo al turno: el modal de cobro vuelve a leer lo anotado. */
  onNoted?: () => void
  /**
   * El modal de este turno puede cobrar lo anotado (todavía queda saldo por cobrar): solo
   * entonces se ofrece "Anotar al turno". En un turno ya saldado no hay dónde cobrarlo.
   */
  canNoteConsumo?: boolean
}) => React.ReactNode

/**
 * El modal de cobro de Hoy llega INYECTADO, no importado (paso 3, docs/
 * decisions/2026-09-24-navegacion-panel.md): vive en
 * `app/(admin)/dashboard/_components/HoyChargeModal.tsx` y `@/components` no
 * puede importar de `@/app` — mismo motivo que `RenderCanteenDialog`. Lo
 * enchufa `GrillaView` (dynamic import, mismo patrón que `BookingCanteenDialog`).
 */
export type RenderChargeModal = (args: {
  booking: GridBooking
  courtName: string
  courts: CourtRow[]
  dayBookings: GridBooking[]
  daySlots: string[]
  nowMs: number
  isRefreshing: boolean
  hasEnded: boolean
  actions?: SlotPanelActions
  renderCanteenDialog?: RenderCanteenDialog
  onClose: () => void
  onMutated: () => void
}) => React.ReactNode

export type ChargeInput = {
  amount: number
  method: ChargeLine['method']
  /** Cobro por equipo (decisión del dueño 2026-09-25): equipo al que se atribuye esta línea. */
  team?: 1 | 2
}

/**
 * "Dar por perdido" (docs/decisions/2026-11-07-cobrar-varios-y-dar-por-perdido.md):
 * las dos acciones van juntas — sin el "Deshacer" del aviso no se ofrece el botón.
 */
export type WriteOffActions = {
  writeOffBookingAction: (input: {
    bookingId: string
    expectedPendingCents: number
  }) => Promise<ActionResult<{ amount: number }>>
  undoWriteOffAction: (input: { bookingId: string }) => Promise<ActionResult>
}

/** Lo que recibe cualquiera de las tres acciones que cobran un turno. */
type TurnChargeInput = {
  bookingId: string
  charges: ChargeInput[]
  clientIdempotencyKey?: string
  /** Solo en un reintento: lo que faltaba del turno cuando se mandó por primera vez. */
  expectedPendingCents?: number
  /** Solo en un reintento: lo que ya había entrado del turno en ese momento. */
  expectedPaidCents?: number
}

export type SlotPanelActions = Partial<WriteOffActions> & {
  /** Turno ya jugado con saldo: cobra lo que falta. Admite método mixto. */
  chargeDebtAction: (
    input: TurnChargeInput,
  ) => Promise<{ success: true } | { success: false; error: string }>
  /** Turno confirmado que ya terminó: lo marca jugado y cobra en un solo paso. */
  completeAndChargeBookingAction: (input: TurnChargeInput) => Promise<ActionResult>
  /** Turno que todavía no empezó: adelanto. Admite método mixto (D3, N líneas). */
  addBookingChargeAction: (input: TurnChargeInput) => Promise<ActionResult>
  markNoShowAction: (bookingId: string) => Promise<ActionResult>
  revertNoShowAction?: (bookingId: string) => Promise<ActionResult>
  /** Reprogramar. Las dos van juntas o ninguna (T5). */
  listRescheduleSlotsAction?: ListRescheduleSlots
  rescheduleBookingAction?: RescheduleBooking
  /**
   * Cancelar sin salir de la grilla (hallazgo QA Lote 1 P0: la única forma de
   * cancelar vivía en /reservas → tab Lista). Opcional, mismo criterio que el
   * resto: sin ella no se ofrece "Cancelar" y el panel se comporta como antes.
   */
  cancelBookingAction?: (
    bookingId: string,
    reasonCode: CancelReason,
    cancellationType: 'complejo' | 'jugador',
  ) => Promise<ActionResult>
  /**
   * Liberar un bloqueo de mantenimiento (RI G2.1). Opcional a propósito: sin
   * ella el panel no ofrece 'Liberar' y se comporta como hoy, así stories y
   * tests viejos siguen compilando.
   */
  releaseBlockAction?: (bookingId: string) => Promise<ActionResult>
  /**
   * Editar reserva (D2): nombre/teléfono de invitado, duración (evento
   * spontaneous cargado por el staff) y precio. Opcional, mismo criterio que
   * el resto: sin ella el panel no ofrece "Editar".
   */
  editBookingAction?: (input: {
    bookingId: string
    guestName?: string
    guestPhone?: string
    timeEnd?: string
    priceOverride?: number
  }) => Promise<ActionResult>
  /** Lectura para precargar el diálogo de editar (guestPhone/createdByStaff). */
  getBookingEditDetailAction?: (
    bookingId: string,
  ) => Promise<
    | { success: true; guestPhone: string | null; createdByStaff: string | null }
    | { success: false; error: string }
  >
  /**
   * Confirmar a mano la seña de un turno `pending_payment` (paso 3, docs/
   * decisions/2026-09-24-navegacion-panel.md): "Cobrar seña $X". Opcional,
   * mismo criterio que el resto: sin ella el botón no se ofrece.
   */
  confirmDepositPaymentAction?: (
    bookingId: string,
    method: 'cash' | 'transfer' | 'other',
  ) => Promise<ActionResult>
  /**
   * Consumos anotados al turno (migr. 116, docs/decisions/2026-11-17-consumos-
   * anotados-al-turno.md): lo anotado y sin cobrar de un turno, para que el cobro lo
   * traiga sumado. Las tres van juntas o ninguna: sin ellas el modal cobra solo la
   * cancha en el modal individual de Hoy y Grilla.
   */
  listBookingConsumosAction?: (input: {
    bookingId: string
  }) => Promise<{ success: true; consumos: BookingConsumo[] } | { success: false; error: string }>
  /** Cobra un anotado (con el medio del cobro del turno): entra en caja como cantina. */
  settleTabAction?: (input: {
    tabId: string
    charges: { amount: number; method: 'cash' | 'transfer' | 'mercadopago' }[]
    clientIdempotencyKey: string
  }) => Promise<{ success: true; total: number } | { success: false; error: string }>
  /** Quita un anotado (devuelve el stock). El motivo lo pone el modal: no es texto libre. */
  cancelTabAction?: (input: {
    tabId: string
    reason: string
  }) => Promise<{ success: true } | { success: false; error: string }>
  /** Marcar un turno o un lote como saldado, o cobrarlo junto en Caja. */
  settleBookingsBatchAction?: (input: SettleBookingsBatchInput) => Promise<SettlementActionResult>
  /** Deshacer un "ya estaba saldado" (solo el que no movió Caja). */
  voidSettlementAction?: (input: { settlementId: string }) => Promise<ActionResult>
  /** Qué se va a deshacer. Va junto con `voidSettlementAction`: sin ella no se ofrece. */
  getSettlementVoidScopeAction?: (input: {
    settlementId: string
  }) => Promise<SettlementVoidScopeResult>
  /** Cobrar o saldar el mes o el pack de un turno fijo desde la Grilla o Hoy. */
  settleAbonadoPeriodAction?: (input: SettleAbonadoPeriodInput) => Promise<SettlementActionResult>
  /** Precarga el acuerdo y la cobertura actual del turno fijo. */
  getAbonadoBillingOverviewAction?: (abonadoId: string) => Promise<AbonadoBillingOverviewResult>
}
