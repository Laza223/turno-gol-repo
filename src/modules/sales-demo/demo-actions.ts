import type { SlotPanelActions } from '@/components/booking/slot-panel/actions'
import type {
  CreateAbonadoAction,
  CreateBookingAction,
} from '@/components/booking/create-modal/types'
import type {
  CreateTabForBooking,
  ListCanteenCatalog,
  SellTicketForBooking,
} from '@/app/(admin)/grilla/_components/BookingCanteenDialog'
import type { CreateTabAction, SellTicketAction } from '@/app/(admin)/caja/cantina/TicketPanel'
import type { VenderCatalogActionResult } from '@/app/(admin)/caja/cantina/actions'
import {
  DEMO_UNSUPPORTED,
  cancelTab,
  chargeBooking,
  createManualBooking,
  createTab,
  markNoShow,
  sellTicket,
  settleTab,
  type DemoChargeInput,
} from './demo-engine'
import type { DemoStore } from './demo-store'
import { bookingConsumos, catalog, toBookingRow, topProductIds } from './demo-views'

/**
 * Las acciones que las pantallas reales reciben por prop, hechas con el motor en
 * memoria. Misma forma que las Server Actions (`{ success, error }`), así los
 * componentes no se enteran: ni red, ni base, ni almacenamiento.
 *
 * Lo que la demo no simula (cancelar, reprogramar, editar, saldar) directamente no se
 * pasa: cada pantalla ya esconde el botón cuando falta su acción. El turno fijo es la
 * excepción: la grilla exige su acción, así que responde `DEMO_UNSUPPORTED`.
 */

/** Una vuelta de event loop: los componentes esperan una promesa, no un valor al toque. */
const later = <T>(value: T): Promise<T> => Promise.resolve(value)

/** Los métodos de cobro de un turno que la demo acepta (los mismos que la caja). */
type ChargeAction = (
  input: DemoChargeInput,
) => Promise<{ success: true } | { success: false; error: string }>

export type DemoActions = {
  slotPanel: SlotPanelActions
  createBooking: CreateBookingAction
  createAbonado: CreateAbonadoAction
  /** Cantina desde el cobro de un turno (`BookingCanteenDialog`). */
  bookingCanteen: {
    listCatalogAction: ListCanteenCatalog
    sellTicketAction: SellTicketForBooking
    createTabAction: CreateTabForBooking
  }
  /** El modal de Vender del panel (`VenderProvider`). */
  vender: {
    loadCatalogAction: () => Promise<VenderCatalogActionResult>
    sellTicketAction: SellTicketAction
    createTabAction: CreateTabAction
  }
}

export function buildDemoActions(store: DemoStore): DemoActions {
  const charge =
    (mode: 'add' | 'finish' | 'settle'): ChargeAction =>
    (input) =>
      later(store.run((s, now) => chargeBooking(s, mode, input, now)))

  return {
    slotPanel: {
      addBookingChargeAction: charge('add'),
      completeAndChargeBookingAction: charge('finish'),
      chargeDebtAction: charge('settle'),
      markNoShowAction: (bookingId) => later(store.run((s, now) => markNoShow(s, bookingId, now))),
      listBookingConsumosAction: ({ bookingId }) =>
        later({ success: true, consumos: bookingConsumos(store.getSnapshot(), bookingId) }),
      settleTabAction: (input) => later(store.run((s, now) => settleTab(s, input, now))),
      cancelTabAction: ({ tabId }) => later(store.run((s) => cancelTab(s, tabId))),
    },

    createBooking: (data) => {
      const result = store.run((s, now) => createManualBooking(s, data, now))
      if (!result.success) return later(result)
      return later({ success: true, booking: toBookingRow(store.getSnapshot(), result.booking) })
    },
    createAbonado: () => later({ success: false, error: DEMO_UNSUPPORTED }),

    bookingCanteen: {
      listCatalogAction: () => later({ success: true, products: catalog(store.getSnapshot()) }),
      sellTicketAction: (input) => later(store.run((s, now) => sellTicket(s, input, now))),
      createTabAction: (input) => later(store.run((s, now) => createTab(s, input, now))),
    },

    vender: {
      loadCatalogAction: () => {
        const state = store.getSnapshot()
        return later({
          success: true,
          products: catalog(state),
          topProductIds: topProductIds(state),
        })
      },
      sellTicketAction: (input) => later(store.run((s, now) => sellTicket(s, input, now))),
      createTabAction: (input) => later(store.run((s, now) => createTab(s, input, now))),
    },
  }
}
