import type { BookingStatus, BookingType, DepositStatus } from '@/modules/bookings/booking.types'
import type { CanteenProductRow } from '@/modules/canteen/canteen.types'
import type {
  CashFlowCategory,
  CashFlowType,
  CashPaymentMethod,
} from '@/modules/cashflow/cashflow.types'
import type { CourtPricingData, CourtRow } from '@/modules/courts/court.types'
import type { PublicTenant } from '@/modules/tenants/public.service'
import type { OpeningHours } from '@/modules/tenants/tenant.types'

/**
 * Demo de venta en memoria (docs/planning/2026-11-30-vendedores-diseno.md y el plan
 * del modo venta, bloque 2): todo lo que pasa en la demo vive en este estado, en el
 * navegador. Nada se escribe en la base ni en el almacenamiento: recargar la deja
 * como nueva.
 *
 * Los nombres de los campos son los de las tablas reales (`bookings`, `cash_flows`,
 * `canteen_products`, `canteen_tabs`) para que las vistas se armen con las mismas
 * funciones puras que usa el producto.
 */

/**
 * Lo único que la demo lee del borrador: la configuración del complejo. Sin mails,
 * teléfonos ni datos de personas (los arma el servidor en el paso 9).
 */
export type DemoConfig = {
  name: string
  slug: string
  address: string
  city: string
  province: string
  openingHours: OpeningHours | null
  closesNextDay: boolean
  courts: Array<{ id: string; name: string; format: number; pricing: CourtPricingData | null }>
  canteenEnabled: boolean
  hasFixedTeams: boolean
}

/** Qué completó la demo con valores de ejemplo porque el borrador no los tenía. */
type DemoExamples = {
  courts: boolean
  prices: boolean
  hours: boolean
}

export type DemoBooking = {
  id: string
  courtId: string
  /** Día operativo ('YYYY-MM-DD'), igual que `bookings.date`. */
  date: string
  timeStart: string
  timeEnd: string
  type: BookingType
  status: BookingStatus
  priceSnapshot: number
  depositAmount: number
  depositStatus: DepositStatus
  guestName: string | null
  /** `true` si la cargó el staff (grilla); `false` si la sacó un jugador online. */
  createdByStaff: boolean
  createdAtMs: number
  updatedAtMs: number
  /** Instantes físicos (`starts_at`/`ends_at`): la fuente de "ya pasó / falta". */
  startsAtMs: number
  endsAtMs: number
}

export type DemoCashFlow = {
  id: string
  type: CashFlowType
  category: CashFlowCategory
  amount: number
  method: CashPaymentMethod
  description: string
  bookingId: string | null
  bookingTeam: 1 | 2 | null
  occurredAtMs: number
  clientIdempotencyKey: string | null
  /** Venta de buffet cobrada en el momento: qué salió (lo que en la base son `stock_movements`). */
  items?: Array<{ productId: string; qty: number }>
}

export type DemoTab = {
  id: string
  debtorName: string
  bookingId: string | null
  totalAmount: number
  items: Array<{ productId: string; name: string; qty: number }>
  status: 'open' | 'paid' | 'canceled'
  clientIdempotencyKey: string
  createdAtMs: number
}

export type DemoState = {
  tenant: PublicTenant
  courts: CourtRow[]
  bookings: DemoBooking[]
  cashFlows: DemoCashFlow[]
  products: CanteenProductRow[]
  tabs: DemoTab[]
  examples: DemoExamples
  /** Contador para ids deterministas (los tests comparan estados enteros). */
  seq: number
}

/** Resultado de una operación: el estado nuevo y lo que vio la pantalla. */
export type DemoOutcome<R> = { state: DemoState; result: R }

export type DemoFailure = { success: false; error: string }
