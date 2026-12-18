import type { AbonadoActionResult } from '@/app/(admin)/abonados/actions'
import type { CreateBookingActionResult } from '@/app/(admin)/reservas/actions'
import type { CreateAbonadoInput } from '@/modules/abonados/abonado.types'
import type { BookingRow } from '@/modules/bookings/booking.types'
import type { CourtPricingData } from '@/modules/courts/court.types'
import type { PlayerSearchResult } from '@/modules/players/player-search.service'
import type { GridBooking } from '@/lib/booking/grid-cells'

import type { SettlementChargeLine } from '@/modules/settlements/settlement.types'

export type BookingKind = 'turno' | 'fijo' | 'evento' | 'bloqueo'

export type ModalSlot = {
  courtId: string
  courtName: string
  date: string
  timeStart: string
}

type MultiDateEventActionResult =
  | { success: true; bookings: BookingRow[]; settlementId: string | null }
  | { success: false; error: string }

type CreateMultiDateEventPayload = {
  courtId: string
  dates: string[]
  timeStart: string
  timeEnd: string
  playerId?: string
  guestName?: string
  guestPhone?: string
  totalAmount?: number
  paymentMode: 'unpaid' | 'caja' | 'already_settled'
  charges?: SettlementChargeLine[]
  clientIdempotencyKey?: string
}

export type CreateBookingAction = (data: unknown) => Promise<CreateBookingActionResult>
export type CreateAbonadoAction = (input: CreateAbonadoInput) => Promise<AbonadoActionResult>
export type CreateMultiDateEventAction = (
  input: CreateMultiDateEventPayload,
) => Promise<MultiDateEventActionResult>

type CreateDayBlockActionResult =
  | { success: true; bookings: BookingRow[] }
  | { success: false; error: string }

/** "Bloquear todo el día": un bloqueo por tramo libre, en una sola transacción. */
export type CreateDayBlockAction = (input: {
  courtId: string
  date: string
  reason: string
  runs: Array<{ timeStart: string; timeEnd: string }>
}) => Promise<CreateDayBlockActionResult>

export type CheckSlotAvailabilityAction = (input: {
  courtId: string
  date: string
  timeStart: string
}) => Promise<{ available: boolean }>

export type SearchBookingPlayersResult =
  | { success: true; players: PlayerSearchResult[] }
  | { success: false; error: string }

export type SearchBookingPlayersAction = (input: unknown) => Promise<SearchBookingPlayersResult>

/** Props que reciben los 4 forms de tipo — todo lo que necesitan de la grilla ya cargada. */
export type TypeFormProps = {
  slot: ModalSlot
  /**
   * La hora de inicio elegida. Arranca en la del cuadrado tocado, vive en el modal (no en cada
   * form) para que la cabecera la muestre y se conserve al cambiar de tipo.
   */
  timeStart: string
  onTimeStartChange: (t: string) => void
  /** Horas de inicio libres de esa cancha ese día (siempre incluye la del cuadrado tocado). */
  startOptions: string[]
  /** Bloquear todo el día: la cabecera deja de mostrar la hora. */
  onWholeDayChange: (wholeDay: boolean) => void
  courtBookings: GridBooking[]
  daySlots: string[]
  pricing: CourtPricingData
  isSlotPast: (slotTime: string) => boolean
  checkAvailabilityAction?: CheckSlotAvailabilityAction
  searchPlayersAction?: SearchBookingPlayersAction
  createBookingAction: CreateBookingAction
  createAbonadoAction: CreateAbonadoAction
  createMultiDateEventAction?: CreateMultiDateEventAction
  createDayBlockAction?: CreateDayBlockAction
  onClose: () => void
  onSuccess: (booking?: BookingRow) => void
  /**
   * Emite `create_modal.confirmed` con `kind` + `durationMs` (desde que se
   * abrió el modal) ya resueltos por `BookingFormModal` — cada form sólo suma
   * lo que sabe de sí mismo (`withPlayer`/`withDeposit`). Centralizado acá
   * para no repetir el cálculo de `durationMs` en los 4 forms.
   */
  trackConfirmed: (extra?: { withPlayer?: boolean; withDeposit?: boolean }) => void
}

export type DepositMethod = 'cash' | 'transfer' | 'mercadopago' | 'other'

/** Lo que el operador afirmó sobre la plata al crear a mano. */
export type ChargeChoice = 'none' | 'partial' | 'full' | 'already_settled'
